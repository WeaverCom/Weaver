/**
 * Choose one entry (species, background, class, subclass...) after reading what it is. Options are
 * grouped by the book they come from; the right side shows a short, plain overview first, with the
 * full rules one click away.
 */
import { useMemo, useState } from "react";
import type { ContentRegistry, IndexedEntity } from "../core/registry";
import { rulesetDef, RULESETS } from "../core/rulesets";
import { blurb, EntityBrief, EntityDetail } from "./EntityDetail";
import { Button, cx, Disclosure, inputClass } from "./kit";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useWide } from "@/hooks/use-media";
import { t } from "@/i18n";
import { txName } from "@/i18n/content";

interface Props {
  /** What is being chosen, in the singular ("species", "background"...). */
  noun: string;
  items: IndexedEntity[];
  value?: string;
  registry: ContentRegistry;
  onChoose: (ref: string) => void;
}

const isCore = (packId: string) => RULESETS.some((r) => r.corePackId === packId);

/**
 * Grouped by book: editions kept apart (newest ruleset first, when a list shows several), then the
 * bundled core book, then the rest by name.
 */
export function groupByBook(items: IndexedEntity[], registry: ContentRegistry): [string, IndexedEntity[]][] {
  const groups = new Map<string, IndexedEntity[]>();
  for (const it of items) groups.set(it.packId, [...(groups.get(it.packId) ?? []), it]);
  const ruleset = (id: string) => registry.rulesetOf(id) ?? "";
  return [...groups.entries()]
    .sort(([a], [b]) => ruleset(b).localeCompare(ruleset(a)) || Number(isCore(b)) - Number(isCore(a)) || registry.packName(a).localeCompare(registry.packName(b)))
    .map(([id, list]) => [id, [...list].sort((x, y) => x.name.localeCompare(y.name))]);
}

/** "All the rules": the complete entry, folded away so the overview stays short. */
function FullRules({ e, registry }: { e: IndexedEntity; registry: ContentRegistry }) {
  return (
    <Disclosure summary={<span className="text-sm font-medium text-indigo">{t("All the rules for {name}", { name: txName(e) })}</span>}>
      <EntityDetail e={e} registry={registry} compact />
    </Disclosure>
  );
}

/** The book an entry comes from, with its edition when that isn't the character's ("PHB · 5th Edition (2014 rules)"). */
export function sourceLabel(registry: ContentRegistry, packId: string, ruleset: string): string {
  const rs = registry.rulesetOf(packId);
  return rs && rs !== ruleset ? `${registry.packName(packId)} · ${t(rulesetDef(rs).name)}` : registry.packName(packId);
}

/** A group's heading: the book, and its edition when the list mixes editions. */
export function BookHeading({ registry, packId, mixed }: { registry: ContentRegistry; packId: string; mixed: boolean }) {
  const rs = registry.rulesetOf(packId);
  return (
    <p className="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-sunken px-3 py-1 text-xs font-bold text-ink-soft">
      {mixed && rs && <span className="rounded bg-gold-wash px-1.5 py-0.5 text-xs text-ink">{t(rulesetDef(rs).name)}</span>}
      {registry.packName(packId)}
    </p>
  );
}

export function Picker({ noun, items, value, registry, onChoose }: Props) {
  const chosen = value ? registry.get(value) : undefined;
  const [browsing, setBrowsing] = useState(!chosen);
  const [query, setQuery] = useState("");
  const [focus, setFocus] = useState<string | undefined>(value);
  /** Small screens: the overview opens in a panel from the bottom instead of beside the list. */
  const wide = useWide();
  const [sheetOpen, setSheetOpen] = useState(false);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const shown = q ? items.filter((e) => e.name.toLowerCase().includes(q) || txName(e).toLowerCase().includes(q) || registry.packName(e.packId).toLowerCase().includes(q)) : items;
    return groupByBook(shown, registry);
  }, [items, query, registry]);
  const preview = (focus && registry.get(focus)) || groups[0]?.[1][0];
  const editions = new Set(groups.map(([id]) => registry.rulesetOf(id))).size;

  if (chosen && !browsing) {
    return (
      <div className="flex flex-wrap items-start gap-4 stitched rounded-xl border border-line bg-surface p-4 shadow-xs">
        <div className="min-w-0 flex-1">
          <p className="font-serif text-2xl leading-tight font-bold">{txName(chosen)}</p>
          <p className="mt-1 max-w-[65ch] text-ink-soft">{blurb(chosen, registry)}</p>
          <div className="mt-2">
            <FullRules e={chosen} registry={registry} />
          </div>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setFocus(chosen.ref);
            setBrowsing(true);
          }}
        >
          {t("Change")}
        </Button>
      </div>
    );
  }

  if (items.length === 0) {
    return <p className="rounded-lg border border-dashed border-line p-4 text-ink-soft">No {noun} options in your enabled packs. Turn on a pack in Packs.</p>;
  }

  const many = items.length > 8;
  return (
    <div className="grid overflow-hidden rounded-xl border border-line bg-surface shadow-xs lg:grid-cols-[minmax(15rem,19rem)_1fr]">
      <div className="flex min-h-0 flex-col lg:border-r">
        {many && (
          <div className="border-b border-line p-2">
            <input
              className={inputClass}
              placeholder={t("Search {n} options…", { n: items.length })}
              aria-label={t("Search {noun} options", { noun })}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        )}
        <div className="max-h-[min(30rem,calc(100dvh-18rem))] overflow-y-auto" role="listbox" aria-label={`${noun} options`}>
          {groups.length === 0 && <p className="p-3 text-sm text-ink-soft">Nothing matches “{query}”.</p>}
          {groups.map(([packId, list]) => (
            <div key={packId}>
              {groups.length > 1 && <BookHeading registry={registry} packId={packId} mixed={editions > 1} />}
              {list.map((e) => {
                const on = preview?.ref === e.ref;
                return (
                  <button
                    key={e.ref}
                    type="button"
                    role="option"
                    aria-selected={on}
                    onClick={() => {
                      setFocus(e.ref);
                      if (!wide) setSheetOpen(true);
                    }}
                    onDoubleClick={() => {
                      onChoose(e.ref);
                      setBrowsing(false);
                    }}
                    className={cx("flex w-full flex-col border-l-[3px] px-3 py-2 text-left", on ? "border-indigo bg-indigo-wash" : "border-transparent hover:bg-sunken")}
                  >
                    <span className={cx("font-serif text-[1.05rem] leading-tight font-bold", on && "text-indigo")}>
                      {txName(e)}
                      {e.ref === value && <span className="ml-2 font-sans text-xs font-normal text-ink-soft">{t("your current pick")}</span>}
                    </span>
                    <span className="mt-0.5 line-clamp-2 text-sm leading-snug text-ink-soft">{blurb(e, registry)}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      {!wide && preview && (
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent side="bottom" className="max-h-[85vh] gap-0 rounded-t-xl p-0">
            <SheetTitle className="sr-only">{txName(preview)}</SheetTitle>
            <SheetDescription className="sr-only">About this {noun}</SheetDescription>
            <div className="min-h-0 flex-1 overflow-y-auto p-5 pt-8">
              <EntityBrief e={preview} registry={registry} />
              <div className="mt-4 border-t border-line pt-3">
                <FullRules e={preview} registry={registry} />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 border-t border-line bg-sunken/50 px-5 py-3">
              <Button
                variant="primary"
                onClick={() => {
                  onChoose(preview.ref);
                  setSheetOpen(false);
                  setBrowsing(false);
                }}
              >
                {t("Choose {name}", { name: txName(preview) })}
              </Button>
              <span className="text-sm text-ink-soft">{t("You can change this later.")}</span>
            </div>
          </SheetContent>
        </Sheet>
      )}
      <div className="hidden min-h-0 min-w-0 flex-col lg:flex">
        <div className="max-h-[min(34rem,calc(100dvh-14rem))] min-h-0 flex-1 overflow-y-auto p-5">
          {preview && (
            <>
              <EntityBrief e={preview} registry={registry} />
              <div className="mt-4 border-t border-line pt-3">
                <FullRules e={preview} registry={registry} />
              </div>
            </>
          )}
        </div>
        {preview && (
          <div className="flex flex-wrap items-center gap-3 border-t border-line bg-sunken/50 px-6 py-3">
            <Button
              variant="primary"
              onClick={() => {
                onChoose(preview.ref);
                setBrowsing(false);
              }}
            >
              {t("Choose {name}", { name: txName(preview) })}
            </Button>
            {chosen && (
              <Button variant="quiet" onClick={() => setBrowsing(false)}>
                {t("Keep {name}", { name: txName(chosen) })}
              </Button>
            )}
            <span className="text-sm text-ink-soft">{t("You can change this later.")}</span>
          </div>
        )}
      </div>
    </div>
  );
}
