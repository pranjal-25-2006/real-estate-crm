import { getConnInfo } from '@hono/node-server/conninfo';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono, type Context, type Next } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { createApi, createPublicApi } from '../shared/api.ts';
import type { Database } from '../shared/database.ts';
import type { Member } from '../shared/types.ts';
import type { Auth } from './auth.ts';

const ENQUIRIES = 20;
const WINDOW = 10 * 60_000;

/** Slows down anyone flooding the public form. Counts are kept for each address, in memory. */
function limitEnquiries(now: () => number, address?: (c: Context) => string) {
  let counts = new Map<string, number>();
  let since = 0;
  return async (c: Context, next: Next) => {
    if (now() - since > WINDOW) {
      counts = new Map();
      since = now();
    }
    // There is no connection when a test calls the app directly.
    const from = address?.(c) ?? (c.env?.incoming ? (getConnInfo(c).remote.address ?? '') : '');
    const count = (counts.get(from) ?? 0) + 1;
    counts.set(from, count);
    if (count > ENQUIRIES)
      return c.json({ error: 'Too many enquiries just now. Please try again later.' }, 429);
    await next();
  };
}

/** Set only on a public demo, where a proxy says who is calling. */
interface OpenDemo {
  prepare: () => Promise<void>;
  address: (c: Context) => string;
}

export function createApp(
  db: Database,
  auth: Auth,
  now: () => number = Date.now,
  openDemo?: OpenDemo,
) {
  const app = new Hono<{ Variables: { me: Member } }>();
  app.use(secureHeaders());
  app.use('/api/*', bodyLimit({ maxSize: 1024 * 1024 }));
  app.get('/health', (c) => c.json({ ok: true }));
  app.post('/api/public/enquiries', limitEnquiries(now, openDemo?.address));
  if (openDemo) app.route('/api', auth.demoRoutes(openDemo.prepare, openDemo.address));
  app.route('/', createPublicApi(db, now));
  app.route('/api', auth.routes(db));
  app.use('/api/*', auth.guard);
  app.route(
    '/',
    createApi(db, (c) => c.get('me'), now),
  );
  app.use('*', serveStatic({ root: './dist' }));
  return app;
}
