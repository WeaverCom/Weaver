/**
 * What just arrived in a character's inventory (gifts from the GM), so Equipment can light those rows up
 * and its tab can say how many are new. Kept for this browser tab only; seeing Equipment clears it.
 */
import { useSyncExternalStore } from "react";

const arrived = new Map<string, ReadonlySet<string>>();
const listeners = new Set<() => void>();
const NONE: ReadonlySet<string> = new Set();

const emit = () => {
  for (const l of listeners) l();
};

export function markArrived(characterId: string, itemIds: string[]) {
  if (!itemIds.length) return;
  arrived.set(characterId, new Set([...(arrived.get(characterId) ?? []), ...itemIds]));
  emit();
}

export function clearArrived(characterId: string) {
  if (!arrived.has(characterId)) return;
  arrived.delete(characterId);
  emit();
}

/** The ids of inventory entries that just arrived for this character. */
export function useArrived(characterId: string): ReadonlySet<string> {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => arrived.get(characterId) ?? NONE,
  );
}
