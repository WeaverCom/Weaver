/**
 * Undo history kept for the browser tab's session, so a reload doesn't lose it (sessionStorage: this tab only,
 * gone when the tab closes). Anything going wrong here (private mode, full storage) just means no saved history.
 */
const KEY = (scope: string, id: string) => `weaver.undo.${scope}.${id}`;

export function loadUndo<T>(scope: string, id: string): T[] {
  try {
    const raw = sessionStorage.getItem(KEY(scope, id));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? (list as T[]) : [];
  } catch {
    return [];
  }
}

export function saveUndo<T>(scope: string, id: string, list: T[]): void {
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
