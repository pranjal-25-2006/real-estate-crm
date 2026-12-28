import { createSeed } from '../shared/seed.ts';
import { CrmService } from '../shared/service.ts';
import { Auth } from './auth.ts';
import { PostgresDatabase } from './postgres.ts';
import { connect } from './sql.ts';

function databaseUrl() {
  const url = process.env.DATABASE_URL;
  if (url) return url;
  console.error(
    'DATABASE_URL is not set. Copy .env.example to .env and paste your Neon connection string.',
  );
  process.exit(1);
}

/** Connects, creates any missing tables, and adds demo data and accounts the first time. */
export async function open({ erase = false } = {}) {
  const sql = connect(databaseUrl());
  if (erase) await sql.script('DROP SCHEMA IF EXISTS plotline CASCADE');
  const db = new PostgresDatabase(sql);
  const auth = new Auth(sql, { secureCookie: process.env.SECURE_COOKIE === '1' });
  await db.migrate();
  if (await db.isEmpty()) await db.load(createSeed(Date.now()));
  await db.write((store) => new CrmService(store).addMissingPlans());
  if (await auth.isEmpty())
    await auth.addDemoUsers(
      await db.read('none', (store) => store.all('agents')),
      process.env.DEMO_PASSWORD || 'plotline-demo',
    );
  return { sql, db, auth };
}
