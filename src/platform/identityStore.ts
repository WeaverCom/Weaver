/** This device's copy of the person's identity (core/identity.ts), in IndexedDB; in memory without it (tests). */
import { createStore, get, set } from "idb-keyval";
import { Identity, mergeIdentity, newIdentity } from "../core/identity";

const idb = typeof indexedDB === "undefined" ? undefined : createStore("weaver-identity", "kv");
let memory: Identity | undefined;
let pending: Promise<Identity> | undefined;

async function read(): Promise<Identity | undefined> {
  const raw = idb ? await get<unknown>("me", idb) : memory;
  const r = Identity.safeParse(raw);
  return r.success ? r.data : undefined;
}

async function write(i: Identity) {
  if (idb) await set("me", i, idb);
  else memory = i;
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
