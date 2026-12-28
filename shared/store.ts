import type { Dataset, TableName, Tables } from './types.ts';

/** The only thing the business rules know about storage. */
export interface Store {
  all<K extends TableName>(table: K): Tables[K][];
  get<K extends TableName>(table: K, id: string): Tables[K] | undefined;
  put<K extends TableName>(table: K, row: Tables[K]): void;
  remove(table: TableName, id: string): void;
  /** Runs `fn` atomically: if it throws, nothing it wrote is kept. */
  transaction<T>(fn: () => T): T;
}

export const TABLES: TableName[] = [
  'agents',
  'projects',
  'properties',
  'leads',
  'visits',
  'followUps',
  'payments',
  'activities',
];

export class MemoryStore implements Store {
  private data: Map<TableName, Map<string, unknown>>;
  private depth = 0;

  constructor(
    dataset: Dataset,
    private onCommit: (dataset: Dataset) => void = () => {},
  ) {
    this.data = new Map(
      TABLES.map((t) => [t, new Map<string, unknown>(dataset[t].map((r) => [r.id, r]))]),
    );
  }

  all<K extends TableName>(table: K) {
    return [...this.data.get(table)!.values()] as Tables[K][];
  }
  get<K extends TableName>(table: K, id: string) {
    return this.data.get(table)!.get(id) as Tables[K] | undefined;
  }
  put<K extends TableName>(table: K, row: Tables[K]) {
    this.data.get(table)!.set(row.id, { ...row });
  }
  remove(table: TableName, id: string) {
    this.data.get(table)!.delete(id);
  }
  transaction<T>(fn: () => T): T {
    const before = new Map([...this.data].map(([t, rows]) => [t, new Map(rows)]));
    this.depth++;
    try {
      const result = fn();
      if (this.depth === 1) this.onCommit(this.dump());
      return result;
    } catch (error) {
      this.data = before;
      throw error;
    } finally {
      this.depth--;
    }
  }
  dump(): Dataset {
    return Object.fromEntries(TABLES.map((t) => [t, this.all(t)])) as unknown as Dataset;
  }
}
