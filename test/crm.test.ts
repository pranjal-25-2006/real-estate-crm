import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Sql } from '../server/sql.ts';
import { createApi, createPublicApi } from '../shared/api.ts';
import { matchLead } from '../shared/rules.ts';
import { createSeed } from '../shared/seed.ts';
import { MemoryDatabase, type Database } from '../shared/database.ts';
import { MemoryStore } from '../shared/store.ts';
import { DAY, HOUR, iso, startOfDay } from '../shared/time.ts';
import type {
  Analytics,
  FollowUp,
  Lead,
  Property,
  TableName,
  Visit,
  ImportResult,
  Listing,
} from '../shared/types.ts';
import { freshDatabase, openTestSql } from './postgres.ts';

/** Row order is not part of the contract, so compare lists by id. */
const sortRows = (data: object) =>
  Object.fromEntries(
    Object.entries(data).map(([k, v]) => [
      k,
      Array.isArray(v) && v[0]?.id ? v.toSorted((a, b) => a.id.localeCompare(b.id)) : v,
    ]),
  );

const T0 = Date.parse('2026-12-28T06:30:00Z'); // noon in Pune
const engines = ['memory', 'postgres'] as const;

// Every rule is checked through the API, on both storage engines.
describe.each(engines)('CRM on %s', (engine) => {
  let db: Database;
  let sql: Sql;
  let now: number;
  let api: ReturnType<typeof createApi>;

  beforeAll(async () => {
    if (engine === 'postgres') sql = await openTestSql();
  });
  afterAll(() => sql?.close());
  beforeEach(async () => {
    if (engine === 'postgres') db = await freshDatabase(sql, createSeed(T0));
    else db = new MemoryDatabase(new MemoryStore(createSeed(T0)));
    now = T0;
    api = createApi(db, undefined, () => now);
  });
  const all = <K extends TableName>(table: K) => db.read('none', (s) => s.all(table));
  const get = async <K extends TableName>(table: K, id: string) =>
    (await db.read('none', (s) => s.get(table, id)))!;

  const call = async <T = { error: string }>(method: string, path: string, body?: unknown) => {
    const res = await api.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as T };
  };
  const input = {
    name: 'Test Buyer',
    phone: '+91 50000 00001',
    email: '',
    source: 'Referral',
    agentId: 'ag_1',
    budgetMin: 8000000,
    budgetMax: 12000000,
    type: 'Apartment',
    bhk: 2,
    localities: ['Baner'],
    timeline: 'Immediate',
  };
  const addLead = async (extra = {}) =>
    (await call<Lead>('POST', '/leads', { ...input, ...extra })).body;
  const freeUnit = async () => (await all('properties')).find((p) => p.status === 'Available')!;
  const lead = (id: string) => get('leads', id);
  const book = (id: string, unit: Property) =>
    call('POST', `/leads/${id}/move`, {
      stage: 'Booked',
      propertyId: unit.id,
      dealValue: unit.price,
    });

  it('gives a new lead a first follow-up within the hour', async () => {
    const { id } = await addLead();
    const tasks = (await all('followUps')).filter((f) => f.leadId === id);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].dueAt).toBe(iso(T0 + HOUR));
  });

  it('refuses a duplicate phone number however it is typed', async () => {
    await addLead();
    const again = await call('POST', '/leads', { ...input, name: 'Twin', phone: '5000000001' });
    expect(again.status).toBe(409);
    expect(again.body.error).toContain('Test Buyer');
  });

  it('rejects bad input with a readable message', async () => {
    expect((await call('POST', '/leads', { ...input, name: ' ' })).body.error).toBe(
      'Name is needed.',
    );
    expect((await call('POST', '/leads', { ...input, budgetMin: 99000000 })).status).toBe(400);
    expect((await call('POST', '/leads')).status).toBe(400);
    expect((await call('POST', '/leads/nope/move', { stage: 'New' })).status).toBe(404);
  });

  it('books a unit once, and releases it when the booking falls through', async () => {
    const [a, b] = [await addLead(), await addLead({ phone: '5000000002' })];
    const unit = await freeUnit();
    expect((await book(a.id, unit)).status).toBe(200);
    expect((await get('properties', unit.id)).status).toBe('Booked');
    expect((await book(b.id, unit)).status).toBe(409);
    expect((await lead(b.id)).stage).toBe('New');

    await call('POST', `/leads/${a.id}/move`, { stage: 'Negotiation' });
    expect((await get('properties', unit.id)).status).toBe('Available');
    expect(await lead(a.id)).toMatchObject({ propertyId: null, dealValue: null, bookedAt: null });
    expect((await book(b.id, unit)).status).toBe(200);
  });

  it('needs a unit and price to book, and a reason to lose', async () => {
    const { id } = await addLead();
    expect((await call('POST', `/leads/${id}/move`, { stage: 'Booked' })).status).toBe(400);
    expect((await call('POST', `/leads/${id}/move`, { stage: 'Lost' })).status).toBe(400);
    expect((await lead(id)).stage).toBe('New');
  });

  it('clears open work when a lead is lost', async () => {
    const { id } = await addLead();
    await call('POST', '/visits', {
      leadId: id,
      propertyId: (await freeUnit()).id,
      at: iso(T0 + 40 * DAY),
    });
    await call('POST', `/leads/${id}/move`, { stage: 'Lost', lostReason: 'Bought elsewhere' });
    expect((await all('followUps')).some((f) => f.leadId === id && !f.doneAt)).toBe(false);
    expect((await all('visits')).find((v) => v.leadId === id)!.status).toBe('Cancelled');
  });

  it('moves a lead to Site visit when one is scheduled, and stops an agent double booking', async () => {
    const [a, b] = [await addLead(), await addLead({ phone: '5000000002' })];
    const at = T0 + 40 * DAY;
    const visit = { propertyId: (await freeUnit()).id };
    expect((await call('POST', '/visits', { ...visit, leadId: a.id, at: iso(at) })).status).toBe(
      201,
    );
    expect((await lead(a.id)).stage).toBe('Site visit');
    const clash = { ...visit, leadId: b.id, at: iso(at + HOUR / 2) };
    expect((await call('POST', '/visits', clash)).status).toBe(409);
    expect((await call('POST', '/visits', { ...clash, at: iso(at + HOUR) })).status).toBe(201);
    expect((await call('POST', '/visits', { ...clash, at: iso(T0 - DAY) })).status).toBe(400);
  });

  it('turns a finished visit into a call the next morning', async () => {
    const { id } = await addLead();
    const { body: visit } = await call<Visit>('POST', '/visits', {
      leadId: id,
      propertyId: (await freeUnit()).id,
      at: iso(T0 + 40 * DAY),
    });
    const done = { status: 'Done', interest: 5, feedback: 'Loved it' };
    expect((await call('POST', `/visits/${visit.id}/close`, done)).status).toBe(409);
    now = T0 + 40 * DAY + HOUR;
    expect((await call('POST', `/visits/${visit.id}/close`, done)).status).toBe(200);
    expect((await call('POST', `/visits/${visit.id}/close`, done)).status).toBe(409);
    const due = (await all('followUps')).filter((f) => f.leadId === id && f.channel === 'Call');
    expect(due.map((f) => f.dueAt)).toContain(iso(startOfDay(now) + DAY + 11 * HOUR));
  });

  it('completes and snoozes follow-ups', async () => {
    const { id } = await addLead();
    const task = (await all('followUps')).find((f) => f.leadId === id)!;
    now += 5 * DAY;
    const { body } = await call<FollowUp>('POST', `/follow-ups/${task.id}/snooze`);
    expect(Date.parse(body.dueAt)).toBe(startOfDay(now) + DAY + 11 * HOUR);
    await call('POST', `/follow-ups/${task.id}/complete`);
    expect((await lead(id)).stage).toBe('Contacted');
    expect((await call('POST', `/follow-ups/${task.id}/complete`)).status).toBe(409);
  });

  it('hands open work to the new agent', async () => {
    const { id } = await addLead();
    await call('PUT', `/leads/${id}`, { ...input, agentId: 'ag_2' });
    expect((await all('followUps')).find((f) => f.leadId === id)!.agentId).toBe('ag_2');
  });

  it('protects units that are booked or have history', async () => {
    const { id } = await addLead();
    const unit = await freeUnit();
    const { id: _id, projectId, floor, line, listedAt, ...fields } = unit;
    expect(
      (await call('PUT', `/properties/${unit.id}`, { ...fields, status: 'Booked' })).status,
    ).toBe(409);
    await book(id, unit);
    expect(
      (await call('PUT', `/properties/${unit.id}`, { ...fields, status: 'Available' })).status,
    ).toBe(409);
    expect((await call('DELETE', `/properties/${unit.id}`)).status).toBe(409);
    expect(
      (await call('PUT', `/properties/${unit.id}`, { ...fields, status: 'Sold' })).status,
    ).toBe(200);
    expect((await call('POST', `/leads/${id}/move`, { stage: 'New' })).status).toBe(409);
  });

  it('only suggests available units within reach', async () => {
    const { id } = await addLead();
    const { body } = await call<{ propertyId: string; fit: number }[]>(
      'GET',
      `/leads/${id}/matches`,
    );
    expect(body.length).toBeGreaterThan(0);
    for (const m of body) {
      const p = await get('properties', m.propertyId);
      expect(p.status).toBe('Available');
      expect(p.price).toBeLessThanOrEqual(12000000 * 1.05);
    }
  });

  it('lets only one of two people book the same unit at the same moment', async () => {
    const buyers = [await addLead(), await addLead({ phone: '5000000002' })];
    const unit = await freeUnit();
    const results = await Promise.all(buyers.map((b) => book(b.id, unit)));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await all('leads')).filter((l) => l.propertyId === unit.id)).toHaveLength(1);
  });

  it('deletes a lead with its visits, follow-ups and history', async () => {
    const { id } = await addLead();
    expect((await call('GET', `/leads/${id}/activities`)).body).toHaveLength(1);
    expect((await call('DELETE', `/leads/${id}`)).status).toBe(200);
    expect((await call('GET', `/leads/${id}/activities`)).status).toBe(404);
    expect((await all('followUps')).some((f) => f.leadId === id)).toBe(false);
  });

  it('gives the same answers whichever database is underneath', async () => {
    const same = createApi(
      new MemoryDatabase(new MemoryStore(createSeed(T0))),
      undefined,
      () => T0,
    );
    for (const path of ['/snapshot', '/analytics?days=90']) {
      const expected = await (await same.request(`/api${path}`)).json();
      expect(sortRows((await call('GET', path)).body)).toEqual(sortRows(expected));
    }
  });

  it('plans payments that add up to the price, and guards money already received', async () => {
    const { id } = await addLead();
    const unit = await freeUnit();
    await call('POST', `/leads/${id}/move`, {
      stage: 'Booked',
      propertyId: unit.id,
      dealValue: 12345678,
    });
    const plan = (await all('payments')).filter((p) => p.leadId === id);
    expect(plan).toHaveLength(5);
    expect(plan.reduce((n, p) => n + p.amount, 0)).toBe(12345678);

    const pay = { mode: 'UPI', reference: 'T1' };
    expect((await call('POST', `/payments/${plan[0].id}/receive`, pay)).status).toBe(200);
    expect((await call('POST', `/payments/${plan[0].id}/receive`, pay)).status).toBe(409);
    expect((await call('POST', `/leads/${id}/move`, { stage: 'Negotiation' })).status).toBe(409);
    expect((await call('POST', `/payments/${plan[0].id}/undo`)).status).toBe(200);
    expect((await call('POST', `/leads/${id}/move`, { stage: 'Negotiation' })).status).toBe(200);
    expect((await all('payments')).some((p) => p.leadId === id)).toBe(false);
  });

  it('imports good rows and explains the rest', async () => {
    const { agentId: _, ...row } = input;
    const { body } = await call<ImportResult>('POST', '/leads/import', {
      rows: [
        { ...row, name: 'Row One', phone: '5000000011' },
        { ...row, name: 'Row Two', phone: '5000000011' },
        { ...row, name: 'Row Three', phone: 'x' },
        null,
        { ...row, name: 'Row Five', phone: '5000000015' },
      ],
    });
    expect(body.added).toBe(2);
    expect(body.skipped.map((s) => s.row)).toEqual([2, 3, 4]);
    expect(body.skipped[0].reason).toContain('Row One');
    const names = (await all('leads')).map((l) => l.name);
    expect(names).toContain('Row Five');
    expect(names).not.toContain('Row Two');
  });

  it('hands a leaving agent’s open leads to a colleague and gives them no more', async () => {
    const { id } = await addLead();
    expect((await call('POST', '/agents/ag_1/retire', { to: 'ag_1' })).status).toBe(400);
    expect((await call('POST', '/agents/ag_1/retire', { to: 'ag_2' })).status).toBe(200);
    expect((await lead(id)).agentId).toBe('ag_2');
    const open = (await all('leads')).filter((l) => l.stage !== 'Booked' && l.stage !== 'Lost');
    expect(open.some((l) => l.agentId === 'ag_1')).toBe(false);
    expect((await call('POST', '/leads', { ...input, phone: '5000000002' })).status).toBe(409);
  });

  it('turns a website enquiry into a lead for the least busy agent', async () => {
    const site = createPublicApi(db, () => now);
    const send = (extra = {}) => {
      const { source: _s, agentId: _a, budgetMin: _b, ...rest } = input;
      return site.request('/api/public/enquiries', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...rest, message: 'Is parking included?', ...extra }),
      });
    };
    const load = Map.groupBy(
      (await all('leads')).filter((l) => l.stage !== 'Booked' && l.stage !== 'Lost'),
      (l) => l.agentId,
    );
    const least = Math.min(...[...load.values()].map((l) => l.length));
    expect((await send()).status).toBe(201);
    const made = (await all('leads')).find((l) => l.phone === input.phone)!;
    expect(made.source).toBe('Website');
    expect(load.get(made.agentId)!.length).toBe(least);

    // The same person again: same answer to them, a call back for us, no second lead.
    const again = await send({ name: 'Somebody Else' });
    expect(await again.json()).toEqual({ ok: true });
    expect((await all('leads')).filter((l) => l.phone === input.phone)).toHaveLength(1);
    expect((await all('followUps')).filter((f) => f.leadId === made.id)).toHaveLength(2);

    await send({ phone: '5000000099', website: 'spam.example' });
    expect((await all('leads')).some((l) => l.phone === '5000000099')).toBe(false);
  });

  it('shows strangers what is on sale, and nothing about people', async () => {
    const res = await createPublicApi(db, () => now).request('/api/public/listings');
    const text = await res.text();
    const count = (JSON.parse(text) as Listing[]).reduce((n, l) => n + l.available, 0);
    const units = (await all('properties')).filter((p) => p.status === 'Available');
    expect(count).toBe(units.length);
    for (const l of (await all('leads')).slice(0, 20)) expect(text).not.toContain(l.name);
  });

  it('counts analytics that add up', async () => {
    const before = (await call<Analytics>('GET', '/analytics?days=30')).body;
    const { id } = await addLead();
    const unit = await freeUnit();
    now += HOUR;
    await book(id, unit);
    const after = (await call<Analytics>('GET', '/analytics?days=30')).body;
    expect(after.kpis.leads.now).toBe(before.kpis.leads.now + 1);
    expect(after.kpis.value.now).toBe(before.kpis.value.now + unit.price);
    expect(after.funnel[0].count).toBe(after.kpis.leads.now);
    expect(after.sources.reduce((n, s) => n + s.leads, 0)).toBe(after.kpis.leads.now);
    expect(after.agents.reduce((n, a) => n + a.value, 0)).toBe(after.kpis.value.now);
    const total = (key: 'leads' | 'value') => after.trend.reduce((n, t) => n + t[key], 0);
    expect(total('leads')).toBe(after.kpis.leads.now);
    expect(total('value')).toBe(after.kpis.value.now);
    expect(after.arrivals.flat().reduce((a, b) => a + b, 0)).toBe(after.kpis.leads.now);
    for (let i = 1; i < after.funnel.length; i++)
      expect(after.funnel[i].count).toBeLessThanOrEqual(after.funnel[i - 1].count);
  });
});

it('rolls back every write when a rule fails halfway', () => {
  const store = new MemoryStore(createSeed(T0));
  const before = store.all('leads').length;
  expect(() =>
    store.transaction(() => {
      store.remove('leads', store.all('leads')[0].id);
      throw new Error('no');
    }),
  ).toThrow();
  expect(store.all('leads')).toHaveLength(before);
});

it('makes demo data that obeys the rules at any time of day', () => {
  for (let hour = 0; hour < 24; hour += 3) {
    const now = startOfDay(T0) + hour * HOUR;
    const seed = createSeed(now);
    const units = new Map(seed.properties.map((p) => [p.id, p]));
    const held = seed.leads.filter((l) => l.propertyId).map((l) => l.propertyId!);
    expect(new Set(held).size).toBe(held.length);
    expect(seed.properties.filter((p) => ['Booked', 'Sold'].includes(p.status))).toHaveLength(
      held.length,
    );
    for (const l of seed.leads) {
      expect(l.stage === 'Booked').toBe(l.propertyId !== null);
      if (l.propertyId) expect(matchLead(l, units.get(l.propertyId)!)).not.toBeNull();
    }
    for (const a of seed.activities) expect(Date.parse(a.at)).toBeLessThanOrEqual(now);
    const busy = seed.visits.map((v) => v.agentId + v.at);
    expect(new Set(busy).size).toBe(busy.length);
    expect(new Set(seed.leads.map((l) => l.phone)).size).toBe(seed.leads.length);
  }
});
