import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Hono, type Context, type Next } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { sendError } from '../shared/api.ts';
import { DomainError } from '../shared/service.ts';
import { DAY, iso } from '../shared/time.ts';
import type { Agent, Me } from '../shared/types.ts';
import type { Sql } from './sql.ts';

const COOKIE = 'plotline_session';
const SESSION_LENGTH = 7 * DAY;
const MAX_FAILURES = 5;
const LOCKOUT = 5 * 60_000;

const hashPassword = (password: string, salt: string) =>
  promisify<string, string, number, Buffer>(scrypt)(password, salt, 64);
// Only a digest of the token is stored, so a leaked database cannot be used to sign in.
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const credentials = z.object({
  email: z.string().trim().toLowerCase().max(200),
  password: z.string().min(1).max(200),
});

export class Auth {
  private failures = new Map<string, { count: number; until: number }>();

  constructor(
    private sql: Sql,
    private options: { secureCookie: boolean; now?: () => number },
  ) {}

  private now = () => (this.options.now ?? Date.now)();

  async isEmpty() {
    const [row] = await this.sql.query(`SELECT NOT EXISTS (SELECT 1 FROM plotline.users) AS empty`);
    return row.empty === true;
  }

  async addUser(user: Me & { email: string; password: string }) {
    const salt = randomBytes(16).toString('hex');
    const hash = (await hashPassword(user.password, salt)).toString('hex');
    await this.sql.query(
      `INSERT INTO plotline.users (email, name, role, agent_id, salt, hash)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [user.email, user.name, user.role, user.agentId, salt, hash],
    );
  }

  /** One manager, plus one account per agent. */
  async addDemoUsers(agents: Agent[], password: string) {
    await this.addUser({
      email: 'manager@plotline.test',
      name: 'Nisha Rane',
      role: 'manager',
      agentId: null,
      password,
    });
    for (const a of agents)
      await this.addUser({
        email: `${a.name.split(' ')[0].toLowerCase()}@plotline.test`,
        name: a.name,
        role: 'agent',
        agentId: a.id,
        password,
      });
  }

  private async login(email: string, password: string) {
    const record = this.failures.get(email);
    const failures = record && record.until > this.now() ? record.count : 0;
    if (failures >= MAX_FAILURES)
      throw new DomainError(429, 'Too many attempts. Wait five minutes and try again.');
    // Count the attempt before the slow part, so attempts sent together cannot slip past the limit.
    if (this.failures.size > 10_000) this.failures.clear();
    this.failures.set(email, { count: failures + 1, until: this.now() + LOCKOUT });

    const [user] = await this.sql.query('SELECT salt, hash FROM plotline.users WHERE email = $1', [
      email,
    ]);
    // Hash even when the user is unknown, so the reply time does not reveal who has an account.
    const actual = await hashPassword(password, user ? String(user.salt) : 'nobody');
    if (!user || !timingSafeEqual(actual, Buffer.from(String(user.hash), 'hex')))
      throw new DomainError(401, 'That email and password do not match.');

    this.failures.delete(email);
    const token = randomBytes(32).toString('base64url');
    await this.sql.query('DELETE FROM plotline.sessions WHERE expires_at < $1', [iso(this.now())]);
    await this.sql.query(
      'INSERT INTO plotline.sessions (token_hash, email, expires_at) VALUES ($1, $2, $3)',
      [digest(token), email, iso(this.now() + SESSION_LENGTH)],
    );
    return token;
  }

  private async find(c: Context): Promise<Me | null> {
    const token = getCookie(c, COOKIE);
    if (!token) return null;
    const [row] = await this.sql.query(
      `SELECT name, role, agent_id AS "agentId"
       FROM plotline.sessions JOIN plotline.users USING (email)
       WHERE token_hash = $1 AND expires_at > $2`,
      [digest(token), iso(this.now())],
    );
    return row ? (row as unknown as Me) : null;
  }

  /** Middleware: everything after it needs a signed-in person. */
  guard = async (c: Context, next: Next) => {
    const me = await this.find(c);
    if (!me) return c.json({ error: 'Please sign in.' }, 401);
    c.set('me', me);
    await next();
  };

  routes() {
    const app = new Hono();
    app.onError(sendError);
    app.post('/login', async (c) => {
      const input = credentials.safeParse(await c.req.json().catch(() => undefined));
      if (!input.success) throw new DomainError(400, 'Enter your email and password.');
      const token = await this.login(input.data.email, input.data.password);
      setCookie(c, COOKIE, token, {
        httpOnly: true,
        sameSite: 'Strict',
        secure: this.options.secureCookie,
        path: '/',
        maxAge: SESSION_LENGTH / 1000,
      });
      return c.json({ ok: true });
    });
    app.post('/logout', async (c) => {
      const token = getCookie(c, COOKIE);
      if (token)
        await this.sql.query('DELETE FROM plotline.sessions WHERE token_hash = $1', [
          digest(token),
        ]);
      deleteCookie(c, COOKIE, { path: '/' });
      return c.json({ ok: true });
    });
    app.get('/me', this.guard, (c) => c.json(c.get('me' as never)));
    return app;
  }
}
