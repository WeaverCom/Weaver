/**
 * Ctrl+Z (Cmd+Z on a Mac) undoes, Ctrl+Shift+Z or Ctrl+Y redoes, on whatever screen is open. Screens with an
 * undo history register it here; when several are open at once (a map inside a campaign), the one opened
 * last, the innermost, answers. In a text box the browser's own undo of the typing wins, and so does a
 * dialog, so the keys never change something hidden behind it.
 */
import { useEffect, useRef } from "react";

export interface UndoKeys {
  undo: () => void;
  canUndo: boolean;
  redo?: () => void;
  canRedo?: boolean;
}

const stack: { current: UndoKeys }[] = [];

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable || !!el.closest("[role=dialog],[role=alertdialog]"));

/** What a key press asks for: "undo", "redo" or nothing. */
export function undoKeyOf(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">): "undo" | "redo" | undefined {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return undefined;
  const k = e.key.toLowerCase();
  if (k === "z") return e.shiftKey ? "redo" : "undo";
  if (k === "y" && !e.shiftKey) return "redo";
  return undefined;
}

function onKey(e: KeyboardEvent) {
  const top = stack.at(-1)?.current;
  const what = undoKeyOf(e);
  if (!top || !what || e.defaultPrevented || typing(e.target)) return;
  // The keys belong to this screen even when there's nothing to take back, so the browser does nothing odd.
  e.preventDefault();
  if (what === "undo" && top.canUndo) top.undo();
  if (what === "redo" && top.redo && top.canRedo) top.redo();
}

/** Lets Ctrl+Z (and Ctrl+Shift+Z / Ctrl+Y, when there's a redo) reach this screen's history while it's shown. */
export function useUndoKeys(keys: UndoKeys | undefined) {
  const ref = useRef<UndoKeys | undefined>(keys);
  ref.current = keys;
  const on = !!keys;
  useEffect(() => {
    if (!on) return;
    const entry = {
      get current() {
        return ref.current ?? { undo: () => {}, canUndo: false };
      },
    };
    if (!stack.length) window.addEventListener("keydown", onKey);
    stack.push(entry);
    return () => {
      stack.splice(stack.indexOf(entry), 1);
      if (!stack.length) window.removeEventListener("keydown", onKey);
    };
  }, [on]);
}
