import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { Hono, type Context, type Next } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { sendError } from '../shared/api.ts';
import { DomainError } from '../shared/service.ts';
import { DAY } from '../shared/time.ts';
import type { Agent, Me } from '../shared/types.ts';

const COOKIE = 'plotline_session';
const SESSION_LENGTH = 7 * DAY;
const MAX_FAILURES = 5;
const LOCKOUT = 5 * 60_000;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  email TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('manager', 'agent')),
  agentId TEXT REFERENCES agents(id),
  salt BLOB NOT NULL,
  hash BLOB NOT NULL,
  CHECK (role = 'manager' OR agentId IS NOT NULL)
) STRICT;
CREATE TABLE IF NOT EXISTS sessions (
  tokenHash TEXT PRIMARY KEY,
  email TEXT NOT NULL REFERENCES users(email) ON DELETE CASCADE,
  expiresAt INTEGER NOT NULL
) STRICT;
`;

const hashPassword = (password: string, salt: Uint8Array) => scryptSync(password, salt, 64);
// Only a digest of the token is stored, so a leaked database cannot be used to sign in.
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const credentials = z.object({
  email: z.string().trim().toLowerCase().max(200),
  password: z.string().min(1).max(200),
});

export class Auth {
  private failures = new Map<string, { count: number; until: number }>();

  constructor(
    private db: DatabaseSync,
    private options: { secureCookie: boolean; now?: () => number },
  ) {
    db.exec(SCHEMA);
  }

  private now = () => (this.options.now ?? Date.now)();

  get isEmpty() {
    return this.db.prepare('SELECT count(*) AS n FROM users').get()!.n === 0;
  }

  addUser(user: Me & { email: string; password: string }) {
    const salt = randomBytes(16);
    this.db
      .prepare(
        'INSERT INTO users (email, name, role, agentId, salt, hash) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(user.email, user.name, user.role, user.agentId, salt, hashPassword(user.password, salt));
  }

  /** One manager, plus one account per agent. */
  addDemoUsers(agents: Agent[], password: string) {
    this.addUser({
      email: 'manager@plotline.test',
      name: 'Nisha Rane',
      role: 'manager',
      agentId: null,
      password,
    });
    for (const a of agents)
      this.addUser({
        email: `${a.name.split(' ')[0].toLowerCase()}@plotline.test`,
        name: a.name,
        role: 'agent',
        agentId: a.id,
        password,
      });
  }

  private login(email: string, password: string) {
    const record = this.failures.get(email);
    if (record && record.count >= MAX_FAILURES && record.until > this.now())
      throw new DomainError(429, 'Too many attempts. Wait five minutes and try again.');

    const user = this.db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    // Hash even when the user is unknown, so the reply time does not reveal who has an account.
    const actual = hashPassword(password, (user?.salt as Uint8Array) ?? new Uint8Array(16));
    if (!user || !timingSafeEqual(actual, user.hash as Uint8Array)) {
      if (this.failures.size > 10_000) this.failures.clear();
      const count = record && record.until > this.now() ? record.count + 1 : 1;
      this.failures.set(email, { count, until: this.now() + LOCKOUT });
      throw new DomainError(401, 'That email and password do not match.');
    }
    this.failures.delete(email);
    const token = randomBytes(32).toString('base64url');
    this.db.prepare('DELETE FROM sessions WHERE expiresAt < ?').run(this.now());
    this.db
      .prepare('INSERT INTO sessions VALUES (?, ?, ?)')
      .run(digest(token), email, this.now() + SESSION_LENGTH);
    return token;
  }

  find(c: Context): Me | null {
    const token = getCookie(c, COOKIE);
    if (!token) return null;
    const row = this.db
      .prepare(
        `SELECT name, role, agentId FROM sessions JOIN users USING (email)
         WHERE tokenHash = ? AND expiresAt > ?`,
      )
      .get(digest(token), this.now());
    return row ? ({ ...row } as unknown as Me) : null;
  }

  /** Middleware: everything after it needs a signed-in person. */
  guard = async (c: Context, next: Next) => {
    const me = this.find(c);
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
      setCookie(c, COOKIE, this.login(input.data.email, input.data.password), {
        httpOnly: true,
        sameSite: 'Strict',
        secure: this.options.secureCookie,
        path: '/',
        maxAge: SESSION_LENGTH / 1000,
      });
      return c.json({ ok: true });
    });
    app.post('/logout', (c) => {
      const token = getCookie(c, COOKIE);
      if (token) this.db.prepare('DELETE FROM sessions WHERE tokenHash = ?').run(digest(token));
      deleteCookie(c, COOKIE, { path: '/' });
      return c.json({ ok: true });
    });
    app.get('/me', this.guard, (c) => c.json(this.find(c)));
    return app;
  }
}
