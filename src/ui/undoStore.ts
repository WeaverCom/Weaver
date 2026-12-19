/**
 * Undo history kept for the browser tab's session, so a reload doesn't lose it (sessionStorage: this tab only,
 * gone when the tab closes). Anything going wrong here (private mode, full storage) just means no saved history.
 * When Weaver is password protected the history holds copies of characters, so it stays in memory instead
 * (lost on reload, never written in the clear).
 */
import { dataKey } from "../storage/keyring";

const PREFIX = "weaver.undo.";
const KEY = (scope: string, id: string) => `${PREFIX}${scope}.${id}`;
const memory = new Map<string, unknown[]>();

export function loadUndo<T>(scope: string, id: string): T[] {
  if (dataKey()) return (memory.get(KEY(scope, id)) as T[] | undefined) ?? [];
  try {
    const raw = sessionStorage.getItem(KEY(scope, id));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? (list as T[]) : [];
  } catch {
    return [];
  }
}

export function saveUndo<T>(scope: string, id: string, list: T[]): void {
  if (dataKey()) {
    if (list.length) memory.set(KEY(scope, id), list);
    else memory.delete(KEY(scope, id));
    return;
  }
  try {
    if (list.length) sessionStorage.setItem(KEY(scope, id), JSON.stringify(list));
    else sessionStorage.removeItem(KEY(scope, id));
  } catch {
    // Storage full or unavailable: try again with the newest half, then give up quietly.
    try {
      sessionStorage.setItem(KEY(scope, id), JSON.stringify(list.slice(Math.floor(list.length / 2))));
    } catch {
      /* no saved history this time */
    }
  }
}

/** Drops all undo history (the tab's copy too): on locking, and when protection is turned on. */
export function forgetUndo(): void {
  memory.clear();
  try {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith(PREFIX)) sessionStorage.removeItem(k);
  } catch {
    /* nothing kept */
  }
}
