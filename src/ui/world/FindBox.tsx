/**
 * A search box that finds entries by name and lists the best few under it: on a map (places pinned on it)
 * and in the relations web. Arrow keys move through the list, Enter picks, Escape clears.
 */
import { useId, useState, type ReactNode } from "react";
import { Search, X } from "lucide-react";
import { searchEntries } from "../../core/lore";
import { cx, inputClass } from "../kit";
import { t } from "@/i18n";

export interface Findable {
  id: string;
  name: string;
  /** A short hint under the name (where it is). */
  hint?: string;
  icon?: ReactNode;
}

export function FindBox<F extends Findable>({ items, onPick, placeholder, className }: { items: F[]; onPick: (item: F) => void; placeholder: string; className?: string }) {
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const list = useId();
  const found = searchEntries(items, query);
  const pick = (f: F | undefined) => {
    if (!f) return;
    onPick(f);
    setQuery("");
    setAt(0);
  };
  return (
    <div className={cx("relative", className)}>
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-soft" aria-hidden />
      <input
        role="combobox"
        aria-expanded={found.length > 0}
        aria-controls={list}
        aria-activedescendant={found[at] ? `${list}-${at}` : undefined}
        aria-label={placeholder}
        placeholder={placeholder}
        className={cx(inputClass, "h-8 w-full pr-8 pl-8 text-sm")}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setAt(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setAt((i) => Math.min(found.length - 1, i + 1));
          else if (e.key === "ArrowUp") setAt((i) => Math.max(0, i - 1));
          else if (e.key === "Enter") pick(found[at]);
          else if (e.key === "Escape" && query) setQuery("");
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      />
      {query && (
        <button
          type="button"
          aria-label={t("Clear")}
          onClick={() => setQuery("")}
          className="absolute top-1/2 right-1.5 grid size-6 -translate-y-1/2 place-items-center rounded text-ink-soft hover:bg-sunken"
        >
          <X className="size-3.5" />
        </button>
      )}
      {query.trim() && (
        <div id={list} role="listbox" className="absolute top-full left-0 z-20 mt-1 flex w-full min-w-[min(14rem,100%)] flex-col rounded-md border border-line bg-surface p-1 shadow-md">
          {found.map((f, i) => (
            <div
              key={f.id}
              id={`${list}-${i}`}
              role="option"
              tabIndex={-1}
              aria-selected={i === at}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => pick(f)}
              onKeyDown={(e) => e.key === "Enter" && pick(f)}
              onPointerEnter={() => setAt(i)}
              className={cx("flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm", i === at && "bg-indigo-wash")}
            >
              {f.icon}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{f.name}</span>
                {f.hint && <span className="block truncate text-xs text-ink-soft">{f.hint}</span>}
              </span>
            </div>
          ))}
          {!found.length && <p className="px-2 py-1 text-sm text-ink-soft">{t("Nothing by that name.")}</p>}
        </div>
      )}
    </div>
  );
}
