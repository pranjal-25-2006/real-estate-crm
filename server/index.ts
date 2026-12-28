import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { open } from './setup.ts';

const port = Number(process.env.PORT ?? 8787);
const hostname = process.env.HOST ?? '127.0.0.1';
const { db, auth } = await open();

serve({ fetch: createApp(db, auth).fetch, port, hostname }, () =>
  console.log(`Plotline is running at http://${hostname}:${port}`),
);
