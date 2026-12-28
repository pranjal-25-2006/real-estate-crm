import { PGlite } from '@electric-sql/pglite';
import { PostgresDatabase } from '../server/postgres.ts';
import { connect, type Sql } from '../server/sql.ts';
import type { Dataset } from '../shared/types.ts';

/**
 * Tests run on PGlite, a real Postgres compiled to run inside Node, so they need no setup.
 * Set TEST_DATABASE_URL to use a server instead. Its `plotline` schema is ERASED.
 */
export async function openTestSql(): Promise<Sql> {
  if (process.env.TEST_DATABASE_URL) return connect(process.env.TEST_DATABASE_URL);
  const lite = await PGlite.create();
  type Row = Record<string, unknown>;
  return {
    query: async (text, params) => (await lite.query<Row>(text, params)).rows,
    script: async (text) => void (await lite.exec(text)),
    transaction: (work) =>
      lite.transaction((tx) =>
        work({ query: async (text, params) => (await tx.query<Row>(text, params)).rows }),
      ),
    close: () => lite.close(),
  };
}

export async function freshDatabase(sql: Sql, dataset: Dataset) {
  await sql.script('DROP SCHEMA IF EXISTS plotline CASCADE');
  const db = new PostgresDatabase(sql);
  await db.migrate();
  await db.load(dataset);
  return db;
}
