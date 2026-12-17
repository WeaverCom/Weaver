/**
 * An undo and redo history for one record (a campaign, a pack, an entry being edited). Each step keeps only
 * the top-level fields a change touched, before and after, so undoing puts those back on the record as it
 * is now: anything else that changed meanwhile (a player's update arriving by sync) stays. Changes to the
 * same fields close together (typing a name) make a single step.
 */
import { useRef, useState } from "react";

type Rec = Record<string, unknown>;
export interface Step {
  keys: string[];
  before: Rec;
  after: Rec;
  at: number;
}
export interface History {
  undo: Step[];
  redo: Step[];
}

export const EMPTY: History = { undo: [], redo: [] };
export const MERGE_MS = 800;
export const LIMIT = 50;

const pick = (r: Rec, keys: string[]) => Object.fromEntries(keys.map((k) => [k, r[k]]));

/** Top-level fields that differ, leaving out `ignore` (timestamps a save sets anyway). */
export function changedKeys(a: Rec, b: Rec, ignore: readonly string[] = []): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !ignore.includes(k) && a[k] !== b[k]);
}

/** The history after a change from `before` to `after` (nothing, when nothing that counts changed). */
export function recordChange(h: History, before: Rec, after: Rec, now: number, ignore: readonly string[] = []): History {
  const keys = changedKeys(before, after, ignore);
  if (!keys.length) return h;
  const last = h.undo.at(-1);
  if (last && now - last.at < MERGE_MS && last.keys.length === keys.length && keys.every((k) => last.keys.includes(k)))
    return { undo: [...h.undo.slice(0, -1), { ...last, after: pick(after, keys), at: now }], redo: [] };
  return { undo: [...h.undo, { keys, before: pick(before, keys), after: pick(after, keys), at: now }].slice(-LIMIT), redo: [] };
}

/** Takes back the newest step: the record to save, and the history after. */
export function undoStep<T extends Rec>(h: History, current: T): { history: History; next?: T } {
  const step = h.undo.at(-1);
  if (!step) return { history: h };
  return { history: { undo: h.undo.slice(0, -1), redo: [...h.redo, step] }, next: { ...current, ...step.before } };
}

/** Does again the step undone last. */
export function redoStep<T extends Rec>(h: History, current: T): { history: History; next?: T } {
  const step = h.redo.at(-1);
  if (!step) return { history: h };
  return { history: { undo: [...h.undo, { ...step, at: 0 }], redo: h.redo.slice(0, -1) }, next: { ...current, ...step.after } };
}

/**
 * Undo history for the record with this `id` (it starts again when the id changes). Pass every change through
 * `record(next)` before saving it; `undo` and `redo` save through `apply`, without being recorded.
 */
export function useUndoHistory<T extends object>(id: string, current: T, apply: (next: T) => void, ignore: readonly string[] = ["updatedAt"]) {
  const box = useRef({ id, h: EMPTY });
  if (box.current.id !== id) box.current = { id, h: EMPTY };
  const [, bump] = useState(0);
  const set = (h: History) => {
    box.current.h = h;
    bump((n) => n + 1);
  };
  const latest = useRef(current);
  latest.current = current;
  return {
    record: (next: T) => set(recordChange(box.current.h, latest.current as Rec, next as Rec, Date.now(), ignore)),
    undo: () => {
      const r = undoStep(box.current.h, latest.current as Rec);
      set(r.history);
      if (r.next) apply(r.next as T);
    },
    redo: () => {
      const r = redoStep(box.current.h, latest.current as Rec);
      set(r.history);
      if (r.next) apply(r.next as T);
    },
    canUndo: box.current.h.undo.length > 0,
    canRedo: box.current.h.redo.length > 0,
  };
}
