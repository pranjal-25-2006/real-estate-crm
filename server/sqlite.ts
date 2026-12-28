import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { TABLES, type Store } from '../shared/store.ts';
import type { Dataset, TableName, Tables } from '../shared/types.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS agents (id TEXT PRIMARY KEY, name TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, locality TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS properties (
  id TEXT PRIMARY KEY,
  projectId TEXT REFERENCES projects(id),
  code TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL,
  bhk INTEGER,
  area INTEGER NOT NULL,
  price INTEGER NOT NULL,
  locality TEXT NOT NULL,
  facing TEXT NOT NULL,
  floor INTEGER,
  line INTEGER,
  status TEXT NOT NULL CHECK (status IN ('Available', 'On hold', 'Booked', 'Sold')),
  listedAt TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  source TEXT NOT NULL,
  agentId TEXT NOT NULL REFERENCES agents(id),
  stage TEXT NOT NULL,
  furthest INTEGER NOT NULL,
  budgetMin INTEGER NOT NULL,
  budgetMax INTEGER NOT NULL,
  type TEXT NOT NULL,
  bhk INTEGER,
  localities TEXT NOT NULL,
  timeline TEXT NOT NULL,
  propertyId TEXT REFERENCES properties(id),
  dealValue INTEGER,
  lostReason TEXT,
  createdAt TEXT NOT NULL,
  stageAt TEXT NOT NULL,
  bookedAt TEXT,
  CHECK ((stage = 'Booked') = (propertyId IS NOT NULL)),
  CHECK ((stage = 'Lost') = (lostReason IS NOT NULL))
) STRICT;
-- The database itself refuses to sell one unit twice.
CREATE UNIQUE INDEX IF NOT EXISTS one_buyer_per_unit ON leads(propertyId) WHERE propertyId IS NOT NULL;
CREATE TABLE IF NOT EXISTS visits (
  id TEXT PRIMARY KEY,
  leadId TEXT NOT NULL REFERENCES leads(id),
  propertyId TEXT NOT NULL REFERENCES properties(id),
  agentId TEXT NOT NULL REFERENCES agents(id),
  at TEXT NOT NULL,
  status TEXT NOT NULL,
  interest INTEGER CHECK (interest BETWEEN 1 AND 5),
  feedback TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS followUps (
  id TEXT PRIMARY KEY,
  leadId TEXT NOT NULL REFERENCES leads(id),
  agentId TEXT NOT NULL REFERENCES agents(id),
  dueAt TEXT NOT NULL,
  channel TEXT NOT NULL,
  note TEXT NOT NULL,
  doneAt TEXT
) STRICT;
CREATE TABLE IF NOT EXISTS activities (
  id TEXT PRIMARY KEY,
  leadId TEXT NOT NULL REFERENCES leads(id),
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS visits_by_lead ON visits(leadId);
CREATE INDEX IF NOT EXISTS follow_ups_by_lead ON followUps(leadId);
CREATE INDEX IF NOT EXISTS activities_by_lead ON activities(leadId);
`;

type Row = Record<string, SQLInputValue>;

export class SqliteStore implements Store {
  readonly db: DatabaseSync;
  private columns = new Map<TableName, string[]>();

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.db.exec(SCHEMA);
    for (const t of TABLES)
      this.columns.set(
        t,
        this.db
          .prepare(`PRAGMA table_info(${t})`)
          .all()
          .map((c) => String(c.name)),
      );
  }

  get isEmpty() {
    return this.db.prepare('SELECT count(*) AS n FROM agents').get()!.n === 0;
  }

  load(dataset: Dataset) {
    this.transaction(() => {
      for (const t of [...TABLES].reverse()) this.db.exec(`DELETE FROM ${t}`);
      for (const t of TABLES) for (const row of dataset[t]) this.put(t, row);
    });
  }

  all<K extends TableName>(table: K) {
    return this.db
      .prepare(`SELECT * FROM ${table}`)
      .all()
      .map((r) => decode<K>(table, r as Row));
  }

  get<K extends TableName>(table: K, id: string) {
    const row = this.db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
    return row && decode<K>(table, row as Row);
  }

  put<K extends TableName>(table: K, row: Tables[K]) {
    const columns = this.columns.get(table)!;
    const updates = columns.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`);
    const values = columns.map((c) => {
      const value = (row as unknown as Record<string, unknown>)[c];
      return (Array.isArray(value) ? JSON.stringify(value) : value) as SQLInputValue;
    });
    this.db
      .prepare(
        `INSERT INTO ${table} (${columns}) VALUES (${columns.map(() => '?')})
         ON CONFLICT(id) DO UPDATE SET ${updates}`,
      )
      .run(...values);
  }

  remove(table: TableName, id: string) {
    this.db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
  }

  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}

function decode<K extends TableName>(table: K, row: Row): Tables[K] {
  const plain: Record<string, unknown> = { ...row };
  if (table === 'leads') plain.localities = JSON.parse(String(row.localities));
  return plain as unknown as Tables[K];
}
