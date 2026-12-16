/**
 * The world's entries as a tree: what sits inside what (regions, cities, districts, rooms). With a search
 * or a filter on, a flat list of the matches instead.
 */
import { useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { ancestors, childrenOf, type EntryType, type LoreEntry } from "../../core/lore";
import { cx } from "../kit";
import { iconOf } from "./icons";
import { t } from "@/i18n";

export function EntryTree({
  entries,
  types,
  selected,
  onSelect,
  matches,
  badge,
  className,
}: {
  entries: LoreEntry[];
  types: EntryType[];
  selected?: string;
  onSelect: (id: string) => void;
  /** When set, only these show, as a flat list. */
  matches?: LoreEntry[];
  /** Something at the end of a row (the GM's visibility icon). */
  badge?: (e: LoreEntry) => ReactNode;
  className?: string;
}) {
  /** Entries folded shut. Everything starts open, and the path to the chosen entry always is. */
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const path = new Set(selected ? ancestors(entries, selected).map((e) => e.id) : []);

  const row = (e: LoreEntry, depth: number, kids: number) => {
    const Icon = iconOf(types.find((ty) => ty.id === e.typeId)?.icon);
    const open = !closed.has(e.id) || path.has(e.id);
    return (
      <div className="flex items-center" style={{ paddingLeft: `${depth * 0.9}rem` }}>
        {kids > 0 ? (
          <button
            type="button"
            aria-label={open ? t("Fold {name}", { name: e.name }) : t("Unfold {name}", { name: e.name })}
            aria-expanded={open}
            onClick={() => setClosed((s) => (s.has(e.id) ? new Set([...s].filter((x) => x !== e.id)) : new Set([...s, e.id])))}
            className="grid size-6 shrink-0 place-items-center rounded text-ink-soft hover:bg-sunken"
          >
            <ChevronRight className={cx("size-3.5 transition-transform", open && "rotate-90")} />
          </button>
        ) : (
          <span className="size-6 shrink-0" />
        )}
        <button
          type="button"
          onClick={() => onSelect(e.id)}
          aria-current={e.id === selected ? "true" : undefined}
          className={cx(
            "flex min-w-0 flex-1 items-center gap-2 rounded-lg border px-2 py-1.5 text-left",
            e.id === selected ? "border-indigo bg-indigo-wash" : "border-transparent hover:border-line hover:bg-sunken",
          )}
        >
          <Icon className="size-4 shrink-0 text-ink-soft" />
          <span className="min-w-0 flex-1 truncate font-medium">{e.name || t("Untitled")}</span>
          {kids > 0 && <span className="text-xs text-ink-soft">{kids}</span>}
          {badge?.(e)}
        </button>
      </div>
    );
  };

  if (matches)
    return (
      <ul className={cx("flex flex-col gap-0.5", className)}>
        {matches.map((e) => (
          <li key={e.id}>{row(e, 0, 0)}</li>
        ))}
        {!matches.length && <li className="px-2 text-sm text-ink-soft">{t("No entries here yet.")}</li>}
      </ul>
    );

  const seen = new Set<string>();
  const branch = (list: LoreEntry[], depth: number): ReactNode[] =>
    list.flatMap((e) => {
      if (seen.has(e.id)) return [];
      seen.add(e.id);
      const kids = childrenOf(entries, e.id).filter((k) => k.id !== e.id);
      const open = !closed.has(e.id) || path.has(e.id);
      const inside = branch(kids, depth + 1); // walked even when folded, so the loop check below knows they have a place
      return [<li key={e.id}>{row(e, depth, kids.length)}</li>, ...(open ? inside : [])];
    });
  const items = branch(childrenOf(entries, undefined), 0);
  // Entries caught in a loop of parents (from a damaged file) still show, at the top.
  for (const e of entries) if (!seen.has(e.id)) items.push(...branch([e], 0));
  return (
    <ul className={cx("flex flex-col gap-0.5", className)}>
      {items}
      {!entries.length && <li className="px-2 text-sm text-ink-soft">{t("No entries here yet.")}</li>}
    </ul>
  );
}
