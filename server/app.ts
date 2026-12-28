import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { createApi } from '../shared/api.ts';
import { CrmService } from '../shared/service.ts';
import type { Me } from '../shared/types.ts';
import type { Auth } from './auth.ts';
import type { SqliteStore } from './sqlite.ts';

export function createApp(store: SqliteStore, auth: Auth, now: () => number = Date.now) {
  const app = new Hono<{ Variables: { me: Me } }>();
  app.use(secureHeaders());
  app.use('/api/*', bodyLimit({ maxSize: 64 * 1024 }));
  app.get('/health', (c) => c.json({ ok: true }));
  app.route('/api', auth.routes());
  app.use('/api/*', auth.guard);
  app.route(
    '/',
    createApi(new CrmService(store, now), (c) => c.get('me')),
  );
  app.use('*', serveStatic({ root: './dist' }));
  return app;
}
