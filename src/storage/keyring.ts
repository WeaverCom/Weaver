/**
 * The data key while Weaver is unlocked (core/vault.ts), in memory only: never written anywhere, gone when
 * the app closes or locks. Storage seals personal records with it when protection is on, and opens them.
 */
import { isSealed, openJson, sealJson } from "../core/vault";

let key: CryptoKey | undefined;
/** While moving to another vault's key: the key records may still be sealed with, until all are moved. */
let previous: CryptoKey | undefined;

export const dataKey = () => key;
export function setDataKey(k: CryptoKey | undefined, before?: CryptoKey) {
  key = k;
  previous = before;
}

export class LockedError extends Error {
  constructor() {
    super("Weaver is locked: unlock it with your password first.");
  }
}

/** Where a record is kept, bound into its seal so it can't be moved elsewhere. */
const where = (store: string, id: string) => `${store}/${id}`;

/**
 * The value to store: sealed when protection is on, as it is otherwise. `k` picks another key; `null` means
 * none (stored as it is). (`undefined` would fall back to the current key, so "no key" is `null`.)
 */
export async function protect(store: string, id: string, value: unknown, k: CryptoKey | null | undefined = key): Promise<unknown> {
  return k ? sealJson(k, value, where(store, id)) : value;
}

/** The stored value, opened when it's sealed. */
export async function reveal<T>(store: string, id: string, raw: unknown, k: CryptoKey | null | undefined = key): Promise<T> {
  if (!isSealed(raw)) return raw as T;
  // The asked key first; then, mid-move, whichever of the current and previous keys it wasn't.
  const keys = [...new Set([k, key, previous])].filter((x): x is CryptoKey => !!x);
  if (!keys.length) throw new LockedError();
  let error: unknown;
  for (const candidate of keys) {
    try {
      return await openJson<T>(candidate, raw, where(store, id));
    } catch (e) {
      error = e;
    }
  }
  throw error;
}
