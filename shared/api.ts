import { Hono, type Context } from 'hono';
import type { z } from 'zod';
import * as s from './schemas.ts';
import type { Activities, Database } from './database.ts';
import { CrmService, DomainError } from './service.ts';
import type { Viewer } from './types.ts';

export function sendError(error: Error, c: Context) {
  if (error instanceof DomainError) return c.json({ error: error.message }, error.status);
  console.error(error);
  return c.json({ error: 'Something went wrong. Nothing was changed.' }, 500);
}

export const parse = <T extends z.ZodType>(schema: T, value: unknown): z.infer<T> => {
  const result = schema.safeParse(value);
  if (!result.success) throw new DomainError(400, result.error.issues[0].message);
  return result.data;
};
export const body = async <T extends z.ZodType>(c: Context, schema: T) =>
  parse(schema, await c.req.json().catch(() => undefined));

/**
 * The HTTP API. Hono speaks plain Request/Response, so the Node server and the
 * browser-only demo run this same function.
 */
export function createApi(
  db: Database,
  viewerOf?: (c: Context) => Viewer,
  now: () => number = Date.now,
) {
  const api = new Hono().basePath('/api');

  const read = <T>(c: Context, activities: Activities, work: (crm: CrmService) => T) =>
    db.read(activities, (store) => work(new CrmService(store, now, viewerOf?.(c))));
  const write = <T>(c: Context, work: (crm: CrmService) => T) =>
    db.write((store) => work(new CrmService(store, now, viewerOf?.(c))));

  api.onError(sendError);
  api.notFound((c) => c.json({ error: 'No such endpoint.' }, 404));

  api.get('/snapshot', async (c) => c.json(await read(c, 'contacts', (crm) => crm.snapshot())));
  api.get('/analytics', async (c) => {
    const q = parse(s.analyticsQuery, c.req.query());
    return c.json(await read(c, 'contacts', (crm) => crm.analytics(q.days, q.agentId || null)));
  });

  api.get('/recent', async (c) =>
    c.json(await read(c, 'recent', (crm) => crm.recent(c.req.query('agentId') || null))),
  );

  api.post('/leads/import', async (c) => {
    const { rows, agentId } = await body(c, s.importInput);
    return c.json(await write(c, (crm) => crm.importLeads(rows, agentId)));
  });
  api.post('/leads', async (c) => {
    const input = await body(c, s.leadInput);
    return c.json(await write(c, (crm) => crm.createLead(input)), 201);
  });
  api.put('/leads/:id', async (c) => {
    const input = await body(c, s.leadInput);
    return c.json(await write(c, (crm) => crm.updateLead(c.req.param('id'), input)));
  });
  api.delete('/leads/:id', async (c) => {
    await write(c, (crm) => crm.deleteLead(c.req.param('id')));
    return c.json({ ok: true });
  });
  api.post('/leads/:id/move', async (c) => {
    const input = await body(c, s.moveInput);
    return c.json(await write(c, (crm) => crm.moveLead(c.req.param('id'), input)));
  });
  api.get('/leads/:id/activities', async (c) => {
    const leadId = c.req.param('id');
    return c.json(await read(c, { leadId }, (crm) => crm.activities(leadId)));
  });
  api.post('/leads/:id/activities', async (c) => {
    const { kind, text } = await body(c, s.contactInput);
    await write(c, (crm) => crm.logContact(c.req.param('id'), kind, text));
    return c.json({ ok: true }, 201);
  });
  api.get('/leads/:id/matches', async (c) =>
    c.json(await read(c, 'none', (crm) => crm.matchesForLead(c.req.param('id')))),
  );

  api.post('/properties', async (c) => {
    const input = await body(c, s.propertyInput);
    return c.json(await write(c, (crm) => crm.createProperty(input)), 201);
  });
  api.put('/properties/:id', async (c) => {
    const input = await body(c, s.propertyInput);
    return c.json(await write(c, (crm) => crm.updateProperty(c.req.param('id'), input)));
  });
  api.delete('/properties/:id', async (c) => {
    await write(c, (crm) => crm.deleteProperty(c.req.param('id')));
    return c.json({ ok: true });
  });
  api.get('/properties/:id/matches', async (c) =>
    c.json(await read(c, 'none', (crm) => crm.matchesForProperty(c.req.param('id')))),
  );

  api.post('/visits', async (c) => {
    const input = await body(c, s.visitInput);
    return c.json(await write(c, (crm) => crm.scheduleVisit(input)), 201);
  });
  api.post('/visits/:id/reschedule', async (c) => {
    const { at } = await body(c, s.visitTime);
    return c.json(await write(c, (crm) => crm.rescheduleVisit(c.req.param('id'), at)));
  });
  api.post('/visits/:id/close', async (c) => {
    const input = await body(c, s.visitOutcome);
    return c.json(await write(c, (crm) => crm.closeVisit(c.req.param('id'), input)));
  });

  api.post('/payments/:id/receive', async (c) => {
    const input = await body(c, s.paymentInput);
    return c.json(await write(c, (crm) => crm.receivePayment(c.req.param('id'), input)));
  });
  api.post('/payments/:id/undo', async (c) =>
    c.json(await write(c, (crm) => crm.undoPayment(c.req.param('id')))),
  );

  api.post('/agents', async (c) => {
    const { name } = await body(c, s.agentInput);
    return c.json(await write(c, (crm) => crm.addAgent(name)), 201);
  });
  api.post('/agents/:id/retire', async (c) => {
    const { to } = await body(c, s.handoverInput);
    return c.json(await write(c, (crm) => crm.retireAgent(c.req.param('id'), to)));
  });

  api.post('/follow-ups', async (c) => {
    const input = await body(c, s.followUpInput);
    return c.json(await write(c, (crm) => crm.createFollowUp(input)), 201);
  });
  api.post('/follow-ups/:id/complete', async (c) =>
    c.json(await write(c, (crm) => crm.completeFollowUp(c.req.param('id')))),
  );
  api.post('/follow-ups/:id/snooze', async (c) =>
    c.json(await write(c, (crm) => crm.snoozeFollowUp(c.req.param('id')))),
  );

  return api;
}

/** The two things a stranger on the agency's website may do. */
export function createPublicApi(db: Database, now: () => number = Date.now) {
  const api = new Hono().basePath('/api/public');
  api.onError(sendError);
  api.get('/listings', async (c) =>
    c.json(await db.read('none', (store) => new CrmService(store, now).listings())),
  );
  api.post('/enquiries', async (c) => {
    const input = await body(c, s.enquiryInput);
    await db.write((store) => new CrmService(store, now).enquire(input));
    return c.json({ ok: true }, 201);
  });
  return api;
}
