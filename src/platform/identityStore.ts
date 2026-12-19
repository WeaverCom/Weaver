/**
 * This device's copy of the person's identity (core/identity.ts), in IndexedDB; in memory without it (tests).
 * It holds the signing key, so it's sealed like the other personal records when Weaver is protected.
 */
import { createStore, get, set } from "idb-keyval";
import { Identity, mergeIdentity, newIdentity } from "../core/identity";
import { protect, reveal } from "../storage/keyring";

const idb = typeof indexedDB === "undefined" ? undefined : createStore("weaver-identity", "kv");
let memory: Identity | undefined;
let pending: Promise<Identity> | undefined;

async function read(): Promise<Identity | undefined> {
  const stored = idb ? await get<unknown>("me", idb) : memory;
  const raw = stored === undefined ? undefined : await reveal("identity", "me", stored);
  const r = Identity.safeParse(raw);
  return r.success ? r.data : undefined;
}

async function write(i: Identity) {
  if (idb) await set("me", await protect("identity", "me", i), idb);
  else memory = i;
}

/** Re-stores the identity opened with `from` and sealed with `to` (see db.reseal). */
export async function resealIdentity(from: CryptoKey | undefined, to: CryptoKey | undefined): Promise<void> {
  if (!idb) return;
  const stored = await get<unknown>("me", idb);
  if (stored !== undefined) await set("me", await protect("identity", "me", await reveal("identity", "me", stored, from ?? null), to ?? null), idb);
}

/** The identity, made on first use. */
export function getIdentity(): Promise<Identity> {
  pending ??= (async () => {
    const found = await read();
    if (found) return found;
    const made = await newIdentity();
    await write(made);
    return made;
  })().finally(() => (pending = undefined));
  return pending;
}

export async function saveIdentity(i: Identity): Promise<void> {
  await write(i);
}

/** Take in a copy from the sync folder: returns the merged identity, saved here. */
export async function mergeInIdentity(other: Identity): Promise<Identity> {
  const merged = mergeIdentity(await getIdentity(), other);
  await write(merged);
  return merged;
}

/** Replace this device's identity with one pasted from another device. */
export async function replaceIdentity(i: Identity): Promise<void> {
  await write(i);
}
