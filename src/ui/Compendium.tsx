import { useMemo, useState, type ReactNode } from "react";
import { Creature } from "./Creature";
import { FestiveScene } from "./festive/FestiveScene";
import { campaignLook } from "./panels";
import type { ContentRegistry, IndexedEntity as Entity } from "../core/registry";
import type { EntityKind } from "../core/schema";
import type { Campaign } from "../core/campaign";
import { addCombatant } from "../core/campaignTools";
import { creatureToCombatant, creatureToNpc, entityCopy, entityToHandout, itemToStash } from "../core/bridge";
import type { Pack } from "../core/schema";
import type { StoredPack } from "../storage/db";
import { toast } from "sonner";
import { SaveToPack, UseInCampaign } from "./Bridge";
import { blurb, EntityDetail, summary } from "./EntityDetail";
import { Button, cx, inputClass, SelectBox, usePaged } from "./kit";
import { ScrollText } from "lucide-react";
import { Rollable } from "./rollable";
import { spellsOfClass } from "../core/spellUsers";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useWide } from "@/hooks/use-media";
import { msg, t, tn } from "@/i18n";
import { PageTitle } from "./Embroidery";
import { txName } from "@/i18n/content";

interface Props {
  registry: ContentRegistry;
  /** Optional control to switch rules edition, shown with the filters. */
  rulesetPicker?: ReactNode;
  /** The rules edition being browsed. */
  ruleset?: string;
  /** All packs, to find the player's own. */
  packs?: StoredPack[];
  /** Campaigns the player runs (same edition), to send entries to. */
  campaigns?: Campaign[];
  onSaveCampaign?: (c: Campaign) => Promise<void>;
  onSavePack?: (pack: Pack) => Promise<void>;
}

const KINDS: [EntityKind | "all", string][] = [
  ["all", msg("Everything")],
  ["class", msg("Classes")],
  ["subclass", msg("Subclasses")],
  ["species", msg("Species")],
  ["background", msg("Backgrounds")],
  ["feat", msg("Feats")],
  ["optional-feature", msg("Class options")],
  ["spell", msg("Spells")],
  ["item", msg("Items")],
  ["creature", msg("Creatures")],
  ["condition", msg("Conditions")],
  ["language", msg("Languages")],
  ["rule", msg("Rules")],
  ["table", msg("Random tables")],
  ["system", msg("Game systems")],
];
/** Results shown at once; the rest are a page away. */
const PER_PAGE = 12;

/** Items sold in bonus tiers ("+1 Shield", "+2 Shield"...) share one row with a tier picker. */
const TIER = /^\+(\d+)\s+(.+)$/;
const baseName = (name: string) => TIER.exec(name)?.[2] ?? name;
interface Row {
  base: string;
  /** One entry, or every tier of a tiered item from the same pack, lowest first. */
  tiers: Entity[];
}

/** How well a name matches the search: exact first, then names that start with it, then a word that does, then the rest. */
function rank(name: string, q: string): number {
  const n = name.toLowerCase();
  if (!q) return 0;
  return n === q ? 0 : n.startsWith(q) ? 1 : n.includes(` ${q}`) ? 2 : n.includes(q) ? 3 : 4;
}

function groupTiers(entries: Entity[], q = ""): Row[] {
  const rows = new Map<string, Row>();
  for (const e of entries) {
    const m = TIER.exec(e.name);
    const key = m ? `${e.packId}|${e.kind}|${m[2]}` : e.ref;
    const row = rows.get(key);
    if (row) row.tiers.push(e);
    else rows.set(key, { base: m ? m[2] : e.name, tiers: [e] });
  }
  for (const row of rows.values()) row.tiers.sort((a, b) => Number(TIER.exec(a.name)?.[1] ?? 0) - Number(TIER.exec(b.name)?.[1] ?? 0));
  return [...rows.values()].sort((a, b) => rank(a.base, q) - rank(b.base, q) || a.base.localeCompare(b.base));
}

/** What a list of this kind can be narrowed by: a spell's level, a creature's challenge rating. */
const gradeOf = (e: Entity): string | undefined => (e.kind === "spell" ? String((e as Entity<"spell">).level) : e.kind === "creature" ? (e as Entity<"creature">).cr : undefined);
/** "1/4" as a number, to sort by. */
const gradeValue = (g: string) => {
  const [a, b] = g.split("/").map(Number);
  return b ? a / b : a;
};

/** Browse and read everything in the enabled packs. */
export function Compendium({ registry, rulesetPicker, ruleset, packs = [], campaigns = [], onSaveCampaign, onSavePack }: Props) {
  const [kind, setKind] = useState<EntityKind | "all">("all");
  const [query, setQuery] = useState("");
  const [pack, setPack] = useState("all");
  /** Spells only: show those one class can use. */
  const [cls, setCls] = useState("all");
  /** Spells of one level, creatures of one challenge rating. */
  const [grade, setGrade] = useState("all");
  const [selected, setSelected] = useState<string | null>(null);
  const wide = useWide();

  /** Classes that can use any spell, with the spells each can use (from the packs' lists and grants). */
  const casters = useMemo(
    () =>
      registry
        .all("class")
        .map((c) => ({ ref: c.ref, name: txName(c), spells: spellsOfClass(c.ref, registry) }))
        .filter((c) => c.spells.size > 0)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [registry],
  );
  const classSpells = kind === "spell" && cls !== "all" ? casters.find((c) => c.ref === cls)?.spells : undefined;
  const grades = useMemo(
    () => (kind === "spell" || kind === "creature" ? [...new Set(registry.all(kind).flatMap((e) => gradeOf(e as Entity) ?? []))].sort((a, b) => gradeValue(a) - gradeValue(b)) : []),
    [registry, kind],
  );
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groupTiers(
      registry
        .search(q, kind === "all" ? undefined : kind, 20000)
        .filter((e) => e.kind !== "lore" && (pack === "all" || e.packId === pack) && (!classSpells || classSpells.has(e.ref)) && (grade === "all" || gradeOf(e) === grade)),
      q,
    );
  }, [registry, query, kind, pack, classSpells, grade]);
  // A new search or filter starts on the first page; picking something (from a link) turns to its page.
  const { shown: results, pager } = usePaged(matches, PER_PAGE, {
    key: `${query}|${kind}|${pack}|${cls}|${grade}`,
    selected: selected ? matches.findIndex((r) => r.tiers.some((x) => x.ref === selected)) : undefined,
  });
  const entity = selected ? registry.get(selected) : undefined;
  const tiers = entity ? matches.find((r) => r.tiers.some((x) => x.ref === entity.ref))?.tiers : undefined;
  const detail = entity && (
    <>
      {tiers && tiers.length > 1 && (
        <div role="group" aria-label={t("Bonus")} className="mb-3 flex flex-wrap gap-1.5">
          {tiers.map((x) => (
            <button
              key={x.ref}
              type="button"
              onClick={() => setSelected(x.ref)}
              aria-pressed={x.ref === entity.ref}
              className={cx("rounded-md border px-2.5 py-0.5 text-sm font-medium", x.ref === entity.ref ? "border-indigo bg-indigo text-on-indigo" : "border-line hover:bg-sunken")}
            >
              {`+${TIER.exec(x.name)?.[1]}`}
            </button>
          ))}
        </div>
      )}
      {(onSavePack || (onSaveCampaign && campaigns.length > 0)) && entity.kind !== "lore" && (
        <div className="no-print mb-3 flex flex-wrap gap-2">
          {onSaveCampaign && (
            <UseInCampaign
              campaigns={campaigns}
              actionsFor={(cid) => {
                const k = campaigns.find((x) => x.id === cid)!;
                const done = (next: Campaign, message: string) => void onSaveCampaign(next).then(() => toast.success(message));
                const out = [] as { label: string; run: () => void }[];
                if (entity.kind === "creature") {
                  out.push({
                    label: t("Add as an NPC in the world"),
                    run: () => done(creatureToNpc(k, entity as never).campaign, t("Added {name} to the world of {campaign}.", { name: entity.name, campaign: k.name })),
                  });
                  out.push({ label: t("Add to the fight"), run: () => done(addCombatant(k, creatureToCombatant(entity as never)), t("Added {name} to the fight.", { name: entity.name })) });
                }
                if (entity.kind === "item") out.push({ label: t("Add to the loot"), run: () => done(itemToStash(k, entity as never), t("Added {name} to the loot.", { name: entity.name })) });
                out.push({ label: t("Share as a handout"), run: () => done(entityToHandout(k, entity), t("Made a handout of {name}.", { name: entity.name })) });
                return out;
              }}
            />
          )}
          {onSavePack && ruleset && <SaveToPack packs={packs} ruleset={ruleset} make={() => entityCopy(entity)} onSavePack={onSavePack} label={t("Save a copy to my pack")} />}
        </div>
      )}
      {entity.kind === "class" && casters.some((c) => c.ref === entity.ref) && (
        <Button
          size="sm"
          className="no-print mb-3"
          onClick={() => {
            setKind("spell");
            setGrade("all");
            setCls(entity.ref);
            setQuery("");
            setSelected(null);
          }}
        >
          <ScrollText /> {t("See the spells it can use")}
        </Button>
      )}
      <Rollable key={entity.ref} label={entity.name}>
        <EntityDetail e={entity} registry={registry} />
      </Rollable>
    </>
  );

  return (
    <div className="flex flex-col gap-4 md:h-full md:min-h-0">
      <header className="selvedge">
        <PageTitle>{t("Compendium")}</PageTitle>
      </header>
      {/* Below the title, only this part scrolls; the page itself stays put. */}
      <div className="relative flex flex-col gap-4 md:-mx-1 md:min-h-0 md:flex-1 md:overflow-y-auto md:px-1 md:pb-4">
        <div className="flex flex-wrap gap-2">
          <input
            className={cx(inputClass, "min-w-[min(14rem,100%)] flex-1")}
            aria-label={t("Search the compendium")}
            placeholder={t("Search by name…")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <SelectBox
            className="w-auto"
            aria-label={t("Kind")}
            value={kind}
            onValueChange={(v) => {
              setKind(v as EntityKind | "all");
              setGrade("all");
            }}
            options={KINDS.map(([k, label]) => ({ value: k, label: t(label) }))}
          />
          <SelectBox
            className="w-auto max-w-[18rem]"
            aria-label={t("Book")}
            value={pack}
            onValueChange={setPack}
            options={[{ value: "all", label: t("All books") }, ...[...registry.manifests()].sort((a, b) => a.name.localeCompare(b.name)).map((m) => ({ value: m.id, label: m.name }))]}
          />
          {kind === "spell" && casters.length > 0 && (
            <SelectBox
              className="w-auto"
              aria-label={t("Class")}
              value={cls}
              onValueChange={setCls}
              options={[
                { value: "all", label: t("Any class") },
                ...casters.map((c) => {
                  const e = registry.get(c.ref);
                  return { value: c.ref, label: e ? txName(e) : c.name };
                }),
              ]}
            />
          )}
          {grades.length > 1 && (
            <SelectBox
              className="w-auto"
              aria-label={kind === "spell" ? t("Level") : t("Challenge rating")}
              value={grade}
              onValueChange={setGrade}
              options={[
                { value: "all", label: kind === "spell" ? t("Any level") : t("Any challenge") },
                ...grades.map((g) => ({ value: g, label: kind === "creature" ? t("Challenge {n}", { n: g }) : g === "0" ? t("Cantrip") : t("Level {n}", { n: g }) })),
              ]}
            />
          )}
          {rulesetPicker}
        </div>
        <div className="grid gap-4 lg:grid-cols-[minmax(16rem,22rem)_1fr]">
          <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
            <p className="border-b border-line px-3 py-1.5 text-sm text-ink-soft">{matches.length === 0 ? t("Nothing matches.") : tn(matches.length, "{n} entry", "{n} entries")}</p>
            <ul aria-label={t("Results")} className="py-1">
              {results.map(({ tiers: [e, ...more], base }) => {
                const current = selected !== null && [e, ...more].some((x) => x.ref === selected);
                return (
                  <li key={e.ref}>
                    <button
                      type="button"
                      onClick={() => setSelected(e.ref)}
                      aria-current={current ? "true" : undefined}
                      className={cx("flex w-full flex-col px-3 py-1 text-left", current ? "bg-indigo-wash" : "hover:bg-sunken")}
                    >
                      <span className={cx("font-medium", current && "text-indigo")}>{more.length ? baseName(txName(e)) || base : txName(e)}</span>
                      {/* Without a text of its own (most creatures), the blurb is the line below. */}
                      {blurb(e) !== summary(e) && (
                        <span className="line-clamp-2 text-sm leading-snug text-ink" title={blurb(e)}>
                          {blurb(e)}
                        </span>
                      )}
                      <span className="truncate text-xs text-ink-soft">
                        {more.length ? `${[e, ...more].map((x) => `+${TIER.exec(x.name)?.[1]}`).join(", ")}: ` : ""}
                        {summary(e)}, {registry.packName(e.packId)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {pager}
          </div>
          {wide && !detail ? (
            // Keyed: were the two one element, an opened entry would start in the panel's colours.
            <div key="none" {...campaignLook({ id: "compendium" })} className="panel sticky top-0 isolate flex h-[calc(100dvh-13.5rem)] min-h-72 min-w-0 flex-col p-8">
              <FestiveScene on="cloth" className="absolute inset-0 -z-10" />
              <Creature name="lion" className="min-h-0 w-full flex-1" />
              <p className="mt-6 font-serif text-3xl font-bold">{t("Choose an entry on the left to read it here.")}</p>
            </div>
          ) : wide ? (
            <div key="entry" className="min-w-0 stitched rounded-xl border border-line bg-surface p-5 shadow-xs">
              {detail}
            </div>
          ) : (
            <Sheet open={!!entity} onOpenChange={(o) => !o && setSelected(null)}>
              <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto rounded-t-xl p-5 pt-8">
                <SheetTitle className="sr-only">{entity && txName(entity)}</SheetTitle>
                <SheetDescription className="sr-only">{t("Rules text")}</SheetDescription>
                {detail}
              </SheetContent>
            </Sheet>
          )}
        </div>
      </div>
    </div>
  );
}
