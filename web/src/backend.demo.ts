import { createApi } from '../../shared/api.ts';
import { MemoryDatabase } from '../../shared/database.ts';
import { createSeed } from '../../shared/seed.ts';
import { MemoryStore } from '../../shared/store.ts';
import type { Dataset, Me } from '../../shared/types.ts';
import type { Backend } from './backend.ts';

const KEY = 'plotline-demo-v1';

function load(): Dataset {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return JSON.parse(saved);
  } catch {
    // Storage can be blocked. The demo then simply starts fresh each time.
  }
  return createSeed(Date.now());
}

const seed = load();
const people: Me[] = [
  { name: 'Nisha Rane', role: 'manager', agentId: null },
  ...seed.agents.map((a): Me => ({ name: a.name, role: 'agent', agentId: a.id })),
];
let me = people[0];

const store = new MemoryStore(seed, (data) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // As above.
  }
});
const api = createApi(new MemoryDatabase(store), () => me);

export const backend: Backend = {
  demo: true,
  request: async (method, path, body) =>
    api.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  me: async () => me,
  login: async () => {},
  logout: async () => {},
  people,
  become: (next) => (me = next),
  reset() {
    try {
      localStorage.removeItem(KEY);
    } catch {
      // As above.
    }
    location.reload();
  },
};
