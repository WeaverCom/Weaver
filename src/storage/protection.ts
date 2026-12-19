/**
 * Turning password protection on and off, unlocking, and changing the password (see core/vault.ts for the
 * scheme, storage/keyring.ts for the key in memory). Off by default; when on, Weaver opens locked and
 * nothing personal can be read until the password is typed (or the person's recovery code, after which a new
 * password must be chosen). Without either, nobody can open the data.
 */
import { useSyncExternalStore } from "react";
import { MIN_PASSWORD, type Vault, isSealed, makeVault, vaultOutdated, newDataKey, openKey, openVault, openVaultWithCode, sealKey, withRecovery, newRecoveryCode } from "../core/vault";
import { resealIdentity } from "../platform/identityStore";
import { passwordStrength, WeakPassword } from "../core/passwordStrength";
import { db } from "./db";
import { dataKey, setDataKey } from "./keyring";
import { forgetUndo } from "../ui/undoStore";
import { createStore, del, get, set } from "idb-keyval";

/** "recovered": opened with the recovery code; the app is open, but a new password must be chosen first. */
export type Protection = "loading" | "off" | "locked" | "open" | "recovered";

let status: Protection = "loading";
const listeners = new Set<() => void>();
function setStatus(s: Protection) {
  status = s;
  for (const l of listeners) l();
}
export const protectionStatus = () => status;
export const useProtection = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
  );

/**
 * While records move from one key to another: the old key, sealed with the new one. If the app stops halfway,
 * the next unlock finds it and finishes the move, so nothing is left sealed with a key that's gone.
 */
const moving = typeof indexedDB === "undefined" ? undefined : createStore("weaver-protection", "kv");
const MOVE_AAD = "key-before";

/** Looks at whether Weaver is protected. Call once before reading anything. */
export async function loadProtection(): Promise<Protection> {
  setStatus((await db.getVault()) ? "locked" : "off");
  return status;
}

/** Refuses a password that's easy to guess (the screens check first and say why; this is the backstop). */
async function strongOrThrow(password: string) {
  if (password.length < MIN_PASSWORD || !(await passwordStrength(password)).ok) throw new WeakPassword();
}

/** A vault for `key` opened by `password`, keeping the recovery code the old one had. */
const rewrap = async (old: Vault, key: CryptoKey, password: string): Promise<Vault> => ({ ...(await makeVault(key, password)), ...(old.recovery ? { recovery: old.recovery } : {}) });

/** Opens Weaver with the password. Throws WrongPassword when it doesn't fit. */
export async function unlock(password: string): Promise<void> {
  const vault = await db.getVault();
  if (!vault) return setStatus("off");
  const key = await openVault(vault, password);
  // Made with older, cheaper settings: wrap the same key again with the current ones (spreads through sync).
  if (vaultOutdated(vault)) await db.saveVault(await rewrap(vault, key, password));
  await opened(key);
  setStatus("open");
}

/** Opens Weaver with the recovery code; a new password must be chosen next (`setPasswordAfterRecovery`). */
export async function unlockWithCode(code: string): Promise<void> {
  const vault = await db.getVault();
  if (!vault) return setStatus("off");
  await opened(await openVaultWithCode(vault, code));
  setStatus("recovered");
}

/** With the key in hand: finishes a move between keys that stopped halfway, if any. */
async function opened(key: CryptoKey) {
  const before = moving && (await get<unknown>("before", moving));
  if (before && isSealed(before)) {
    const old = await openKey(before, key, MOVE_AAD);
    setDataKey(key, old);
    await finishMove(old, key);
  } else setDataKey(key);
}

/** After opening with the recovery code: the new password. The recovery code keeps working. */
export async function setPasswordAfterRecovery(next: string): Promise<void> {
  await strongOrThrow(next);
  const vault = await db.getVault();
  const key = dataKey();
  if (!vault || !key) return;
  await db.saveVault(await rewrap(vault, key, next));
  setStatus("open");
}

/** A new recovery code (the old one stops working). Asks for the password. Returns the code, to show once. */
export async function replaceRecoveryCode(password: string): Promise<string> {
  const vault = await db.getVault();
  if (!vault) throw new Error("Not protected");
  const key = await openVault(vault, password);
  const code = newRecoveryCode();
  await db.saveVault(await withRecovery(vault, key, code));
  return code;
}

/** Moves every personal record to `key` (from the current one, or from none), keeping `vault` as the way in. */
async function moveTo(key: CryptoKey, vault: Vault): Promise<void> {
  const old = dataKey();
  if (old && moving) await set("before", await sealKey(old, key, MOVE_AAD), moving);
  // The new vault first: from here on the password opens the new key, and (through "before") the old one.
  await db.saveVault(vault);
  setDataKey(key, old);
  await finishMove(old, key);
}

async function finishMove(from: CryptoKey | undefined, to: CryptoKey) {
  await db.reseal(from, to);
  await resealIdentity(from, to);
  if (moving) await del("before", moving);
  setDataKey(to);
}

/** Turns protection on with a new password and the recovery code shown to the person: every personal record is sealed. */
export async function enableProtection(password: string, code: string): Promise<void> {
  await strongOrThrow(password);
  const key = await newDataKey();
  await moveTo(key, await withRecovery(await makeVault(key, password), key, code));
  // Undo history kept in the tab holds copies of characters: from now on it stays in memory only.
  forgetUndo();
  setStatus("open");
}

/** Turns protection off (asks for the password again): records are stored as they are. */
export async function disableProtection(password: string): Promise<void> {
  const vault = await db.getVault();
  if (!vault) return setStatus("off");
  const key = await openVault(vault, password);
  await db.reseal(key, undefined);
  await resealIdentity(key, undefined);
  await db.saveVault(undefined);
  setDataKey(undefined);
  setStatus("off");
}

/** New password, same data key: only the vault changes. */
export async function changePassword(current: string, next: string): Promise<void> {
  await strongOrThrow(next);
  const vault = await db.getVault();
  if (!vault) return;
  const key = await openVault(vault, current);
  await db.saveVault(await rewrap(vault, key, next));
}

/**
 * Uses a vault from elsewhere (the sync folder) opened with its password: this device moves its records to
 * that vault's key (turning protection on if it was off), so all devices read the same sealed files.
 */
export async function adoptVault(vault: Vault, password: string): Promise<void> {
  const key = await openVault(vault, password);
  const mine = await db.getVault();
  if (mine && mine.keyId === vault.keyId) {
    await db.saveVault(vault);
    setDataKey(key);
  } else {
    await moveTo(key, vault);
    forgetUndo();
  }
  setStatus("open");
}

/** The same data key, but the password changed on another device: that vault is the one to use from now on. */
export async function takeNewerVault(vault: Vault): Promise<void> {
  const mine = await db.getVault();
  if (mine && mine.keyId === vault.keyId && vault.changedAt > mine.changedAt) await db.saveVault(vault);
}

/** Forgets the key and starts over at the lock screen. */
export function lockNow() {
  setDataKey(undefined);
  forgetUndo();
  location.reload();
}
