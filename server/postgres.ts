import { readFile } from 'node:fs/promises';
import type { Activities, Database } from '../shared/database.ts';
import { CONTACT_KINDS } from '../shared/rules.ts';
import { DomainError } from '../shared/service.ts';
import { MemoryStore, TABLES, type Store } from '../shared/store.ts';
import type { Dataset, TableName, Tables } from '../shared/types.ts';
import type { Sql } from './sql.ts';

/** Any number works, as long as nothing else in the database locks on the same one. */
const WRITE_LOCK = 7_051_996;

const snake = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const camel = (key: string) => key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
const isTime = (column: string) => column === 'at' || column.endsWith('_at');
export const tableName = (table: TableName) => `plotline.${snake(table)}`;

const encode = (row: object) =>
  Object.fromEntries(Object.entries(row).map(([k, v]) => [snake(k), v]));
const decode = (row: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(row).map(([k, v]) => [
      camel(k),
      // Postgres writes +00:00 where JavaScript writes Z. The rules compare times as text.
      isTime(k) && v ? new Date(v as string).toISOString() : v,
    ]),
  );

/** A working copy of the records that remembers what was changed. */
class WorkingCopy extends MemoryStore {
  changed = new Map<TableName, Map<string, object>>(TABLES.map((t) => [t, new Map()]));
  removed = new Map<TableName, Set<string>>(TABLES.map((t) => [t, new Set()]));

  put<K extends TableName>(table: K, row: Tables[K]) {
    super.put(table, row);
    this.changed.get(table)!.set(row.id, row);
    this.removed.get(table)!.delete(row.id);
  }
  remove(table: TableName, id: string) {
    super.remove(table, id);
    this.changed.get(table)!.delete(id);
    this.removed.get(table)!.add(id);
  }
  transaction<T>(fn: () => T): T {
    const { changed, removed } = this;
    this.changed = new Map([...changed].map(([t, rows]) => [t, new Map(rows)]));
    this.removed = new Map([...removed].map(([t, ids]) => [t, new Set(ids)]));
    try {
      return super.transaction(fn);
    } catch (error) {
      Object.assign(this, { changed, removed });
      throw error;
    }
  }
}

export class PostgresDatabase implements Database {
  constructor(private sql: Sql) {}

  /** Creates the tables if they are missing. Safe to run on every start. */
  async migrate() {
    await this.sql.script(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  }

  async isEmpty() {
    const [row] = await this.sql.query(
      `SELECT NOT EXISTS (SELECT 1 FROM plotline.agents) AS empty`,
    );
    return row.empty === true;
  }

  async load(dataset: Dataset) {
    await this.sql.transaction(async (sql) => {
      for (const t of TABLES) await save(sql, t, dataset[t]);
    });
  }

  async read<T>(activities: Activities, work: (store: Store) => T) {
    return work(new MemoryStore(await fetchAll(this.sql, activities)));
  }

  /**
   * Writers take turns. Each one sees everything the last one saved, so two people
   * cannot both pass a "this unit is free" check. Readers never wait.
   */
  async write<T>(work: (store: Store) => T) {
    try {
      return await this.sql.transaction(async (sql) => {
        await sql.query('SELECT pg_advisory_xact_lock($1)', [WRITE_LOCK]);
        const copy = new WorkingCopy(await fetchAll(sql, 'none'));
        const result = work(copy);
        for (const t of [...TABLES].reverse()) {
          const ids = [...copy.removed.get(t)!];
          if (ids.length) await sql.query(`DELETE FROM ${tableName(t)} WHERE id = ANY($1)`, [ids]);
        }
        for (const t of TABLES) await save(sql, t, [...copy.changed.get(t)!.values()]);
        return result;
      });
    } catch (error) {
      if ((error as { constraint?: string }).constraint === 'one_buyer_per_unit')
        throw new DomainError(409, 'That unit already has a buyer.');
      throw error;
    }
  }
}

/** All the tables in one round trip, because the database may be far away. */
async function fetchAll(sql: Pick<Sql, 'query'>, activities: Activities) {
  const params: unknown[] = [];
  let log = 'SELECT * FROM plotline.activities WHERE false';
  if (activities === 'contacts') {
    params.push([...CONTACT_KINDS]);
    const pick = (order: string) =>
      `(SELECT DISTINCT ON (lead_id) * FROM plotline.activities
        WHERE kind = ANY($1) ORDER BY lead_id, at ${order}, id)`;
    log = `${pick('ASC')} UNION ${pick('DESC')}`;
  } else if (activities === 'recent') {
    log = 'SELECT * FROM plotline.activities ORDER BY at DESC LIMIT 400';
  } else if (activities !== 'none') {
    params.push(activities.leadId);
    log = 'SELECT * FROM plotline.activities WHERE lead_id = $1';
  }
  const columns = TABLES.map((t) => {
    const source = t === 'activities' ? `(${log})` : tableName(t);
    return `(SELECT coalesce(json_agg(r), '[]') FROM ${source} r) AS "${t}"`;
  });
  const [row] = await sql.query(`SELECT ${columns.join(', ')}`, params);
  return Object.fromEntries(
    TABLES.map((t) => [t, (row[t] as Record<string, unknown>[]).map(decode)]),
  ) as unknown as Dataset;
}

/** Inserts or updates any number of rows with one statement. */
async function save(sql: Pick<Sql, 'query'>, table: TableName, rows: object[]) {
  if (!rows.length) return;
  const data = rows.map(encode);
  const updates = Object.keys(data[0])
    .filter((c) => c !== 'id')
    .map((c) => `${c} = excluded.${c}`);
  await sql.query(
    `INSERT INTO ${tableName(table)}
     SELECT * FROM json_populate_recordset(NULL::${tableName(table)}, $1)
     ON CONFLICT (id) DO UPDATE SET ${updates}`,
    [JSON.stringify(data)],
  );
}
