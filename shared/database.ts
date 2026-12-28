import { MemoryStore, type Store } from './store.ts';

/**
 * How much of the activity log a piece of work needs. It is by far the biggest table.
 * - none: rules that only add to it
 * - contacts: the first and last contact with each lead, for scores and analytics
 * - recent: the latest few hundred, for the dashboard feed
 * - { leadId }: one lead's history
 */
export type Activities = 'none' | 'contacts' | 'recent' | { leadId: string };

/**
 * One request is one unit of work: load the records, run the plain synchronous rules on
 * them, and save whatever changed as a single transaction. If a rule throws, nothing is saved.
 */
export interface Database {
  read<T>(activities: Activities, work: (store: Store) => T): Promise<T>;
  write<T>(work: (store: Store) => T): Promise<T>;
}

/** Everything in memory, for the browser demo. */
export class MemoryDatabase implements Database {
  constructor(private store: MemoryStore) {}
  read = async <T>(_: Activities, work: (store: Store) => T) => work(this.store);
  write = async <T>(work: (store: Store) => T) => this.store.transaction(() => work(this.store));
}
