/**
 * Choose an entry (species, background, class, subclass, spells...) after reading what it is. Options are
 * grouped by the book they come from; the right side shows a short, plain overview first, with the
 * full rules one click away. With `several`, each pick is added and the list stays open for the next.
 */
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ContentRegistry, IndexedEntity } from "../core/registry";
import { rulesetDef, RULESETS } from "../core/rulesets";
import { blurb, EntityBrief, EntityDetail } from "./EntityDetail";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { BookOpen, ScrollText } from "lucide-react";
import { Button, cx, Disclosure, inputClass, Pager, usePaged } from "./kit";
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
  /**
   * Several picks from one list (spells): Choose becomes Add, nothing collapses to "your pick", and the next
   * option is shown after each one. The caller leaves the ones already taken out of `items`.
   */
  several?: boolean;
  /** Beside the search box: more ways to narrow the list (a spell level). The caller filters `items`. */
  filters?: ReactNode;
  /** Order within a book; by name when left out. */
  order?: (a: IndexedEntity, b: IndexedEntity) => number;
  /** A few words beside each option's name (a spell's level). */
  meta?: (e: IndexedEntity) => string | undefined;
}

const isCore = (packId: string) => RULESETS.some((r) => r.corePackId === packId);

/**
 * Grouped by book: editions kept apart (newest ruleset first, when a list shows several), then the
 * bundled core book, then the rest by name.
 */
export function groupByBook(items: IndexedEntity[], registry: ContentRegistry, order: (a: IndexedEntity, b: IndexedEntity) => number = byName): [string, IndexedEntity[]][] {
  const groups = new Map<string, IndexedEntity[]>();
  for (const it of items) groups.set(it.packId, [...(groups.get(it.packId) ?? []), it]);
  const ruleset = (id: string) => registry.rulesetOf(id) ?? "";
  return [...groups.entries()]
    .sort(([a], [b]) => ruleset(b).localeCompare(ruleset(a)) || Number(isCore(b)) - Number(isCore(a)) || registry.packName(a).localeCompare(registry.packName(b)))
    .map(([id, list]) => [id, [...list].sort(order)]);
}

const byName = (x: IndexedEntity, y: IndexedEntity) => x.name.localeCompare(y.name);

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

/** Options listed at once: enough to compare, few enough to fit without scrolling. */
const PICKS_PER_PAGE = 5;

/** Consecutive options of one book, for its heading on the page. */
const groupByPack = (list: IndexedEntity[]): [string, IndexedEntity[]][] =>
  list.reduce<[string, IndexedEntity[]][]>((out, e) => {
    const last = out.at(-1);
    if (last && last[0] === e.packId) last[1].push(e);
    else out.push([e.packId, [e]]);
    return out;
  }, []);

export function Picker({ noun, items, value, registry, onChoose: choose, several, filters, order, meta }: Props) {
  const chosen = value && !several ? registry.get(value) : undefined;
  const [browsing, setBrowsing] = useState(!chosen);
  const [query, setQuery] = useState("");
  const [focus, setFocus] = useState<string | undefined>(value);
  // Picked somewhere else (quick build, undo): show that pick, not the list as it was left.
  const [known, setKnown] = useState(value);
  if (!several && value !== known) {
    setKnown(value);
    setFocus(value);
    setBrowsing(!chosen);
  }
  /** Small screens: the overview opens in a panel from the bottom instead of beside the list. */
  const wide = useWide();
  const [sheetOpen, setSheetOpen] = useState(false);
  /** The full rules, in a pop-up. */
  const [reading, setReading] = useState(false);
  /** The whole overview, in a pop-up, when the panel couldn't show all of it. */
  const [more, setMore] = useState(false);
  const [clipped, setClipped] = useState(false);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const shown = q ? items.filter((e) => e.name.toLowerCase().includes(q) || txName(e).toLowerCase().includes(q) || registry.packName(e.packId).toLowerCase().includes(q)) : items;
    return groupByBook(shown, registry, order);
  }, [items, query, registry, order]);
  const editions = new Set(groups.map(([id]) => registry.rulesetOf(id))).size;
  // The options in pages (books kept in order, each page heading its book again), turned to the one being read.
  const flat = useMemo(() => groups.flatMap(([, list]) => list), [groups]);
  // Only what the list shows: an option just added (several) or searched away isn't read on.
  const preview = flat.find((e) => e.ref === focus) ?? flat[0];
  const chooseLabel = (name: string) => (several ? t("Add {thing}", { thing: name }) : t("Choose {name}", { name }));
  /** Picks an option; adding one of several moves on to the option after it. */
  const onChoose = (ref: string) => {
    if (several) {
      const i = flat.findIndex((e) => e.ref === ref);
      setFocus((flat[i + 1] ?? flat[i - 1])?.ref);
    }
    choose(ref);
  };
  const selectedIndex = preview ? flat.findIndex((e) => e.ref === preview.ref) : -1;
  const headed = groups.length > 1;
  // Narrow screens: a few options a page, the step scrolls as a whole.
  const few = usePaged(flat, PICKS_PER_PAGE, { key: query, selected: selectedIndex });
  // Wide screens: every option measured once (a hidden copy of the list), then the list split into pages that
  // each fit whole above the pager. The pages stay the same while you turn them; a resize or search redoes them.
  const listBox = useRef<HTMLDivElement>(null);
  const measurer = useRef<HTMLDivElement>(null);
  const listed = !(chosen && !browsing) && items.length > 0;
  const [starts, setStarts] = useState<number[]>([0]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `listed` brings the list on screen (after "Change" it wasn't), so measure then
  useLayoutEffect(() => {
    const box = listBox.current;
    const m = measurer.current;
    if (!wide || !box || !m) return;
    const split = () => {
      // Exact (fractional) heights: rounded ones add up to a pixel more or less than what's drawn.
      const room = box.getBoundingClientRect().height + 1;
      // Each book's heading, since a long title takes two lines.
      const heads = new Map([...m.querySelectorAll<HTMLElement>("[data-measure-head]")].map((h) => [h.dataset.measureHead, h.getBoundingClientRect().height]));
      const head = (i: number) => (headed ? (heads.get(flat[i].packId) ?? 0) : 0);
      const rows = [...m.querySelectorAll<HTMLElement>("[data-measure-row]")].map((r) => r.getBoundingClientRect().height);
      const next = [0];
      let used = 0;
      for (let i = 0; i < rows.length; i++) {
        const start = next[next.length - 1];
        const h = rows[i] + (i === start || flat[i].packId !== flat[i - 1].packId ? head(i) : 0);
        if (i > start && used + h > room) {
          next.push(i);
          used = rows[i] + head(i);
        } else used += h;
      }
      setStarts((old) => (old.length === next.length && old.every((x, k) => x === next[k]) ? old : next));
    };
    split();
    // Again whenever the room or the options' own heights change: a resize, or the font arriving after the
    // first measure (its letters are a little bigger than the fallback's, so pages measured before it overflow).
    let gone = false;
    void document.fonts?.ready.then(() => !gone && split());
    if (typeof ResizeObserver === "undefined")
      return () => {
        gone = true;
      };
    const ro = new ResizeObserver(split);
    ro.observe(box);
    ro.observe(m);
    return () => {
      gone = true;
      ro.disconnect();
    };
  }, [wide, flat, headed, listed]);
  const pageOf = (i: number) => {
    let p = 0;
    while (p + 1 < starts.length && starts[p + 1] <= i) p++;
    return p;
  };
  const [turn, setTurn] = useState<{ key: string; page: number; sel: number }>({ key: query, page: pageOf(selectedIndex), sel: selectedIndex });
  let page = turn.key === query ? turn.page : 0;
  if (selectedIndex >= 0 && selectedIndex !== turn.sel) page = pageOf(selectedIndex);
  if (turn.key !== query || turn.page !== page || turn.sel !== selectedIndex) setTurn({ key: query, page, sel: selectedIndex });
  page = Math.min(page, starts.length - 1);
  const shown = wide ? flat.slice(starts[page], starts[page + 1] ?? flat.length) : few.shown;
  // Last word: if this page still runs past the bottom (a height the measuring missed), break it before the
  // first option that doesn't fit whole; the rest moves to the next page.
  useLayoutEffect(() => {
    const box = listBox.current;
    if (!wide || !box) return;
    const room = box.getBoundingClientRect().bottom;
    const options = [...box.querySelectorAll<HTMLElement>("[role=option]")];
    // A pixel of rounding isn't running past.
    const k = options.findIndex((o) => o.getBoundingClientRect().bottom > room + 1.5);
    if (k <= 0) return;
    const at = starts[page] + k;
    setStarts((old) => (old.includes(at) ? old : [...old, at].sort((a, b) => a - b)));
  });
  const pager = wide ? <Pager page={page} pages={starts.length} onPage={(n) => setTurn((x) => ({ ...x, page: n }))} /> : few.pager;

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

  // With filters, an empty list is the filters' doing: keep them on screen so they can be changed back.
  if (items.length === 0 && !filters) {
    return <p className="rounded-lg border border-dashed border-line p-4 text-ink-soft">{t("Nothing to choose from in the packs you have turned on ({noun}). Turn on a pack in Packs.", { noun })}</p>;
  }

  const searchable = items.length > 8 || query !== "";
  return (
    // Fills the step and never scrolls: the list in pages on the left, a short overview on the right.
    <div
      className={cx(
        "grid shrink-0 overflow-hidden rounded-xl border border-line bg-surface shadow-xs lg:flex-1",
        // Several picks share the step with what's taken, so the list may be shorter (it pages sooner).
        several ? "lg:min-h-[15rem]" : "lg:min-h-[26rem]",
        "lg:shrink lg:grid-cols-[minmax(15rem,19rem)_1fr] lg:grid-rows-[minmax(0,1fr)]",
      )}
    >
      <div className="flex min-h-0 flex-col">
        {(searchable || filters) && (
          <div className="flex flex-wrap gap-2 border-b border-line p-2">
            <input
              className={cx(inputClass, "min-w-0 flex-1 basis-40", !searchable && "hidden")}
              placeholder={t("Search {n} options…", { n: items.length })}
              aria-label={t("Search {noun} options", { noun })}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {filters}
          </div>
        )}
        <div ref={listBox} role="listbox" aria-label={t("{noun} options", { noun })} className="relative lg:min-h-0 lg:flex-1 lg:overflow-hidden">
          {groups.length === 0 && <p className="p-3 text-sm text-ink-soft">{t("Nothing matches “{query}”.", { query })}</p>}
          {wide && (
            // Every option, invisible, at the list's width: how tall each one is decides where pages break.
            <div ref={measurer} aria-hidden className="pointer-events-none invisible absolute inset-x-0 top-0">
              {headed &&
                [...new Set(flat.map((e) => e.packId))].map((packId) => (
                  <div key={packId} data-measure-head={packId}>
                    <BookHeading registry={registry} packId={packId} mixed={editions > 1} />
                  </div>
                ))}
              {flat.map((e) => (
                <div key={e.ref} data-measure-row className="flex flex-col border-l-[3px] px-3 py-2">
                  <span className="font-serif text-[1.05rem] leading-tight font-bold">
                    {txName(e)}
                    {meta?.(e) && <span className="ml-2 font-sans text-xs font-normal">{meta(e)}</span>}
                    {e.ref === value && <span className="ml-2 font-sans text-xs font-normal">{t("your current pick")}</span>}
                  </span>
                  <span className="mt-0.5 line-clamp-2 text-sm leading-snug" title={blurb(e, registry)}>
                    {blurb(e, registry)}
                  </span>
                </div>
              ))}
            </div>
          )}
          {groupByPack(shown).map(([packId, list]) => (
            <div key={packId}>
              {headed && <BookHeading registry={registry} packId={packId} mixed={editions > 1} />}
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
                      {meta?.(e) && <span className="ml-2 font-sans text-xs font-normal text-ink-soft">{meta(e)}</span>}
                      {e.ref === value && <span className="ml-2 font-sans text-xs font-normal text-ink-soft">{t("your current pick")}</span>}
                    </span>
                    <span className="mt-0.5 line-clamp-2 text-sm leading-snug text-ink-soft" title={blurb(e, registry)}>
                      {blurb(e, registry)}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="mt-auto shrink-0 border-t border-line">{pager}</div>
      </div>
      {!wide && preview && (
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent side="bottom" className="max-h-[85vh] gap-0 rounded-t-xl p-0">
            <SheetTitle className="sr-only">{txName(preview)}</SheetTitle>
            <SheetDescription className="sr-only">{t("Details")}</SheetDescription>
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
                {chooseLabel(txName(preview))}
              </Button>
              <span className="text-sm text-ink-soft">{t("You can change this later.")}</span>
            </div>
          </SheetContent>
        </Sheet>
      )}
      {/* The overview beside the list shows what fits whole; the rest, and the full rules, are a pop-up away. Nothing scrolls. */}
      <div className="hidden min-h-0 min-w-0 flex-col border-l border-line lg:-ml-px lg:flex">
        {preview && (
          <>
            <div className="flex min-h-0 flex-1 flex-col">
              <EntityBrief
                e={preview}
                registry={registry}
                fit
                onClipped={setClipped}
                onMore={() => setMore(true)}
                action={
                  <span className="flex flex-wrap items-center gap-2">
                    {chosen && chosen.ref !== preview.ref && (
                      <Button variant="quiet" onClick={() => setBrowsing(false)}>
                        {t("Keep {name}", { name: txName(chosen) })}
                      </Button>
                    )}
                    <Button
                      variant="primary"
                      onClick={() => {
                        onChoose(preview.ref);
                        setBrowsing(false);
                      }}
                    >
                      {chooseLabel(txName(preview))}
                    </Button>
                  </span>
                }
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-2.5">
              {clipped && (
                <Button size="sm" onClick={() => setMore(true)}>
                  <BookOpen /> {t("More about {name}", { name: txName(preview) })}
                </Button>
              )}
              <Button size="sm" onClick={() => setReading(true)}>
                <ScrollText /> {t("All the rules")}
              </Button>
              <span className="ml-auto text-sm text-ink-soft">{t("You can change this later.")}</span>
            </div>
            <Dialog open={more} onOpenChange={setMore}>
              <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
                <DialogTitle className="sr-only">{txName(preview)}</DialogTitle>
                <DialogDescription className="sr-only">{t("More about {name}", { name: txName(preview) })}</DialogDescription>
                <EntityBrief e={preview} registry={registry} />
              </DialogContent>
            </Dialog>
            <Dialog open={reading} onOpenChange={setReading}>
              <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
                <DialogTitle className="font-serif text-2xl">{txName(preview)}</DialogTitle>
                <DialogDescription className="sr-only">{t("All the rules")}</DialogDescription>
                <EntityDetail e={preview} registry={registry} compact />
              </DialogContent>
            </Dialog>
          </>
        )}
      </div>
    </div>
  );
}
