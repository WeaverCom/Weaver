/**
 * Look something up without leaving the screen: a button that opens a search over the compendium, narrowed to the
 * kinds that matter where it sits (conditions and rules in a fight, spells at the table...). Choosing a result
 * reads its full entry in the same dialog.
 */
import { useMemo, useState, type ReactNode } from "react";
import { BookOpen } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { ContentRegistry, IndexedEntity } from "../core/registry";
import type { EntityKind } from "../core/schema";
import { findEntries } from "./CommandPalette";
import { blurb, EntityDetail, KIND_NAMES } from "./EntityDetail";
import { Button, cx, inputClass, usePaged } from "./kit";
import { t } from "@/i18n";
import { txName } from "@/i18n/content";

/** What each screen usually needs to look up. */
export const LOOKUP_KINDS = {
  combat: ["condition", "rule", "creature", "spell", "item", "optional-feature", "feat"],
  play: ["rule", "condition", "spell", "item", "feat", "optional-feature"],
  table: ["rule", "condition", "creature", "spell", "item", "language", "table", "lore"],
} satisfies Record<string, EntityKind[]>;

export interface LookupAction {
  label: string;
  run: () => void;
}

interface PanelProps {
  registry: ContentRegistry;
  kinds: EntityKind[];
  /** Buttons to show on a result, e.g. "Add to the fight". Reading is always offered. */
  actionsFor?: (e: IndexedEntity) => LookupAction[];
  /** Called after an action ran (e.g. to clear the search). */
  onDone?: () => void;
  autoFocus?: boolean;
}

/** Search box, kind chips and results; each result can be read in full or acted on. */
export function LookupPanel({ registry, kinds, actionsFor, onDone, autoFocus }: PanelProps) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<EntityKind | "all">("all");
  const [reading, setReading] = useState<IndexedEntity | null>(null);
  const q = query.trim();
  const found = useMemo(() => findEntries(registry, q, 40, kind === "all" ? kinds : [kind]), [registry, q, kind, kinds]);
  const { shown: results, pager } = usePaged(found, 6, { key: `${q}|${kind}` });
  const present = useMemo(() => kinds.filter((k) => registry.all(k).length > 0), [registry, kinds]);
  return (
    <div className="flex flex-col gap-3">
      <input autoFocus={autoFocus} className={inputClass} aria-label={t("Search the compendium")} placeholder={t("Search the compendium…")} value={query} onChange={(e) => setQuery(e.target.value)} />
      <div role="group" aria-label={t("Kind")} className="flex flex-wrap gap-1.5">
        {(["all", ...present] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={cx("rounded-md border px-2.5 py-0.5 text-sm font-medium", kind === k ? "border-indigo bg-indigo text-on-indigo" : "border-line hover:bg-sunken")}
          >
            {k === "all" ? t("Everything") : t(KIND_NAMES[k])}
          </button>
        ))}
      </div>
      {q.length < 2 ? (
        <p className="text-sm text-ink-soft">{t("Type at least two letters.")}</p>
      ) : results.length === 0 ? (
        <p className="text-sm text-ink-soft">{t("Nothing in your packs is called “{query}”.", { query: q })}</p>
      ) : (
        <ul aria-label={t("Results")} className="divide-y divide-line rounded-md border border-line">
          {results.map((e) => (
            <li key={e.ref} className="flex flex-wrap items-center gap-2 px-3 py-1.5">
              <button type="button" className="flex min-w-0 flex-1 flex-col text-left hover:text-indigo" onClick={() => setReading(e)}>
                <span className="font-medium">
                  {txName(e)}{" "}
                  <span className="text-xs font-normal text-ink-soft">
                    {t(KIND_NAMES[e.kind])}, {registry.packName(e.packId)}
                  </span>
                </span>
                <span className="line-clamp-2 text-sm text-ink-soft" title={blurb(e)}>
                  {blurb(e)}
                </span>
              </button>
              <span className="flex flex-wrap gap-1.5">
                {actionsFor?.(e).map((a) => (
                  <Button
                    key={a.label}
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      a.run();
                      onDone?.();
                    }}
                  >
                    {a.label}
                  </Button>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
      {q.length >= 2 && pager}
      <Dialog open={!!reading} onOpenChange={(o) => !o && setReading(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogTitle className="sr-only">{reading && txName(reading)}</DialogTitle>
          <DialogDescription className="sr-only">{t("Rules text from {source}.", { source: reading ? registry.packName(reading.packId) : "" })}</DialogDescription>
          {reading && <EntityDetail e={reading} registry={registry} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface Props {
  registry: ContentRegistry;
  kinds: EntityKind[];
  label?: ReactNode;
  className?: string;
  actionsFor?: PanelProps["actionsFor"];
}

export function LookupButton({ registry, kinds, label, className, actionsFor }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" className={className} onClick={() => setOpen(true)}>
        <BookOpen aria-hidden /> {label ?? <span className="max-sm:sr-only">{t("Look something up")}</span>}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogTitle className="font-serif text-2xl font-bold">{t("Look something up")}</DialogTitle>
          <DialogDescription className="text-ink-soft">{t("Search the compendium for rules, conditions, creatures and more.")}</DialogDescription>
          <LookupPanel registry={registry} kinds={kinds} actionsFor={actionsFor} autoFocus />
        </DialogContent>
      </Dialog>
    </>
  );
}
