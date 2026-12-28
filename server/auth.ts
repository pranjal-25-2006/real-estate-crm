import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Hono, type Context, type Next } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { body, sendError } from '../shared/api.ts';
import { CrmService, DomainError } from '../shared/service.ts';
import { DAY, iso } from '../shared/time.ts';
import type { Agent, Me, Member } from '../shared/types.ts';
import type { Database } from '../shared/database.ts';
import type { Sql } from './sql.ts';

const COOKIE = 'plotline_session';
const SESSION_LENGTH = 7 * DAY;
const MAX_FAILURES = 5;
const LOCKOUT = 5 * 60_000;
const MAX_VISITS = 30;
const HOUR = 60 * 60_000;

const hashPassword = (password: string, salt: string) =>
  promisify<string, string, number, Buffer>(scrypt)(password, salt, 64);
// Only a digest of the token is stored, so a leaked database cannot be used to sign in.
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const newPassword = z.string().min(10, 'Use at least 10 characters.').max(200);
const memberInput = z.object({
  name: z.string().trim().min(1, 'Name is needed.').max(80),
  email: z.email('That email address looks wrong.').trim().toLowerCase().max(200),
  password: newPassword,
});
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

  /** Throws unless the password is right. */
  private async check(email: string, password: string, wrong: DomainError) {
    const record = this.failures.get(email);
    const failures = record && record.until > this.now() ? record.count : 0;
    if (failures >= MAX_FAILURES)
      throw new DomainError(429, 'Too many attempts. Wait five minutes and try again.');
    // Count the attempt before the slow part, so attempts sent together cannot slip past the limit.
    if (this.failures.size > 10_000) this.failures.clear();
    this.failures.set(email, { count: failures + 1, until: this.now() + LOCKOUT });

    const [user] = await this.sql.query(
      `SELECT salt, hash FROM plotline.users u LEFT JOIN plotline.agents a ON a.id = u.agent_id
       WHERE email = $1 AND coalesce(a.active, true)`,
      [email],
    );
    // Hash even when the user is unknown, so the reply time does not reveal who has an account.
    const actual = await hashPassword(password, user ? String(user.salt) : 'nobody');
    if (!user || !timingSafeEqual(actual, Buffer.from(String(user.hash), 'hex'))) throw wrong;

    this.failures.delete(email);
  }

  private async find(c: Context): Promise<Member | null> {
    const token = getCookie(c, COOKIE);
    if (!token) return null;
    const [row] = await this.sql.query(
      `SELECT email, u.name, role, agent_id AS "agentId"
       FROM plotline.sessions JOIN plotline.users u USING (email)
       LEFT JOIN plotline.agents a ON a.id = u.agent_id
       WHERE token_hash = $1 AND expires_at > $2 AND coalesce(a.active, true)`,
      [digest(token), iso(this.now())],
    );
    return row ? (row as unknown as Member) : null;
  }

  /** Middleware: everything after it needs a signed-in person. */
  guard = async (c: Context, next: Next) => {
    const me = await this.find(c);
    if (!me) return c.json({ error: 'Please sign in.' }, 401);
    c.set('me', me);
    await next();
  };

  private async setPassword(email: string, password: string) {
    const salt = randomBytes(16).toString('hex');
    const hash = (await hashPassword(password, salt)).toString('hex');
    await this.sql.query('UPDATE plotline.users SET salt = $2, hash = $3 WHERE email = $1', [
      email,
      salt,
      hash,
    ]);
    // Anyone signed in with the old password is signed out.
    await this.sql.query('DELETE FROM plotline.sessions WHERE email = $1', [email]);
  }

  private async startSession(c: Context, email: string) {
    const token = randomBytes(32).toString('base64url');
    await this.sql.query('DELETE FROM plotline.sessions WHERE expires_at < $1', [iso(this.now())]);
    await this.sql.query(
      'INSERT INTO plotline.sessions (token_hash, email, expires_at) VALUES ($1, $2, $3)',
      [digest(token), email, iso(this.now() + SESSION_LENGTH)],
    );
    setCookie(c, COOKIE, token, {
      httpOnly: true,
      sameSite: 'Strict',
      secure: this.options.secureCookie,
      path: '/',
      maxAge: SESSION_LENGTH / 1000,
    });
  }

  /** For a public demo: visitors pick a person instead of signing in. `prepare` runs first, to replace yesterday's data. */
  demoRoutes(prepare: () => Promise<void>, address: (c: Context) => string) {
    const app = new Hono();
    const visits = new Map<string, { count: number; until: number }>();
    const people = () =>
      this.sql.query(
        `SELECT email, u.name, role FROM plotline.users u LEFT JOIN plotline.agents a ON a.id = u.agent_id
         WHERE email LIKE '%@plotline.test' AND coalesce(a.active, true)
         ORDER BY role DESC, u.agent_id LIMIT 3`,
      );
    app.onError(sendError);
    app.get('/public/demo', async (c) => c.json(await people()));
    app.post('/public/demo', async (c) => {
      const { email } = await body(c, z.object({ email: z.string().max(200) }));
      const from = address(c);
      const visit = visits.get(from);
      const count = visit && visit.until > this.now() ? visit.count + 1 : 1;
      if (count > MAX_VISITS)
        throw new DomainError(429, 'Too many visits from this address. Try again in an hour.');
      if (visits.size > 10_000) visits.clear();
      visits.set(from, { count, until: count === 1 ? this.now() + HOUR : visit!.until });
      await prepare();
      if (!(await people()).some((p) => p.email === email))
        throw new DomainError(404, 'That person is no longer here. Choose someone else.');
      await this.startSession(c, email);
      return c.json({ ok: true });
    });
    // Everyone shares these accounts, so nobody may change how they are reached.
    app.on(['POST'], ['/password', '/team/:agentId/password'], () => {
      throw new DomainError(403, 'Passwords are turned off in the public demo.');
    });
    return app;
  }

  routes(db: Database) {
    const app = new Hono<{ Variables: { me: Member } }>();
    const managerOnly = (c: { get: (key: 'me') => Member }) => {
      if (c.get('me').role !== 'manager')
        throw new DomainError(403, 'Only a manager can change the team.');
    };
    app.onError(sendError);
    app.post('/login', async (c) => {
      const input = credentials.safeParse(await c.req.json().catch(() => undefined));
      if (!input.success) throw new DomainError(400, 'Enter your email and password.');
      const { email, password } = input.data;
      await this.check(
        email,
        password,
        new DomainError(401, 'That email and password do not match.'),
      );
      await this.startSession(c, email);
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
    app.get('/me', this.guard, (c) => c.json(c.get('me')));

    app.post('/password', this.guard, async (c) => {
      const input = await body(c, z.object({ current: z.string().max(200), next: newPassword }));
      const { email } = c.get('me');
      await this.check(
        email,
        input.current,
        new DomainError(400, 'Your current password is not right.'),
      );
      await this.setPassword(email, input.next);
      await this.startSession(c, email);
      return c.json({ ok: true });
    });

    app.get('/team', this.guard, async (c) => {
      managerOnly(c);
      return c.json(
        await this.sql.query(
          'SELECT agent_id AS "agentId", name, email, role FROM plotline.users ORDER BY name',
        ),
      );
    });
    app.post('/team', this.guard, async (c) => {
      managerOnly(c);
      const input = await body(c, memberInput);
      const taken = await this.sql.query('SELECT 1 FROM plotline.users WHERE email = $1', [
        input.email,
      ]);
      if (taken.length) throw new DomainError(409, 'That email already has an account.');
      const agent = await db.write((store) => new CrmService(store).addAgent(input.name));
      await this.addUser({ ...input, role: 'agent', agentId: agent.id });
      return c.json(agent, 201);
    });
    app.post('/team/:agentId/password', this.guard, async (c) => {
      managerOnly(c);
      const { password } = await body(c, z.object({ password: newPassword }));
      const [user] = await this.sql.query('SELECT email FROM plotline.users WHERE agent_id = $1', [
        c.req.param('agentId'),
      ]);
      if (!user) throw new DomainError(404, 'That person has no account.');
      await this.setPassword(String(user.email), password);
      return c.json({ ok: true });
    });
    return app;
  }
}
