import pg from 'pg';

type Row = Record<string, unknown>;

/** The small part of Postgres this app uses, so tests can run on an embedded one. */
export interface Sql {
  query(text: string, params?: unknown[]): Promise<Row[]>;
  /** Runs several statements with no parameters. */
  script(text: string): Promise<void>;
  transaction<T>(work: (sql: Pick<Sql, 'query'>) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** Any Postgres, given its connection string. Made for Neon's pooled one. */
export function connect(url: string): Sql {
  const pool = new pg.Pool({
    connectionString: url,
    max: 10,
    // Let go of connections early, so an idle Neon database can go to sleep.
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
  });
  // A sleeping or restarted database drops idle connections. The pool replaces them.
  pool.on('error', (error) => console.warn(`Idle database connection lost: ${error.message}`));
  return {
    query: async (text, params) => (await pool.query(text, params)).rows,
    script: async (text) => void (await pool.query(text)),
    async transaction(work) {
      const client = await pool.connect();
      let broken: Error | undefined;
      try {
        await client.query('BEGIN');
        const result = await work({
          query: async (text, params) => (await client.query(text, params)).rows,
        });
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch((e: Error) => (broken = e));
        throw error;
      } finally {
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}
