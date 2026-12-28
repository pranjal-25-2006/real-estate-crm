import { createSeed } from '../shared/seed.ts';
import { Auth } from './auth.ts';
import { SqliteStore } from './sqlite.ts';

export const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? 'plotline-demo';

/** Opens the database, and fills it with demo data and accounts the first time. */
export function open() {
  const store = new SqliteStore(process.env.DB_PATH ?? 'data/plotline.db');
  const auth = new Auth(store.db, { secureCookie: process.env.SECURE_COOKIE === '1' });
  if (store.isEmpty) store.load(createSeed(Date.now()));
  if (auth.isEmpty) auth.addDemoUsers(store.all('agents'), DEMO_PASSWORD);
  return { store, auth };
}
