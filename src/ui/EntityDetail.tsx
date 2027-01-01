/**
 * What an entry is and what it gives, for any kind of content. Used by the Compendium and by the
 * builder's pickers, so a player can read an option before taking it.
 */
import { findSystem } from "../core/system";
import type { ReactNode } from "react";
import { abilityModifier } from "../core/character";
import { ABILITY_NAMES } from "../core/abilities";
import { LEGENDARY } from "../core/foeUses";
import type { ContentRegistry, IndexedEntity } from "../core/registry";
import type { Ability, EntityKind } from "../core/schema";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { spellUses, type SpellUser, type SpellUses } from "../core/spellUsers";
import { Languages } from "lucide-react";
import { FlagButton } from "./flags";
import { isFullyTranslated, isTranslated, tx } from "@/i18n/content";
import { Badge, Clamp, cx, fmtMod, RulesText, spellLevelName } from "./kit";
import { Term } from "./rules";
import { masteryRule } from "../core/masteries";
import { list, msg, t } from "@/i18n";
import { categoryName, describeLanguages } from "./languageName";
import { BonusRoll, RollText } from "./rollable";
import { TableRows, tableCategory } from "./TableRows";
import { FoeUsePips } from "./foeUses";

export const KIND_NAMES: Record<EntityKind, string> = {
  class: msg("Class"),
  subclass: msg("Subclass"),
  species: msg("Species"),
  background: msg("Background"),
  feat: msg("Feat"),
  "optional-feature": msg("Class option"),
  spell: msg("Spell"),
  item: msg("Item"),
  creature: msg("Creature"),
  condition: msg("Condition"),
  language: msg("Language"),
  rule: msg("Rule"),
  table: msg("Random table"),
  lore: msg("Lore"),
  system: msg("Game system"),
  adventure: msg("Adventure"),
};

/** Abilities by name, joined the way the language does it ("Strength, Dexterity and Wisdom"; "Strength or Dexterity"). */
const abilityList = (abilities: Ability[], type: "conjunction" | "disjunction" = "conjunction") =>
  list(
    abilities.map((a) => t(ABILITY_NAMES[a])),
    type,
  );
const sizes = (s: string[]) =>
  list(
    s.map((x) => t(x[0].toUpperCase() + x.slice(1))),
    "disjunction",
  );

/** One-line summary for lists: what kind of thing it is, at a glance. */
export function summary(e: IndexedEntity): string {
  switch (e.kind) {
    case "spell":
      return `${spellLevelName(e.level)} ${t(e.school)}`.trim();
    case "creature":
      return t("Challenge {cr} {type}", { cr: e.cr, type: t(e.creatureType) });
    case "item":
      return t(e.itemType) + (e.rarity !== "none" ? `, ${t(e.rarity)}` : "");
    case "feat":
      return e.category ? t("{category} feat", { category: t(e.category) }) : t("Feat");
    case "class":
      return t("d{die} hit die, {abilities}", { die: e.hitDie, abilities: abilityList(e.primaryAbilities, "disjunction") });
    case "language":
      return e.speakers ? t("Spoken by {who}", { who: e.speakers }) : t("{group} language", { group: categoryName(e.category) });
    case "table":
      return t("{category} table", { category: tableCategory(e.category) });
    case "species":
      return t("{size}, speed {n} ft", { size: sizes(e.size), n: e.speed });
    default:
      return t(KIND_NAMES[e.kind]);
  }
}

/** The first sentence of a text, cut at a word boundary when it's long. */
export function firstSentence(text: string, max = 170): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const m = flat.match(/^(.{20,}?[.!?])(?:\s|$)/);
  const sentence = m ? m[1] : flat;
  return sentence.length > max ? `${sentence.slice(0, max).replace(/\s+\S*$/, "")}…` : sentence;
}

const STUB = /^(creature type|primary ability|size|you gain the following benefits?)\b[^.]*\.?$/i;

/** The first real line of a text: skips stub lines ("Creature type: Humanoid.") and markup. */
function firstLine(text: string | undefined): string | undefined {
  return (text ?? "")
    .split("\n")
    .map((l) => l.replace(/\*\*/g, "").trim())
    .find((l) => l.length > 0 && !STUB.test(l));
}

/** Descriptive text for an entry: a book's lore (from a lore entry), else its own description when it reads as lore. */
export function loreOf(e: IndexedEntity, registry?: ContentRegistry, translate = true): string | undefined {
  const lore = registry?.loreOf(e.ref)[0];
  const fromPack = lore && (translate ? tx(lore) : lore).description;
  if (fromPack) return fromPack;
  if (!["species", "class", "subclass", "background"].includes(e.kind)) return undefined;
  return firstLine(e.description) ? e.description : undefined;
}

/**
 * One line that says what an entry is, to compare options without opening them: its beginner
 * summary, else the first sentence of its lore or description, else a line built from its data.
 */
export function blurb(entry: IndexedEntity, registry?: ContentRegistry, translate = true): string {
  const e = translate ? tx(entry) : entry;
  if (e.summary) return e.summary;
  const lore = registry?.loreOf(entry.ref)[0];
  const line = firstLine(lore && (translate ? tx(lore) : lore).description) ?? firstLine(e.description);
  if (line) return firstSentence(line);
  switch (e.kind) {
    case "species":
      return e.traits.length ? t("Traits: {list}.", { list: e.traits.map((x) => x.name).join(", ") }) : summary(e);
    case "background":
      return (
        [
          e.skillProficiencies.length && t("Skills: {list}", { list: list(e.skillProficiencies.map((s) => t(s))) }),
          e.toolProficiencies.length && t("Tools: {list}", { list: e.toolProficiencies.join(", ") }),
        ]
          .filter(Boolean)
          .join(". ") || summary(e)
      );
    case "class":
    case "subclass":
      return e.features.length
        ? t("Features: {list}", {
            list: `${e.features
              .slice(0, 5)
              .map((f) => f.name)
              .join(", ")}${e.features.length > 5 ? "…" : ""}`,
          })
        : summary(e);
    default:
      return summary(e);
  }
}

const TOUGHNESS: Record<number, string> = { 6: msg("Low"), 8: msg("Moderate"), 10: msg("High"), 12: msg("Very high") };

/**
 * The short version for choosing: the summary, a few plain facts, the key traits or early features
 * by name with their first sentence, and the lore. Everything else is one click away.
 */
/**
 * `fit`: for a panel of its own height that never scrolls: it shows what fits whole (the name and `action`,
 * e.g. Choose, always), leaves out what doesn't (never half a line), and tells `onClipped` so the panel can
 * offer the rest in a pop-up. It follows the panel's size: a taller window shows more. Whatever is left out
 * says so: a trait cut short ends in "more", and a line at the bottom names what didn't fit; both call `onMore`.
 */
export function EntityBrief({
  e: entry,
  registry,
  fit,
  action,
  onClipped,
  onMore,
}: {
  e: IndexedEntity;
  registry: ContentRegistry;
  fit?: boolean;
  action?: ReactNode;
  onClipped?: (clipped: boolean) => void;
  /** Opens the whole overview (the pop-up behind "More about"). */
  onMore?: () => void;
}) {
  const [original, setOriginal] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const moreLine = useRef<HTMLParagraphElement>(null);
  /** Parts of the overview from this one on don't fit (in reading order). */
  const [cut, setCut] = useState<number | null>(null);
  /** Names of the traits or features past the cut, for the line that says what's left out. */
  const [hidden, setHidden] = useState<string[]>([]);
  /** Too little room even for the line that says something's left out: the panel's own "More about" says it. */
  const [cramped, setCramped] = useState(false);
  const clippedRef = useRef(onClipped);
  clippedRef.current = onClipped;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new entry (or the original text) changes what fits, so measure again
  useLayoutEffect(() => {
    const box = body.current;
    if (!fit || !box) return;
    const measure = () => {
      const parts = [...box.querySelectorAll<HTMLElement>("[data-fit]")];
      const over = (room: number) => parts.findIndex((el) => el.offsetTop + el.offsetHeight > room);
      // When something doesn't fit, the line saying so takes room at the bottom too.
      let at = over(box.clientHeight);
      if (at >= 0) at = over(box.clientHeight - (moreLine.current?.offsetHeight || 32));
      // A heading with nothing of its own under it goes too.
      while (at > 0 && parts[at - 1].dataset.fit === "head") at--;
      const next = at < 0 ? null : at;
      setCut(next);
      setCramped(box.clientHeight < (moreLine.current?.offsetHeight || 32) + 8);
      setHidden(next === null ? [] : parts.slice(next).flatMap((el) => (el.dataset.name ? [el.dataset.name] : [])));
      clippedRef.current?.(next !== null);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => ro.disconnect();
  }, [fit, entry, original]);
  /** Props for one part: hidden (still taking its place, so measuring stays steady) once past the cut. */
  let part = 0;
  const fitPart = (head?: boolean, name?: string) => {
    const i = part++;
    return fit ? { "data-fit": head ? "head" : "part", ...(name ? { "data-name": name } : {}), style: cut !== null && i >= cut ? { visibility: "hidden" as const } : undefined } : {};
  };
  const e = original ? entry : tx(entry);
  const lore = loreOf(entry, registry, !original);
  const name = (x: IndexedEntity) => (original ? x.name : tx(x).name);
  const facts: [string, string][] = [];
  /** `full`: the whole text, when the overview shows only its start. */
  const points: { name: string; text: string; full?: string }[] = [];
  /** More of an option's own text, after its first sentence. */
  let rest = "";
  const first = (text: string) => firstSentence(firstLine(text) ?? text, 150);
  const point = (name: string, description: string) => {
    const text = first(description);
    const whole = description.replace(/\s+/g, " ").trim();
    points.push({ name, text, ...(text.replace(/…$/, "").length < whole.length - 1 ? { full: description } : {}) });
  };
  if (e.kind === "species") {
    facts.push([t("Size"), sizes(e.size)], [t("Speed"), t("{n} ft", { n: e.speed })]);
    for (const trait of e.traits) point(trait.name, trait.description);
  } else if (e.kind === "class") {
    facts.push(
      [t("Toughness"), t("{level} (d{die} hit die)", { level: t(TOUGHNESS[e.hitDie] ?? "Moderate"), die: e.hitDie })],
      [t("Main ability"), abilityList(e.primaryAbilities, "disjunction")],
      [t("Magic"), e.spellcastingAbility ? t("Yes, using {ability}", { ability: t(ABILITY_NAMES[e.spellcastingAbility]) }) : t("No spells")],
      [t("Armor"), e.proficiencies.armor.join(", ") || t("None")],
    );
    for (const f of e.features.filter((f) => f.level <= 3)) point(t("{name} (level {n})", { name: f.name, n: f.level }), f.description);
  } else if (e.kind === "subclass") {
    if (e.playstyle?.roles.length) facts.push([t("Role"), e.playstyle.roles.join(", ")]);
    for (const f of [...e.features].sort((a, b) => a.level - b.level).slice(0, 4)) point(t("{name} (level {n})", { name: f.name, n: f.level }), f.description);
  } else if (e.kind === "background") {
    const feat = e.featRef ? registry.get(e.featRef.includes(":") ? e.featRef : `${e.packId}:${e.featRef}`) : undefined;
    if (e.abilityOptions.length) facts.push([t("Raises"), abilityList(e.abilityOptions)]);
    if (e.skillProficiencies.length) facts.push([t("Skills"), list(e.skillProficiencies.map((s) => t(s)))]);
    if (e.toolProficiencies.length) facts.push([t("Tool"), e.toolProficiencies.join(", ")]);
    const spoken = describeLanguages(e.languages, registry);
    if (spoken) facts.push([t("Languages"), spoken]);
    if (feat) {
      facts.push([t("Starting feat"), `${name(feat)}${e.featNote ? ` (${e.featNote})` : ""}`]);
      points.push({ name: name(feat), text: blurb(feat, registry, !original) });
    }
  } else if (e.kind === "item") {
    if (e.damage) facts.push([t("Damage"), e.damage]);
    if (e.properties.length) facts.push([t("Properties"), e.properties.join(", ")]);
    if (e.weapon?.range) facts.push([t("Range"), e.weapon.range]);
    const rule = e.mastery ? masteryRule(e.mastery, registry) : undefined;
    if (rule) point(name(rule), rule.description);
    else if (e.mastery) facts.push([t("Mastery"), e.mastery]);
  } else if (e.kind === "language") {
    facts.push([t("Kind"), categoryName(e.category)]);
    if (e.speakers) facts.push([t("Typical speakers"), e.speakers]);
    if (e.script) facts.push([t("Script"), e.script]);
  } else if (e.kind === "spell") {
    facts.push([t("Spell level"), `${spellLevelName(e.level)}, ${t(e.school)}`]);
    if (e.castingTime) facts.push([t("Casting time"), [e.castingTime, e.ritual && t("ritual")].filter(Boolean).join(", ")]);
    if (e.range) facts.push([t("Range"), e.range]);
    if (e.components.length) facts.push([t("Components"), e.components.join(", ")]);
    if (e.duration) facts.push([t("Duration"), [e.duration, e.concentration && t("concentration")].filter(Boolean).join(", ")]);
  } else if (e.kind === "feat" && findSystem(registry, registry.rulesetOf(e.packId) ?? "")) {
    // An option of a game with its own system is short: all of it is read here, and what can be built on it.
    const start = blurb(entry, registry, !original);
    if (!e.summary && e.description.startsWith(start)) rest = e.description.slice(start.length).trim();
    const has = new RegExp(`@has_${e.id.replace(/-/g, "_")}(?!\\w)`);
    for (const f of registry.all("feat"))
      if (f.packId === entry.packId && f.systemRequires && has.test(f.systemRequires)) {
        const its = original ? f : tx(f);
        // "Shield: the wall" is only "The wall" under Shield.
        point(
          its.name.replace(`${e.name}: `, "").replace(/^./, (x) => x.toUpperCase()),
          its.description,
        );
      }
  }
  return (
    <article className={cx("flex min-w-0 flex-col gap-4", fit && "min-h-0 flex-1")}>
      <header className={cx("flex flex-wrap items-start gap-x-4 gap-y-2", fit && "shrink-0 px-5 pt-5")}>
        {/* Wide enough for the name; when the panel is narrow, the action wraps under it instead of covering it. */}
        <div className="min-w-[min(100%,14rem)] flex-1">
          <h3 className="font-serif text-3xl leading-tight font-bold">{e.name}</h3>
          <p className="mt-1 text-sm text-ink-soft">{registry.packName(e.packId)}</p>
          <TranslationNote entry={entry} original={original} onToggle={() => setOriginal(!original)} />
        </div>
        {action}
      </header>
      <div ref={body} className={cx("flex flex-col gap-4", fit && "relative min-h-0 flex-1 overflow-hidden px-5")}>
        <p {...fitPart()} className="max-w-[60ch] font-serif text-xl leading-snug">
          {blurb(entry, registry, !original)}
        </p>
        {rest && (
          <p {...fitPart()} className="max-w-[65ch] whitespace-pre-line">
            {rest}
          </p>
        )}
        {facts.length > 0 && (
          <dl {...fitPart()} className="flex flex-wrap gap-x-6 gap-y-2">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-ink-soft">{k}</dt>
                <dd className="font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        {points.length > 0 && (
          <div>
            <h4 {...fitPart(true)} className="mb-1 text-sm font-bold text-ink-soft">
              {e.kind === "species"
                ? t("What you get")
                : e.kind === "background"
                  ? t("Your feat")
                  : e.kind === "item"
                    ? t("Weapon mastery")
                    : e.kind === "feat"
                      ? t("What it leads to")
                      : t("First features")}
            </h4>
            <ul className="flex flex-col gap-2">
              {points.map((p) => (
                <li key={p.name} {...fitPart(false, p.name)} className="max-w-[65ch]">
                  <span className="font-bold">{p.name}.</span>{" "}
                  {p.full && !fit ? (
                    <Clamp className="mt-0.5 text-ink-soft" text={p.full} lines={3} />
                  ) : (
                    <span className="text-ink-soft">
                      {p.text}
                      {p.full && onMore && (
                        <>
                          {" "}
                          <button type="button" onClick={onMore} className="text-sm font-medium text-indigo hover:underline" aria-label={t("Read all of {name}", { name: p.name })}>
                            {t("more")}
                          </button>
                        </>
                      )}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {lore && (
          <div>
            <h4 {...fitPart(true)} className="mb-1 text-sm font-bold text-ink-soft">
              {t("About")}
            </h4>
            {fit ? (
              <p {...fitPart(false, t("About"))} className="line-clamp-4 max-w-[65ch] text-[0.95rem] whitespace-pre-line">
                {lore}
              </p>
            ) : (
              <Clamp text={lore} lines={4} />
            )}
          </div>
        )}
        {fit && (
          // Always drawn (so its height is known), shown only when something is left out.
          <p
            ref={moreLine}
            aria-hidden={cut === null || cramped}
            className={cx("absolute inset-x-0 bottom-0 flex items-baseline gap-2 border-t border-line bg-surface px-5 pt-1.5 pb-1 text-sm text-ink-soft", (cut === null || cramped) && "invisible")}
          >
            <span className="min-w-0 truncate" title={hidden.join(", ")}>
              {hidden.length ? t("Also: {names}.", { names: hidden.join(", ") }) : t("There's more.")}
            </span>
            {onMore && (
              <button type="button" onClick={onMore} className="shrink-0 font-medium text-indigo hover:underline">
                {t("Show all")}
              </button>
            )}
          </p>
        )}
      </div>
    </article>
  );
}

/** Says a text is an unofficial translation, with a button to read the pack's original. */
function TranslationNote({ entry, original, onToggle }: { entry: IndexedEntity; original: boolean; onToggle: () => void }) {
  if (!isTranslated(entry)) return null;
  return (
    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-soft">
      <Languages aria-hidden className="size-3.5 text-gold" />
      {original
        ? t("Showing the original text.")
        : isFullyTranslated(entry)
          ? t("Unofficial translation: it may contain mistakes.")
          : t("Name and summary translated (unofficial). The rules text is in the pack's language.")}
      <button type="button" onClick={onToggle} className="font-medium text-indigo hover:underline">
        {original ? t("Show translation") : t("Show original")}
      </button>
    </p>
  );
}

/** A compact fact table: label on the left, value on the right. Empty values are skipped. */
function Facts({ rows }: { rows: [string, ReactNode][] }) {
  const shown = rows.filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== false);
  if (shown.length === 0) return null;
  return (
    <dl className="my-3 flex flex-col gap-y-1 border-y border-line py-2 text-sm">
      {shown.map(([k, v]) => (
        // Side by side; where there's no room for both (a small phone, large text), the fact goes under its name.
        <div key={k} className="flex flex-wrap gap-x-4">
          <dt className="basis-32 font-medium text-ink-soft">{k}</dt>
          <dd className="min-w-0 max-w-[72ch] flex-1 basis-40">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Features or traits in level order, each with its rules text shown (long ones open with "Read more"). */
function FeatureList({ title, items }: { title: string; items: { name: string; description: string; level?: number }[] }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-5">
      <h4 className="mb-1 font-serif text-lg font-bold">{title}</h4>
      <ul className="divide-y divide-line">
        {items.map((f, i) => (
          <li key={`${f.name}-${i}`} className="py-2.5">
            <p className="flex items-baseline gap-2">
              {f.level !== undefined && <span className="shrink-0 rounded bg-sunken px-1.5 text-xs text-ink-soft">{t("Level {n}", { n: f.level })}</span>}
              <span className="font-serif font-bold">{f.name}</span>
            </p>
            {f.description ? <Clamp className="mt-0.5" text={f.description} lines={3} /> : <p className="text-sm text-ink-soft">{t("No description in this pack.")}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Who can use a spell: the class lists it's on, who casts from those lists, and what gives it outright (core/spellUsers.ts). */
function spellUserRows(uses: SpellUses, registry: ContentRegistry, name: (x: IndexedEntity) => string): [string, ReactNode][] {
  const named = (ref: string | undefined, fallback: string) => {
    const x = ref && registry.get(ref);
    return x ? name(x) : fallback;
  };
  const label = (u: SpellUser) => (u.parent ? `${named(u.ref, u.name)} (${named(u.parentRef, u.parent)})` : named(u.ref, u.name));
  const how = { prepared: t("always prepared"), known: t("always known"), innate: t("innate") };
  return [
    [t("Class lists"), uses.lists.map(label).join(", ")],
    [t("Also cast by"), uses.through.map((u) => t("{name}, from the {list} list", { name: label(u), list: named(u.listRef, u.list) })).join("; ")],
    [t("Given by"), uses.granted.map((u) => t("{name}, level {n}, {how}", { name: label(u), n: u.level, how: how[u.kind] })).join("; ")],
  ];
}

export function EntityDetail({ e: entry, registry, compact }: { e: IndexedEntity; registry: ContentRegistry; compact?: boolean }) {
  const [original, setOriginal] = useState(false);
  const e = original ? entry : tx(entry);
  const name = (x: IndexedEntity) => (original ? x.name : tx(x).name);
  const book = registry.packName(e.packId);
  const flagTarget = { kind: "entry" as const, ref: entry.ref, name: entry.name, detail: `${summary(entry)}, ${book}` };
  const uses = useMemo(() => (entry.kind === "spell" ? spellUses(entry, registry) : undefined), [entry, registry]);
  const featOf = (ref?: string) => (ref ? registry.get(ref.includes(":") ? ref : `${e.packId}:${ref}`) : undefined);

  return (
    <article className="min-w-0">
      {!compact && (
        <header className="mb-1">
          <h3 className="font-serif text-2xl leading-tight font-bold">{e.name}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
            <span>{summary(e)}</span>
            <Badge title={t("The pack (book) this comes from")}>{book}</Badge>
            <FlagButton className="ml-auto" target={flagTarget} />
          </div>
          <TranslationNote entry={entry} original={original} onToggle={() => setOriginal(!original)} />
        </header>
      )}
      {compact && (
        <div className="flex flex-wrap items-start gap-2">
          <TranslationNote entry={entry} original={original} onToggle={() => setOriginal(!original)} />
          <FlagButton className="ml-auto" target={flagTarget} />
        </div>
      )}

      {e.kind === "class" && (
        <Facts
          rows={[
            [t("Hit die"), t("d{die} per level", { die: e.hitDie })],
            [t("Main abilities"), abilityList(e.primaryAbilities, "disjunction")],
            [t("Saving throws"), abilityList(e.savingThrows)],
            [t("Spellcasting"), e.spellcastingAbility ? t("Uses {ability}", { ability: t(ABILITY_NAMES[e.spellcastingAbility]) }) : t("None")],
            [t("Subclass at"), t("Level {n}", { n: e.subclassLevel })],
            [
              t("Skills"),
              e.skillChoices
                ? e.skillChoices.from.length
                  ? t("Choose {n} from {list}", {
                      n: e.skillChoices.count,
                      list: list(
                        e.skillChoices.from.map((s) => t(s)),
                        "disjunction",
                      ),
                    })
                  : t("Choose any {n}", { n: e.skillChoices.count })
                : undefined,
            ],
            [t("Armor"), e.proficiencies.armor.join(", ")],
            [t("Weapons"), e.proficiencies.weapons.join(", ")],
            [t("Tools"), e.proficiencies.tools.join(", ")],
          ]}
        />
      )}
      {e.kind === "subclass" && <Facts rows={[[t("Subclass of"), registry.get(e.classRef) ? name(registry.get(e.classRef)!) : e.classRef]]} />}
      {e.kind === "species" && (
        <Facts
          rows={[
            [t("Size"), sizes(e.size)],
            [t("Speed"), t("{n} ft", { n: e.speed })],
            [t("Skills"), list(e.skillProficiencies.map((s) => t(s))) || (e.skillChoices ? t("Choose any {n}", { n: e.skillChoices.count }) : undefined)],
            [t("Ability increases"), e.abilityBonuses ? describeBonuses(e.abilityBonuses) : undefined],
            [t("Extra hit points"), e.hpBonusPerLevel ? t("+{n} per level", { n: e.hpBonusPerLevel }) : undefined],
            [t("Lineages"), e.variants.length ? e.variants.map((v) => v.name).join(", ") : undefined],
          ]}
        />
      )}
      {e.kind === "background" && (
        <Facts
          rows={[
            [t("Ability increases"), e.abilityOptions.length ? t("Choose among {abilities}", { abilities: abilityList(e.abilityOptions) }) : undefined],
            [t("Skills"), list(e.skillProficiencies.map((s) => t(s)))],
            [t("Tools"), e.toolProficiencies.join(", ")],
            [t("Languages"), describeLanguages(e.languages, registry)],
            [t("Feat"), e.featRef ? `${featOf(e.featRef) ? name(featOf(e.featRef)!) : e.featRef}${e.featNote ? ` (${e.featNote})` : ""}` : undefined],
            [t("Feature"), e.features?.length ? e.features.map((f) => f.name).join(", ") : undefined],
          ]}
        />
      )}
      {e.kind === "spell" && (
        <Facts
          rows={[
            [t("Casting time"), e.castingTime],
            [t("Range"), e.range],
            [t("Components"), e.components.join(", ") + (e.material ? ` (${e.material})` : "")],
            [t("Duration"), e.duration],
            [t("Ritual"), e.ritual ? t("Yes") : undefined],
            [t("Concentration"), e.concentration ? t("Yes") : undefined],
            ...(uses ? spellUserRows(uses, registry, name) : []),
          ]}
        />
      )}
      {e.kind === "item" && (
        <Facts
          rows={[
            [t("Type"), t(e.itemType)],
            [t("Rarity"), e.rarity !== "none" ? t(e.rarity) : undefined],
            [t("Damage"), e.damage],
            [t("Armor Class"), e.armorClass],
            [t("Properties"), e.properties.join(", ")],
            [t("Mastery"), e.mastery && <Term rule={e.mastery}>{e.mastery}</Term>],
            [t("Ammunition"), e.weapon?.ammo],
            [t("Strength needed"), e.armor?.strength],
            [t("Stealth"), e.armor?.stealthDisadvantage && t("Disadvantage")],
            [t("Attunement"), e.attunement ? t("Required") : undefined],
          ]}
        />
      )}
      {e.kind === "feat" && (
        <Facts
          rows={[
            [t("Category"), e.category],
            [t("Prerequisite"), e.prerequisite],
            [t("Languages"), describeLanguages(e.languages, registry)],
          ]}
        />
      )}
      {e.kind === "optional-feature" && <Facts rows={[[t("Prerequisite"), [e.minLevel && t("Level {n}+", { n: e.minLevel }), e.prerequisite].filter(Boolean).join(", ")]]} />}
      {e.kind === "rule" && (
        <Facts
          rows={[
            [t("Kind"), { action: t("Action anyone can take"), skill: t("Skill"), sense: t("Sense"), glossary: t("Rules glossary"), mastery: t("Weapon mastery") }[e.category]],
            [t("Takes"), e.time],
            [t("Ability"), e.ability ? t(ABILITY_NAMES[e.ability]) : undefined],
          ]}
        />
      )}
      {e.kind === "language" && (
        <Facts
          rows={[
            [t("Kind"), categoryName(e.category)],
            [t("Typical speakers"), e.speakers],
            [t("Script"), e.script],
          ]}
        />
      )}
      {e.kind === "creature" && <StatBlock c={e} />}
      {e.kind === "table" && !compact && <TableRows e={e} registry={registry} />}

      {registry.loreOf(e.ref)[0] && (
        <div className="mt-3">
          <h4 className="mb-1 text-sm font-bold text-ink-soft">{t("About (from {source})", { source: registry.packName(registry.loreOf(e.ref)[0].packId) })}</h4>
          <Clamp text={registry.loreOf(e.ref)[0].description} lines={4} />
        </div>
      )}
      {e.description ? (
        <RulesText className="mt-3">{e.description}</RulesText>
      ) : (
        !compact && e.kind !== "language" && e.kind !== "table" && <p className="mt-3 text-ink-soft italic">{t("This pack has no description for it.")}</p>
      )}
      {e.kind === "spell" && e.higherLevel && (
        <RulesText className="mt-2">
          <strong>{t("At higher levels.")}</strong> <RollText text={e.higherLevel} />
        </RulesText>
      )}

      {(e.kind === "class" || e.kind === "subclass") && <FeatureList title={t("Features by level")} items={[...e.features].sort((a, b) => a.level - b.level)} />}
      {e.kind === "class" && (
        <p className="mt-3 text-sm text-ink-soft">
          {t("Subclasses in your packs: {list}", {
            list:
              registry
                .subclassesOf(e.ref)
                .map((s) => s.name)
                .join(", ") || t("none"),
          })}
        </p>
      )}
      {e.kind === "species" && (
        <>
          <FeatureList title={t("Traits")} items={e.traits} />
          {e.variants.map((v) => (
            <FeatureList key={v.id} title={t("{species} lineage", { species: v.name })} items={v.traits} />
          ))}
        </>
      )}
    </article>
  );
}

function describeBonuses(b: NonNullable<IndexedEntity<"species">["abilityBonuses"]>): string {
  const fixed = Object.entries(b.fixed ?? {}).map(([a, v]) => `${t(ABILITY_NAMES[a as Ability])} +${v}`);
  const choose = b.choose ? [t("+{amount} to {count} of {abilities}", { amount: b.choose.amount, count: b.choose.count, abilities: abilityList(b.choose.from) })] : [];
  return [...fixed, ...choose].join(", ");
}

/** "DEX +6, WIS +7", each a roll where rolling is on. */
function Bonuses({ of, name }: { of: Record<string, string>; name: (key: string) => string }) {
  return Object.entries(of).map(([k, v], i) => (
    <span key={k}>
      {i > 0 && ", "}
      {name(k)} {/^[+−-]?\d+$/.test(v) ? <BonusRoll bonus={Number(v.replace("−", "-"))} text={v} label={name(k)} /> : v}
    </span>
  ));
}

function StatBlock({ c }: { c: IndexedEntity<"creature"> }) {
  const block = (title: string, list: { name: string; description: string }[]) =>
    list.length > 0 && (
      <div className="mt-3">
        <h4 className="flex flex-wrap items-center gap-2 border-b border-madder/40 font-serif text-lg font-bold text-madder">
          {title}
          {list === c.legendaryActions && <FoeUsePips name={LEGENDARY} />}
        </h4>
        {list.map((x, i) => (
          <RulesText key={`${x.name}-${i}`} className="mt-1.5">
            <strong className="italic">{x.name}.</strong> <FoeUsePips name={x.name} /> <RollText text={x.description} />
          </RulesText>
        ))}
      </div>
    );
  const d = c.defenses;
  return (
    <div className="mt-2">
      <p className="text-sm text-ink-soft italic">
        {c.size.join(" or ")} {c.creatureType}
        {c.alignment ? `, ${c.alignment}` : ""}
      </p>
      <Facts
        rows={[
          [t("Armor Class"), `${c.ac}${c.acNote ? ` (${c.acNote})` : ""}`],
          [t("Hit points"), `${c.hp.average}${c.hp.formula ? ` (${c.hp.formula})` : ""}`],
          [
            t("Speed"),
            Object.entries(c.speed)
              .map(([k, v]) => (k === "walk" ? t("{n} ft", { n: v }) : `${t(k)} ${t("{n} ft", { n: v })}`))
              .join(", "),
          ],
        ]}
      />
      <div className="grid grid-cols-3 gap-1 text-center sm:grid-cols-6">
        {Object.entries(c.abilities).map(([a, v]) => (
          <div key={a} className="rounded border border-line py-1">
            <div className="text-xs text-ink-soft">{ABILITY_NAMES[a as Ability] ? t(ABILITY_NAMES[a as Ability]) : a}</div>
            <div className="font-bold">
              {v}{" "}
              <span className="font-normal text-ink-soft">
                (<BonusRoll bonus={abilityModifier(v)} text={fmtMod(abilityModifier(v))} label={a.toUpperCase()} />)
              </span>
            </div>
          </div>
        ))}
      </div>
      <Facts
        rows={[
          [t("Saving throws"), Object.keys(c.saves).length > 0 && <Bonuses of={c.saves} name={(k) => k.toUpperCase()} />],
          [t("Skills"), Object.keys(c.skills).length > 0 && <Bonuses of={c.skills} name={(k) => k} />],
          [t("Vulnerable"), d.vulnerable.join(", ")],
          [t("Resistant"), d.resist.join(", ")],
          [t("Immune"), d.immune.join(", ")],
          [t("Condition immunities"), d.conditionImmune.join(", ")],
          [t("Senses"), [...c.senses, c.passivePerception !== undefined ? t("Passive Perception {n}", { n: c.passivePerception }) : ""].filter(Boolean).join(", ")],
          [t("Languages"), c.languages.join(", ") || t("None")],
          [t("Challenge"), c.cr],
        ]}
      />
      {block(t("Traits"), c.traits)}
      {block(t("Actions"), c.actions)}
      {block(t("Bonus actions"), c.bonusActions)}
      {block(t("Reactions"), c.reactions)}
      {block(t("Legendary actions"), c.legendaryActions)}
    </div>
  );
}
