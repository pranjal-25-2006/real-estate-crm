// The API as one Vercel function, for the public demo. `npm run build:vercel` bundles this
// file; the web app is served as static files.
import { getRequestListener } from '@hono/node-server';
import { createSeed } from '../shared/seed.ts';
import { TABLES } from '../shared/store.ts';
import { createApp } from './app.ts';
import { Auth } from './auth.ts';
import { PostgresDatabase, tableName } from './postgres.ts';
import { connect, type Sql } from './sql.ts';

const today = () => new Date().toISOString().slice(0, 10);

/** The first visit of a day replaces everything. The lock lets one visitor do it while others wait. */
async function startDay(sql: Sql) {
  const isToday = async (on: Pick<Sql, 'query'>) =>
    (await on.query('SELECT 1 FROM plotline.demo_day WHERE day = $1', [today()])).length > 0;
  if (await isToday(sql)) return;
  await sql.transaction(async (tx) => {
    await tx.query('LOCK TABLE plotline.demo_day IN ACCESS EXCLUSIVE MODE');
    if (await isToday(tx)) return;
    // The same classes, working inside this transaction.
    const inner: Sql = { ...sql, query: tx.query, transaction: (work) => work(tx) };
    await tx.query(
      `TRUNCATE plotline.demo_day, plotline.sessions, plotline.users, ${TABLES.map(tableName).join(', ')}`,
    );
    const seed = createSeed(Date.now());
    await new PostgresDatabase(inner).load(seed);
    // Nobody is told this password, so picking a person is the only way in.
    await new Auth(inner, { secureCookie: true }).addDemoUsers(seed.agents, crypto.randomUUID());
    await tx.query('INSERT INTO plotline.demo_day VALUES ($1)', [today()]);
  });
}

async function start(url: string) {
  const sql = connect(url);
  const db = new PostgresDatabase(sql);
  await sql.transaction(async (tx) => {
    // Several copies of the function can start at once, and IF NOT EXISTS alone is not safe then.
    await tx.query('SELECT pg_advisory_xact_lock(7051997)');
    await new PostgresDatabase({ ...sql, script: async (t) => void (await tx.query(t)) }).migrate();
    await tx.query('CREATE TABLE IF NOT EXISTS plotline.demo_day (day text NOT NULL)');
  });
  await startDay(sql);
  return createApp(db, new Auth(sql, { secureCookie: true }), Date.now, {
    prepare: () => startDay(sql),
    address: (c) => c.req.header('x-real-ip') ?? 'unknown',
  });
}

let ready: ReturnType<typeof start> | undefined;
export default getRequestListener(async (req) => {
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (!url)
    return Response.json(
      {
        error:
          'No database is connected yet. Add Neon to this project in Vercel under Storage, then redeploy.',
      },
      { status: 503 },
    );
  // Started once per copy of the function and kept between requests. A failed start is tried
  // again on the next one.
  const app = await (ready ??= start(url).catch((e) => {
    ready = undefined;
    throw e;
  }));
  return app.fetch(req);
});
