import type { Me } from '../../shared/types.ts';

export interface Backend {
  /** True when everything runs in this browser and there is nothing to sign in to. */
  demo: boolean;
  request(method: string, path: string, body?: unknown): Promise<Response>;
  me(): Promise<Me | null>;
  login(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
  /** Demo only: the people you can look through the eyes of. */
  people: Me[];
  become(me: Me): void;
  reset(): void;
}

export async function readJson<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(data?.error ?? 'The server did not answer properly. Try again.');
  return data as T;
}
