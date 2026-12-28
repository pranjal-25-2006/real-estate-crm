import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { Auth } from '../server/auth.ts';
import type { PostgresDatabase } from '../server/postgres.ts';
import type { Sql } from '../server/sql.ts';
import { createSeed } from '../shared/seed.ts';
import { DAY } from '../shared/time.ts';
import type { Analytics, Snapshot } from '../shared/types.ts';
import { freshDatabase, openTestSql } from './postgres.ts';

const T0 = Date.parse('2026-12-28T06:30:00Z');

describe('sign-in and permissions', () => {
  let now: number;
  let sql: Sql;
  let db: PostgresDatabase;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => void (sql = await openTestSql()));
  afterAll(() => sql.close());
  beforeEach(async () => {
    now = T0;
    const seed = createSeed(T0);
    db = await freshDatabase(sql, seed);
    const auth = new Auth(sql, { secureCookie: false, now: () => now });
    await auth.addDemoUsers(seed.agents, 'secret');
    app = createApp(db, auth, () => now);
  });

  const call = (method: string, path: string, cookie = '', body?: unknown) =>
    app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      body: body ? JSON.stringify(body) : undefined,
    });
  const login = async (who: string, password = 'secret') => {
    const res = await call('POST', '/login', '', { email: `${who}@plotline.test`, password });
    return { status: res.status, cookie: res.headers.get('set-cookie') ?? '' };
  };
  const session = async (who: string) => (await login(who)).cookie.split(';')[0];

  const session2 = async (who: string, password: string) =>
    (await login(who, password)).cookie.split(';')[0];

  it('keeps every endpoint closed without a session', async () => {
    for (const [method, path] of [
      ['GET', '/snapshot'],
      ['GET', '/me'],
      ['GET', '/analytics'],
      ['POST', '/leads'],
      ['DELETE', '/properties/p_00001'],
    ])
      expect((await call(method, path)).status, path).toBe(401);
    expect((await call('GET', '/snapshot', 'plotline_session=guess')).status).toBe(401);
  });

  it('sets a cookie scripts cannot read, and ends the session on sign-out or after a week', async () => {
    const { cookie } = await login('manager');
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    const token = cookie.split(';')[0];
    expect((await call('GET', '/me', token)).status).toBe(200);
    await call('POST', '/logout', token);
    expect((await call('GET', '/me', token)).status).toBe(401);

    const second = await session('manager');
    now += 8 * DAY;
    expect((await call('GET', '/me', second)).status).toBe(401);
  });

  it('counts wrong passwords sent all at once', async () => {
    const tries = await Promise.all(Array.from({ length: 12 }, () => login('meher', 'wrong')));
    expect(tries.filter((t) => t.status === 401)).toHaveLength(5);
    expect(tries.filter((t) => t.status === 429)).toHaveLength(7);
  });

  it('locks an account after five wrong passwords, then lets it back', async () => {
    for (let i = 0; i < 5; i++) expect((await login('kabir', 'wrong')).status).toBe(401);
    expect((await login('kabir')).status).toBe(429);
    now += 6 * 60_000;
    expect((await login('kabir')).status).toBe(200);
  });

  it('shows agents only their own leads, visits, follow-ups and numbers', async () => {
    const kabir = await session('kabir');
    const mine = (await (await call('GET', '/snapshot', kabir)).json()) as Snapshot;
    expect(mine.leads.length).toBeGreaterThan(0);
    for (const row of [...mine.leads, ...mine.visits, ...mine.followUps])
      expect(row.agentId).toBe('ag_2');
    const res = await call('GET', '/analytics?agentId=ag_1', kabir);
    expect(((await res.json()) as Analytics).agents.map((a) => a.agentId)).toEqual(['ag_2']);

    const all = (await (
      await call('GET', '/snapshot', await session('manager'))
    ).json()) as Snapshot;
    expect(all.leads.length).toBe((await db.read('none', (s) => s.all('leads'))).length);
  });

  it('lets a manager add someone, reset their password and close their account', async () => {
    const boss = await session('manager');
    const person = { name: 'Tara Joshi', email: 'Tara@plotline.test', password: 'first-password' };
    expect((await call('POST', '/team', await session('kabir'), person)).status).toBe(403);
    expect((await call('POST', '/team', boss, { ...person, password: 'short' })).status).toBe(400);
    const made = await call('POST', '/team', boss, person);
    expect(made.status).toBe(201);
    expect((await call('POST', '/team', boss, person)).status).toBe(409);
    const { id } = (await made.json()) as { id: string };

    const first = await login('tara', 'first-password');
    expect(first.status).toBe(200);
    const old = first.cookie.split(';')[0];
    const reset = { password: 'second-password' };
    expect((await call('POST', `/team/${id}/password`, boss, reset)).status).toBe(200);
    expect((await call('GET', '/me', old)).status).toBe(401);
    expect((await login('tara', 'first-password')).status).toBe(401);
    const cookie = await session2('tara', 'second-password');

    const change = { current: 'second-password', next: 'third-password' };
    expect((await call('POST', '/password', cookie, { ...change, current: 'no' })).status).toBe(
      400,
    );
    expect((await call('POST', '/password', cookie, change)).status).toBe(200);
    const latest = await session2('tara', 'third-password');

    expect((await call('POST', `/agents/${id}/retire`, boss, { to: 'ag_1' })).status).toBe(200);
    expect((await call('GET', '/me', latest)).status).toBe(401);
    expect((await login('tara', 'third-password')).status).toBe(401);
  });

  it('takes enquiries from strangers, but not a flood of them', async () => {
    const enquiry = (n: number) =>
      call('POST', '/public/enquiries', '', {
        name: 'Stranger',
        phone: String(5000000000 + n),
        email: '',
        type: 'Plot',
        bhk: null,
        budgetMax: 9000000,
        localities: [],
        timeline: 'Immediate',
      });
    for (let i = 0; i < 20; i++) expect((await enquiry(i)).status).toBe(201);
    expect((await enquiry(20)).status).toBe(429);
    now += 11 * 60_000;
    expect((await enquiry(21)).status).toBe(201);
  });

  it('stops agents touching other people’s records or the inventory', async () => {
    const kabir = await session('kabir');
    const other = (await db.read('none', (s) => s.all('leads'))).find(
      (l) => l.agentId === 'ag_1' && l.stage === 'Contacted',
    )!;
    const own = (await db.read('none', (s) => s.all('leads'))).find(
      (l) => l.agentId === 'ag_2' && l.stage === 'Contacted',
    )!;
    const visit = (await db.read('none', (s) => s.all('visits'))).find(
      (v) => v.agentId === 'ag_1',
    )!;
    const move = { stage: 'Qualified' };
    expect((await call('POST', `/leads/${other.id}/move`, kabir, move)).status).toBe(404);
    expect((await call('GET', `/leads/${other.id}/activities`, kabir)).status).toBe(404);
    expect(
      (await call('POST', `/visits/${visit.id}/close`, kabir, { status: 'Cancelled' })).status,
    ).toBe(404);
    expect((await call('POST', `/leads/${own.id}/move`, kabir, move)).status).toBe(200);
    expect((await call('PUT', `/leads/${own.id}`, kabir, { ...own, agentId: 'ag_1' })).status).toBe(
      403,
    );
    expect((await call('DELETE', `/leads/${own.id}`, kabir)).status).toBe(403);
    expect((await call('DELETE', '/properties/p_00001', kabir)).status).toBe(403);

    // A duplicate check must not leak another agent's customer.
    const res = await call('PUT', `/leads/${own.id}`, kabir, { ...own, phone: other.phone });
    expect(res.status).toBe(409);
    expect(await res.text()).not.toContain(other.name);
  });

  it('lets visitors of a public demo pick a person, with no passwords to use or change', async () => {
    let prepared = 0;
    app = createApp(db, new Auth(sql, { secureCookie: true, now: () => now }), () => now, {
      prepare: async () => void prepared++,
      address: () => '1',
    });
    const people = (await (await call('GET', '/public/demo')).json()) as { email: string }[];
    expect(people.map((p) => p.email)).toContain('manager@plotline.test');
    expect((await call('POST', '/public/demo', '', { email: 'x@y.z' })).status).toBe(404);
    const res = await call('POST', '/public/demo', '', { email: 'manager@plotline.test' });
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/Secure/);
    expect(prepared).toBe(2);
    const me = cookie.split(';')[0];
    expect((await call('GET', '/snapshot', me)).status).toBe(200);
    const change = { current: 'secret', password: 'a new password' };
    expect((await call('POST', '/password', me, change)).status).toBe(403);
  });
});
