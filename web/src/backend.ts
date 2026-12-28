import type { Me, Member } from '../../shared/types.ts';

export interface Visitor {
  email: string;
  name: string;
  role: Me['role'];
}

export interface Backend {
  /** True when everything runs in this browser and there is nothing to sign in to. */
  demo: boolean;
  request(method: string, path: string, body?: unknown): Promise<Response>;
  me(): Promise<Me | Member | null>;
  login(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
  /** Public demo only: who a visitor may walk in as, or null where people sign in with a password. */
  visitors(): Promise<Visitor[] | null>;
  visit(email: string): Promise<void>;
  /** Demo only: the people you can look through the eyes of. */
  people: Me[];
  become(me: Me): void;
  reset(): void;
  /** Offers a file to the person, or is null where the page may not. */
  saver(): Promise<((filename: string, text: string) => Promise<void>) | null>;
}

export async function readJson<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(data?.error ?? 'The server did not answer properly. Try again.');
  return data as T;
}
