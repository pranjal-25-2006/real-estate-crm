import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import type { Database } from '../shared/database.ts';
import { createApi } from '../shared/api.ts';
import type { Me } from '../shared/types.ts';
import type { Auth } from './auth.ts';

export function createApp(db: Database, auth: Auth, now: () => number = Date.now) {
  const app = new Hono<{ Variables: { me: Me } }>();
  app.use(secureHeaders());
  app.use('/api/*', bodyLimit({ maxSize: 64 * 1024 }));
  app.get('/health', (c) => c.json({ ok: true }));
  app.route('/api', auth.routes());
  app.use('/api/*', auth.guard);
  app.route(
    '/',
    createApi(db, (c) => c.get('me'), now),
  );
  app.use('*', serveStatic({ root: './dist' }));
  return app;
}
