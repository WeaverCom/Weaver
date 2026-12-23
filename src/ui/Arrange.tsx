import { useState } from "react";
import { ArrowDown, ArrowUp, Check, Eye, EyeOff, LayoutPanelLeft, Minimize2, Pencil, Pipette, RotateCcw, SlidersHorizontal } from "lucide-react";
import type { Character } from "../core/character";
import { ACCENTS, arranged, inkOn, isArranged, isCustomAccent, movePart, prefsOf, renamePart, resetScreen, setAccent, setAllCompact, toggleCompact, toggleHidden, type Part } from "../core/layout";
import { Button, cx, inputClass } from "./kit";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { t } from "@/i18n";

/** Order, shown/hidden and compact for the parts of a screen, as the player left them. */
export function useParts<T extends Part>(c: Character, screen: string, parts: T[]) {
  const all = arranged(parts, prefsOf(c, screen));
  return { all, visible: all.filter((p) => p.shown), isCompact: (id: string) => all.find((p) => p.id === id)?.compact ?? false };
}

/**
 * "Arrange": a small dialog to reorder, hide and compact the parts of one screen. Works the same for every
 * pack and system. Parts are plain labelled rows with up/down buttons, so it works with keyboard and
 * screen readers.
 */
export function Arrange({
  character: c,
  screen,
  parts,
  onChange,
  title,
  compactable = true,
  className,
}: {
  character: Character;
  screen: string;
  parts: Part[];
  onChange: (c: Character) => void;
  title?: string;
  compactable?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const changed = isArranged(c, screen);
  return (
    <>
      <Button variant="quiet" size="sm" className={cx("no-print", className)} onClick={() => setOpen(true)} title={t("Choose what shows here and in what order")}>
        <LayoutPanelLeft aria-hidden /> {t("Arrange")}
        {changed && <span role="img" className="ml-1 size-1.5 rounded-full bg-gold" aria-label={t("Changed from the default")} />}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl">{title ?? t("Arrange this screen")}</DialogTitle>
            <DialogDescription>{t("Move things, rename them, hide what you don't use, and make some compact. It applies to this character only, whatever the rules you play with.")}</DialogDescription>
          </DialogHeader>
          <PartRows c={c} screen={screen} parts={parts} onChange={onChange} compactable={compactable} />
          <DialogFooter>
            <Button variant="quiet" disabled={!changed} onClick={() => onChange(resetScreen(c, screen))}>
              <RotateCcw /> {t("Back to the default")}
            </Button>
            <Button variant="primary" onClick={() => setOpen(false)}>
              {t("Done")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The rows of one screen's parts: rename, move, hide, compact. */
function PartRows({ c, screen, parts, onChange, compactable }: { c: Character; screen: string; parts: Part[]; onChange: (c: Character) => void; compactable: boolean }) {
  const list = arranged(parts, prefsOf(c, screen));
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <ul className="flex flex-col gap-1">
      {list.map((p, i) => (
        <li key={p.id} className={cx("flex items-center gap-1 rounded-md border px-2 py-1.5 max-sm:flex-wrap max-sm:justify-end", p.shown ? "border-line" : "border-dashed border-line opacity-60")}>
          {editing === p.id ? (
            <input
              autoFocus
              className={cx(inputClass, "h-8 min-w-0 flex-1")}
              aria-label={t("New name for {name}", { name: p.defaultLabel })}
              placeholder={p.defaultLabel}
              defaultValue={p.label === p.defaultLabel ? "" : p.label}
              maxLength={60}
              onBlur={(e) => {
                onChange(renamePart(c, screen, p.id, e.target.value));
                setEditing(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") setEditing(null);
              }}
            />
          ) : (
            <span className="min-w-0 flex-1 truncate font-medium max-sm:min-w-[7rem] max-sm:whitespace-normal" title={p.label === p.defaultLabel ? undefined : p.defaultLabel}>
              {p.label}
              {p.label !== p.defaultLabel && <span className="ml-1.5 text-xs font-normal text-ink-soft">({p.defaultLabel})</span>}
            </span>
          )}
          <Button size="sm" variant="quiet" aria-label={t("Rename {name}", { name: p.label })} title={t("Rename")} onClick={() => setEditing(editing === p.id ? null : p.id)}>
            <Pencil />
          </Button>
          {compactable && (
            <Button
              size="sm"
              variant={p.compact ? "primary" : "quiet"}
              aria-pressed={p.compact}
              aria-label={t("Compact: {name}", { name: p.label })}
              title={t("Compact")}
              onClick={() => onChange(toggleCompact(c, screen, p.id))}
            >
              <Minimize2 />
            </Button>
          )}
          <Button
            size="sm"
            variant="quiet"
            aria-label={p.shown ? t("Hide {name}", { name: p.label }) : t("Show {name}", { name: p.label })}
            title={p.shown ? t("Hide") : t("Show")}
            onClick={() => onChange(toggleHidden(c, screen, p.id))}
          >
            {p.shown ? <Eye /> : <EyeOff />}
          </Button>
          <Button size="sm" variant="quiet" aria-label={t("Move {name} up", { name: p.label })} disabled={i === 0} onClick={() => onChange(movePart(c, screen, parts, p.id, -1))}>
            <ArrowUp />
          </Button>
          <Button size="sm" variant="quiet" aria-label={t("Move {name} down", { name: p.label })} disabled={i === list.length - 1} onClick={() => onChange(movePart(c, screen, parts, p.id, 1))}>
            <ArrowDown />
          </Button>
        </li>
      ))}
    </ul>
  );
}

export interface CustomizeGroup {
  id: string;
  /** What this group is called in the dialog ("Sections", "Numbers at the top"). */
  label: string;
  screen: string;
  parts: Part[];
  compactable?: boolean;
}

/**
 * One quiet "Customize" button per screen, instead of a button for every list. The dialog has a small
 * switch between what can be changed (sections, numbers, big parts…) and a "Look" tab with an accent colour
 * and a "compact everything" shortcut. Everything applies to this character only.
 */
export function Customize({ character: c, groups, onChange, look = true }: { character: Character; groups: CustomizeGroup[]; onChange: (c: Character) => void; look?: boolean }) {
  const [open, setOpen] = useState(false);
  const tabs = [...groups.map((g) => ({ id: g.id, label: g.label })), ...(look ? [{ id: "__look", label: t("Look") }] : [])];
  const [tab, setTab] = useState(tabs[0]?.id ?? "");
  const group = groups.find((g) => g.id === tab);
  const any = groups.some((g) => isArranged(c, g.screen)) || !!c.accent;
  const custom = isCustomAccent(c.accent);
  const allCompact = groups.every((g) => g.parts.every((p) => prefsOf(c, g.screen).compact.includes(p.id)));
  return (
    <>
      <Button variant="quiet" size="sm" className="no-print" onClick={() => setOpen(true)} title={t("Choose what shows here, in what order, and the colour")}>
        <SlidersHorizontal aria-hidden /> <span className="max-sm:sr-only">{t("Customize")}</span>
        {any && <span role="img" className="ml-1 size-1.5 rounded-full bg-gold" aria-label={t("Changed from the default")} />}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl">{t("Customize this character")}</DialogTitle>
            <DialogDescription>{t("Only for this character, whatever the rules you play with.")}</DialogDescription>
          </DialogHeader>
          {tabs.length > 1 && (
            <div role="tablist" aria-label={t("What to customize")} className="flex flex-wrap gap-1 rounded-xl bg-sunken p-1">
              {tabs.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === x.id}
                  onClick={() => setTab(x.id)}
                  className={cx("rounded-lg px-3 py-1.5 text-sm font-medium transition-colors", tab === x.id ? "bg-card text-indigo shadow-sm" : "text-ink-soft hover:text-ink")}
                >
                  {x.label}
                </button>
              ))}
            </div>
          )}
          {group ? (
            <PartRows c={c} screen={group.screen} parts={group.parts} onChange={onChange} compactable={group.compactable !== false} />
          ) : (
            <div className="flex flex-col gap-4">
              <div>
                <p className="mb-1.5 text-sm font-medium">{t("Accent colour")}</p>
                <div role="radiogroup" aria-label={t("Accent colour")} className="flex flex-wrap gap-2">
                  {ACCENTS.map(([id, name]) => (
                    <button
                      key={id || "default"}
                      type="button"
                      role="radio"
                      aria-checked={c.accent === id}
                      aria-label={t(name)}
                      title={t(name)}
                      data-accent={id || undefined}
                      onClick={() => onChange(setAccent(c, id))}
                      className={cx("grid size-9 place-items-center rounded-full border-2", c.accent === id ? "border-ink" : "border-line")}
                      style={{ background: id ? "var(--indigo)" : "var(--indigo-wash)" }}
                    >
                      {c.accent === id && <Check className="size-4" style={{ color: id ? "var(--on-indigo)" : "var(--ink)" }} />}
                    </button>
                  ))}
                  <label
                    title={t("Any colour")}
                    className={cx("relative grid size-9 cursor-pointer place-items-center rounded-full border-2 focus-within:ring-2 focus-within:ring-ring", custom ? "border-ink" : "border-line")}
                    style={{ background: custom ? c.accent : "conic-gradient(#d94c4c, #d9b44c, #4cd97a, #4cb4d9, #8a4cd9, #d94c4c)" }}
                  >
                    <input
                      type="color"
                      className="absolute inset-0 size-full cursor-pointer opacity-0"
                      aria-label={t("Any colour")}
                      value={custom ? c.accent : "#3f4aa8"}
                      onChange={(e) => onChange(setAccent(c, e.target.value))}
                    />
                    {custom ? <Check className="size-4" style={{ color: inkOn(c.accent) }} /> : <Pipette className="size-4 text-white drop-shadow" aria-hidden />}
                  </label>
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={allCompact}
                  onChange={(e) =>
                    onChange(
                      setAllCompact(
                        c,
                        groups.map((g) => ({ screen: g.screen, parts: g.parts })),
                        e.target.checked,
                      ),
                    )
                  }
                />
                {t("Make everything compact")}
              </label>
            </div>
          )}
          <DialogFooter>
            <Button variant="quiet" disabled={group ? !isArranged(c, group.screen) : !c.accent} onClick={() => onChange(group ? resetScreen(c, group.screen) : setAccent(c, ""))}>
              <RotateCcw /> {t("Back to the default")}
            </Button>
            <Button variant="primary" onClick={() => setOpen(false)}>
              {t("Done")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
