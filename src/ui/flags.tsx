/**
 * Flags: the player marks something that looks wrong (a rules entry, or a whole character) with a short
 * note. Flags stay on this device until exported as one Markdown file to send to whoever maintains the
 * content. `openFlag(target)` asks for the note; `openFlags()` shows the list. FlagHost renders both.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { Flag as FlagIcon, Trash2, Download } from "lucide-react";
import { toast } from "sonner";
import { db, type Flag } from "../storage/db";
import { saveTextFile } from "../platform/files";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button, cx, inputClass } from "./kit";
import { ask } from "./confirm";
import { t, tn } from "@/i18n";

export type FlagTarget = Flag["target"] & { snapshot?: unknown };

// A tiny store so the count can show anywhere without prop drilling.
let flags: Flag[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
async function reload() {
  try {
    flags = await db.listFlags();
  } catch (e) {
    console.error("Couldn't load flags", e);
  }
  emit();
}
export function useFlags(): Flag[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => flags,
  );
}

let showNote: ((t: FlagTarget) => void) | null = null;
let showList: (() => void) | null = null;
/** Ask for a note about `target` and save it as a flag. */
export const openFlag = (target: FlagTarget) => showNote?.(target);
/** Show every flag, with export. */
export const openFlags = () => showList?.();

/** Every flag as one readable Markdown file. Character flags carry the character so it can be imported. */
export function flagsToMarkdown(list: Flag[]): string {
  const out = [`# Weaver flags (${list.length})`, ""];
  for (const f of list) {
    out.push(`## ${f.target.name}`, "", `- ${f.target.kind === "character" ? "Character" : "Entry"}: ${f.target.detail}`, `- Ref: \`${f.target.ref}\``);
    if (f.target.ruleset) out.push(`- Rules: ${f.target.ruleset}`);
    out.push(`- Flagged: ${f.createdAt.slice(0, 16).replace("T", " ")}`, "", ...f.note.split("\n").map((l) => `> ${l}`), "");
    if (f.snapshot) out.push("<details><summary>Character file</summary>", "", "```json", JSON.stringify(f.snapshot, null, 2), "```", "", "</details>", "");
  }
  return out.join("\n");
}

/** A small "Report a mistake" button for any entry or character. */
export function FlagButton({ target, className }: { target: FlagTarget; className?: string }) {
  const all = useFlags();
  const n = all.filter((f) => f.target.ref === target.ref).length;
  return (
    <button
      type="button"
      onClick={() => openFlag(target)}
      title={t("Report a mistake in this")}
      className={cx(
        "inline-flex items-center gap-1 rounded-md border border-line px-2 py-0.5 text-xs text-ink-soft hover:border-gold hover:text-ink",
        n > 0 && "border-gold/70 bg-gold-wash text-ink",
        className,
      )}
    >
      <FlagIcon className="size-3.5" aria-hidden /> {n > 0 ? tn(n, "Reported ({n})", "Reported ({n})") : t("Report a mistake")}
    </button>
  );
}

/** Rendered once at the app root. */
export function FlagHost() {
  const [target, setTarget] = useState<FlagTarget | null>(null);
  const [note, setNote] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const list = useFlags();

  useEffect(() => {
    void reload();
    showNote = (x) => {
      setNote("");
      setTarget(x);
    };
    showList = () => setListOpen(true);
    return () => {
      showNote = null;
      showList = null;
    };
  }, []);

  async function save() {
    if (!target || !note.trim()) return;
    const { snapshot, ...rest } = target;
    await db.saveFlag({ id: crypto.randomUUID(), createdAt: new Date().toISOString(), target: rest, note: note.trim(), snapshot });
    setTarget(null);
    await reload();
    toast.success(t("Report saved."), { action: { label: t("See all"), onClick: () => setListOpen(true) } });
  }

  async function exportAll() {
    if (!list.length) return;
    try {
      if (await saveTextFile(`weaver-flags-${new Date().toISOString().slice(0, 10)}.md`, flagsToMarkdown(list), { name: "Markdown", ext: "md", mime: "text/markdown" })) {
        toast.success(tn(list.length, "Exported {n} report.", "Exported {n} reports."));
      }
    } catch (e) {
      toast.error(t("Export failed: {error}", { error: e instanceof Error ? e.message : String(e) }));
    }
  }

  async function clearAll() {
    if (!(await ask({ title: t("Remove every report?"), body: t("Export them first if you haven't sent them yet."), action: t("Remove all"), danger: true }))) return;
    await db.clearFlags();
    await reload();
  }

  return (
    <>
      <Dialog open={!!target} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif text-xl">{t("Report a mistake: {name}", { name: target?.name ?? "" })}</DialogTitle>
            <DialogDescription>{t("What looks wrong or missing? Your note stays on this device until you export your reports.")}</DialogDescription>
          </DialogHeader>
          <textarea
            autoFocus
            rows={5}
            aria-label={t("Note")}
            className={cx(inputClass, "font-serif")}
            placeholder={t("For example: at level 3 this subclass should also get…")}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void save();
            }}
          />
          <DialogFooter>
            <Button onClick={() => setTarget(null)}>{t("Cancel")}</Button>
            <Button variant="primary" disabled={!note.trim()} onClick={save}>
              <FlagIcon /> {t("Save report")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet open={listOpen} onOpenChange={setListOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-lg">
          <SheetTitle className="font-serif text-2xl">{t("Reported mistakes")}</SheetTitle>
          <SheetDescription>{t("Problems you marked. Export them to one file and send it to whoever maintains the content.")}</SheetDescription>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={!list.length} onClick={exportAll}>
              <Download /> {t("Export reports")}
            </Button>
            <Button disabled={!list.length} onClick={clearAll}>
              <Trash2 /> {t("Remove all")}
            </Button>
          </div>
          {list.length === 0 ? (
            <p className="text-ink-soft">{t("No reports yet. Use Report a mistake on any entry, or in a character's menu.")}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {list.map((f) => (
                <li key={f.id} className="rounded-md border border-line p-3">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{f.target.name}</p>
                      <p className="truncate text-xs text-ink-soft">{f.target.detail}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={t("Remove report")}
                      title={t("Remove report")}
                      onClick={async () => {
                        await db.deleteFlag(f.id);
                        await reload();
                      }}
                      className="grid size-7 place-items-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                  <p className="mt-1.5 text-sm whitespace-pre-line">{f.note}</p>
                </li>
              ))}
            </ul>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
