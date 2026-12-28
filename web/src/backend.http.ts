import type { Member } from '../../shared/types.ts';
import { readJson, type Backend } from './backend.ts';

const request = (method: string, path: string, body?: unknown) =>
  fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw new Error('Could not reach the server. Check your connection and try again.');
  });

export const backend: Backend = {
  demo: false,
  request,
  async me() {
    const response = await request('GET', '/me');
    return response.status === 401 ? null : readJson<Member>(response);
  },
  async login(email, password) {
    await readJson(await request('POST', '/login', { email, password }));
  },
  async logout() {
    await readJson(await request('POST', '/logout'));
  },
  people: [],
  become() {},
  reset() {},
  saver: async () => async (filename, text) => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: filename }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};
