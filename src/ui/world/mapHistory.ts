/**
 * Undo and redo for the GM's map edits. Each step keeps what a map entry's pins and map data were before
 * a change, so undoing puts them back as a whole. Changes that follow each other quickly (typing a name,
 * nudging a slider) make a single step.
 */
import type { LoreEntry } from "../../core/lore";

export type MapSnapshot = Pick<LoreEntry, "pins" | "map">;
export interface MapStep {
  entryId: string;
  before: MapSnapshot;
  at: number;
}
export interface MapHistory {
  undo: MapStep[];
  redo: MapStep[];
}

export const EMPTY_HISTORY: MapHistory = { undo: [], redo: [] };
/** Changes closer together than this are one step. */
export const MERGE_MS = 800;
/** Steps kept. */
export const LIMIT = 100;

/** Notes a change about to be made to `entryId`, whose pins and map are `before`. A new change clears redo. */
export function record(h: MapHistory, entryId: string, before: MapSnapshot, now: number): MapHistory {
  const last = h.undo.at(-1);
  if (last && last.entryId === entryId && now - last.at < MERGE_MS) return { undo: [...h.undo.slice(0, -1), { ...last, at: now }], redo: [] };
  return { undo: [...h.undo, { entryId, before, at: now }].slice(-LIMIT), redo: [] };
}

type Now = (entryId: string) => MapSnapshot | undefined;
/** What to write back, and the history after it. Steps for an entry that no longer exists are dropped. */
export type Travel = { history: MapHistory; apply?: { entryId: string; snapshot: MapSnapshot } };

function travel(from: MapStep[], to: MapStep[], now: Now): { from: MapStep[]; to: MapStep[]; apply?: Travel["apply"] } {
  const rest = [...from];
  while (rest.length) {
    const step = rest.pop()!;
    const current = now(step.entryId);
    if (!current) continue;
    return { from: rest, to: [...to, { entryId: step.entryId, before: current, at: 0 }], apply: { entryId: step.entryId, snapshot: step.before } };
  }
  return { from: rest, to };
}

export function undo(h: MapHistory, now: Now): Travel {
  const r = travel(h.undo, h.redo, now);
  return { history: { undo: r.from, redo: r.to }, apply: r.apply };
}

export function redo(h: MapHistory, now: Now): Travel {
  const r = travel(h.redo, h.undo, now);
  return { history: { undo: r.to, redo: r.from }, apply: r.apply };
}
