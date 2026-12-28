import { Hono, type Context } from 'hono';
import type { z } from 'zod';
import * as s from './schemas.ts';
import { DomainError, type CrmService } from './service.ts';
import type { Viewer } from './types.ts';

export function sendError(error: Error, c: Context) {
  if (error instanceof DomainError) return c.json({ error: error.message }, error.status);
  console.error(error);
  return c.json({ error: 'Something went wrong. Nothing was changed.' }, 500);
}

/**
 * The HTTP API. Hono speaks plain Request/Response, so the Node server and the
 * browser-only demo run this same function.
 */
export function createApi(service: CrmService, viewerOf?: (c: Context) => Viewer) {
  const api = new Hono().basePath('/api');

  const crmFor = (c: Context) => (viewerOf ? service.as(viewerOf(c)) : service);

  const parse = <T extends z.ZodType>(schema: T, value: unknown): z.infer<T> => {
    const result = schema.safeParse(value);
    if (!result.success) throw new DomainError(400, result.error.issues[0].message);
    return result.data;
  };
  const body = async <T extends z.ZodType>(c: Context, schema: T) =>
    parse(schema, await c.req.json().catch(() => undefined));

  api.onError(sendError);
  api.notFound((c) => c.json({ error: 'No such endpoint.' }, 404));

  api.get('/snapshot', (c) => c.json(crmFor(c).snapshot()));
  api.get('/analytics', (c) => {
    const q = parse(s.analyticsQuery, c.req.query());
    return c.json(crmFor(c).analytics(q.days, q.agentId || null));
  });

  api.post('/leads', async (c) => c.json(crmFor(c).createLead(await body(c, s.leadInput)), 201));
  api.put('/leads/:id', async (c) =>
    c.json(crmFor(c).updateLead(c.req.param('id'), await body(c, s.leadInput))),
  );
  api.delete('/leads/:id', (c) => {
    crmFor(c).deleteLead(c.req.param('id'));
    return c.json({ ok: true });
  });
  api.post('/leads/:id/move', async (c) =>
    c.json(crmFor(c).moveLead(c.req.param('id'), await body(c, s.moveInput))),
  );
  api.get('/leads/:id/activities', (c) => c.json(crmFor(c).activities(c.req.param('id'))));
  api.post('/leads/:id/activities', async (c) => {
    const { kind, text } = await body(c, s.contactInput);
    crmFor(c).logContact(c.req.param('id'), kind, text);
    return c.json({ ok: true }, 201);
  });
  api.get('/leads/:id/matches', (c) => c.json(crmFor(c).matchesForLead(c.req.param('id'))));

  api.post('/properties', async (c) =>
    c.json(crmFor(c).createProperty(await body(c, s.propertyInput)), 201),
  );
  api.put('/properties/:id', async (c) =>
    c.json(crmFor(c).updateProperty(c.req.param('id'), await body(c, s.propertyInput))),
  );
  api.delete('/properties/:id', (c) => {
    crmFor(c).deleteProperty(c.req.param('id'));
    return c.json({ ok: true });
  });
  api.get('/properties/:id/matches', (c) =>
    c.json(crmFor(c).matchesForProperty(c.req.param('id'))),
  );

  api.post('/visits', async (c) =>
    c.json(crmFor(c).scheduleVisit(await body(c, s.visitInput)), 201),
  );
  api.post('/visits/:id/reschedule', async (c) =>
    c.json(crmFor(c).rescheduleVisit(c.req.param('id'), (await body(c, s.visitTime)).at)),
  );
  api.post('/visits/:id/close', async (c) =>
    c.json(crmFor(c).closeVisit(c.req.param('id'), await body(c, s.visitOutcome))),
  );

  api.post('/follow-ups', async (c) =>
    c.json(crmFor(c).createFollowUp(await body(c, s.followUpInput)), 201),
  );
  api.post('/follow-ups/:id/complete', (c) =>
    c.json(crmFor(c).completeFollowUp(c.req.param('id'))),
  );
  api.post('/follow-ups/:id/snooze', (c) => c.json(crmFor(c).snoozeFollowUp(c.req.param('id'))));

  return api;
}
