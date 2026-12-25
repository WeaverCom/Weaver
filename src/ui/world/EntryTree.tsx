/**
 * The world's entries as a tree: what sits inside what (regions, cities, districts, rooms). With a search
 * or a filter on, a flat list of the matches instead. For the GM, each row has a + to make an entry
 * inside it, and rows can be dragged onto each other to put one inside another.
 */
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { ChevronRight, ChevronsDownUp, ChevronsUpDown, Plus } from "lucide-react";
import { ancestors, canNest, childrenOf, type EntryType, type LoreEntry } from "../../core/lore";
import { cx, usePaged } from "../kit";
import { colorValue, entryButtonStyle, iconOf } from "./icons";
import { KindMenu } from "./KindMenu";
import { t } from "@/i18n";

/** Worlds bigger than this start with only their first two levels open. */
const BIG = 40;

export function EntryTree({
  entries,
  types,
  selected,
  onSelect,
  matches,
  badge,
  className,
  onAddInside,
  onMove,
}: {
  /** GM: makes an entry of a kind inside this one. */
  onAddInside?: (parentId: string, typeId: string) => void;
  /** GM: puts an entry inside another (or at the top, with undefined). */
  onMove?: (id: string, parentId: string | undefined) => void;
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
  /** Entries with something inside them. */
  const parents = () => new Set(entries.flatMap((e) => (e.parentId ? [e.parentId] : [])));
  /**
   * Entries folded shut. A small world starts open; a big one shows its first two levels. The path to the
   * chosen entry is always open.
   */
  const [closed, setClosed] = useState<Set<string>>(() => (entries.length > BIG ? new Set([...parents()].filter((id) => ancestors(entries, id).length >= 1)) : new Set()));
  // The chosen entry scrolls into view in the list (picked on a map, in the web, or with Back).
  // Not when the list first opens on a phone: there the whole page would scroll, past its own title.
  const list = useRef<HTMLUListElement>(null);
  const opened = useRef(false);
  useEffect(() => {
    const first = !opened.current;
    opened.current = true;
    if (first && window.matchMedia("(max-width: 767px)").matches) return;
    if (selected) list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  const path = new Set(selected ? ancestors(entries, selected).map((e) => e.id) : []);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const canDrop = (target: string | undefined) => !!dragging && dragging !== target && canNest(entries, dragging, target);
  const dropProps = (target: string | undefined) =>
    onMove
      ? {
          onDragOver: (ev: DragEvent) => {
            if (!canDrop(target)) return;
            ev.preventDefault();
            ev.dataTransfer.dropEffect = "move";
            setOver(target ?? "top");
          },
          onDragLeave: () => setOver((o) => (o === (target ?? "top") ? null : o)),
          onDrop: (ev: DragEvent) => {
            ev.preventDefault();
            if (dragging && canDrop(target)) {
              onMove(dragging, target);
              if (target) setClosed((s) => new Set([...s].filter((x) => x !== target)));
            }
            setDragging(null);
            setOver(null);
          },
        }
      : {};

  const row = (e: LoreEntry, depth: number, kids: number, hint?: string) => {
    const Icon = iconOf(types.find((ty) => ty.id === e.typeId)?.icon);
    const open = !closed.has(e.id) || path.has(e.id);
    return (
      <div className={cx("group flex items-center rounded-lg", over === e.id && "bg-indigo-wash ring-2 ring-indigo")} style={{ paddingLeft: `${depth * 0.9}rem` }} {...dropProps(e.id)}>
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
          draggable={!!onMove}
          onDragStart={(ev) => {
            ev.dataTransfer.effectAllowed = "move";
            ev.dataTransfer.setData("text/plain", e.id);
            setDragging(e.id);
          }}
          onDragEnd={() => {
            setDragging(null);
            setOver(null);
          }}
          onClick={() => onSelect(e.id)}
          style={e.colorFill ? entryButtonStyle(e, e.id === selected) : undefined}
          aria-current={e.id === selected ? "true" : undefined}
          className={cx(
            "flex min-w-0 flex-1 items-center gap-2 rounded-lg border px-2 py-1.5 text-left",
            e.id === selected ? "border-indigo bg-indigo-wash" : "border-transparent hover:border-line hover:bg-sunken",
          )}
        >
          <Icon className={cx("size-4 shrink-0", !e.colorFill && "text-ink-soft")} style={e.color && !e.colorFill ? { color: colorValue(e.color) } : undefined} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{e.name || t("Untitled")}</span>
            {hint && <span className={cx("block truncate text-xs", !e.colorFill && "text-ink-soft")}>{hint}</span>}
          </span>
          {/* On a filled row, the count and icons take the row's own text colour so they stay readable. */}
          <span className={cx("contents", e.colorFill && e.color && e.id !== selected && "[&_*]:!text-current [&>*]:opacity-75")}>
            {kids > 0 && <span className="text-xs text-ink-soft">{kids}</span>}
            {badge?.(e)}
          </span>
        </button>
        {onAddInside && (
          <KindMenu types={types} title={t("Add inside {name}", { name: e.name || t("Untitled") })} onPick={(typeId) => onAddInside(e.id, typeId)}>
            <button
              type="button"
              aria-label={t("Add inside {name}", { name: e.name || t("Untitled") })}
              title={t("Add inside {name}", { name: e.name || t("Untitled") })}
              className="ml-0.5 grid size-7 shrink-0 place-items-center rounded-md text-ink-soft opacity-60 hover:bg-sunken hover:text-indigo hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100"
            >
              <Plus className="size-4" />
            </button>
          </KindMenu>
        )}
      </div>
    );
  };

  const seen = new Set<string>();
  const branch = (list: LoreEntry[], depth: number): { id: string; node: ReactNode }[] =>
    list.flatMap((e) => {
      if (seen.has(e.id)) return [];
      seen.add(e.id);
      const kids = childrenOf(entries, e.id).filter((k) => k.id !== e.id);
      const open = !closed.has(e.id) || path.has(e.id);
      const inside = branch(kids, depth + 1); // walked even when folded, so the loop check below knows they have a place
      return [{ id: e.id, node: <li key={e.id}>{row(e, depth, kids.length)}</li> }, ...(open ? inside : [])];
    });
  const rows = matches ? [] : branch(childrenOf(entries, undefined), 0);
  // Entries caught in a loop of parents (from a damaged file) still show, at the top.
  if (!matches) for (const e of entries) if (!seen.has(e.id)) rows.push(...branch([e], 0));
  // A long list comes in pages of rows as shown (folded branches take one row), turned to the chosen entry.
  const matchPage = usePaged(matches ?? [], ROWS_PER_PAGE, { selected: matches?.findIndex((e) => e.id === selected) });
  const rowPage = usePaged(rows, ROWS_PER_PAGE, { selected: rows.findIndex((r) => r.id === selected) });

  if (matches)
    return (
      <div className={cx("flex flex-col", className)}>
        <ul ref={list} className="flex flex-col gap-0.5">
          {matchPage.shown.map((e) => (
            // Where each match sits, so two places with one name can be told apart.
            <li key={e.id}>{row(e, 0, 0, ancestors(entries, e.id).at(-1)?.name)}</li>
          ))}
          {!matches.length && <li className="px-2 text-sm text-ink-soft">{t("No entries here yet.")}</li>}
        </ul>
        {matchPage.pager}
      </div>
    );

  const items = rowPage.shown.map((r) => r.node);
  const foldable = parents();
  return (
    <ul ref={list} className={cx("flex flex-col gap-0.5", className)}>
      {foldable.size > 0 && (
        <li className="flex justify-end gap-0.5">
          <button
            type="button"
            onClick={() => setClosed(new Set(foldable))}
            aria-label={t("Fold all")}
            title={t("Fold all")}
            className="grid size-6 place-items-center rounded text-ink-soft hover:bg-sunken hover:text-ink"
          >
            <ChevronsDownUp className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setClosed(new Set())}
            aria-label={t("Unfold all")}
            title={t("Unfold all")}
            className="grid size-6 place-items-center rounded text-ink-soft hover:bg-sunken hover:text-ink"
          >
            <ChevronsUpDown className="size-3.5" />
          </button>
        </li>
      )}
      {items}
      {/* At the end, so it doesn't push the rows down as a drag starts. */}
      {dragging && onMove && (
        <li
          {...dropProps(undefined)}
          className={cx("rounded-lg border border-dashed px-2 py-1.5 text-center text-xs text-ink-soft", over === "top" ? "border-indigo bg-indigo-wash text-indigo" : "border-line")}
        >
          {t("Drop here to take it out to the top level")}
        </li>
      )}
      {!entries.length && <li className="px-2 text-sm text-ink-soft">{t("No entries here yet.")}</li>}
      {rowPage.pages > 1 && <li>{rowPage.pager}</li>}
    </ul>
  );
}

/** Rows of the entry list shown at once. */
const ROWS_PER_PAGE = 12;
