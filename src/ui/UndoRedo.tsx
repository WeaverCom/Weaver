/**
 * Undo and redo as two small buttons that sit in a page's own header, out of the way of what's on the page,
 * with Ctrl+Z / Ctrl+Shift+Z doing the same.
 */
import { Redo2, Undo2 } from "lucide-react";
import { Button } from "./kit";
import { useUndoKeys } from "./undoKeys";
import { t } from "@/i18n";

export function UndoRedo({ undo, redo, canUndo, canRedo, hint }: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean; hint: string }) {
  useUndoKeys({ undo, canUndo, redo, canRedo });
  return (
    <div className="flex items-center gap-0.5">
      <Button size="sm" variant="quiet" onClick={undo} disabled={!canUndo} title={canUndo ? `${hint} (Ctrl+Z)` : t("Nothing to undo yet")}>
        <Undo2 /> <span className="max-sm:sr-only">{t("Undo")}</span>
      </Button>
      <Button size="sm" variant="quiet" className="px-2" onClick={redo} disabled={!canRedo} aria-label={t("Redo")} title={t("Redo (Ctrl+Shift+Z)")}>
        <Redo2 />
      </Button>
    </div>
  );
}
