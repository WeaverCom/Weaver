/**
 * The languages a character knows. The ruleset gives some to everyone, and species traits, backgrounds, class
 * features and feats give more: fixed ones, or a number to choose. Languages are entries in packs (`language`),
 * kept on the character by name, so a language known by two books is one language. Nothing here knows a
 * specific language, species or class.
 */
import { totalLevel, type Character } from "./character";
import { languageAt, type LoreEntry } from "./lore";
import type { ContentRegistry, IndexedEntity } from "./registry";
import { rulesetDef } from "./rulesets";
import { traitLevel, type LanguageChoice, type LanguageGrant } from "./schema";
import { t } from "../i18n";

const key = (name: string) => name.trim().toLowerCase().replace(/’/g, "'");

interface GrantInstance {
  id: string;
  label: string;
  grant: LanguageGrant;
}

/** Every language grant the character has now, with an id that stays the same as it levels. */
function activeGrants(c: Character, reg: ContentRegistry): GrantInstance[] {
  const out: GrantInstance[] = [];
  const add = (id: string, label: string, grant: LanguageGrant | undefined) => {
    if (grant) out.push({ id, label, grant });
  };
  add("ruleset", t("Starting languages"), rulesetDef(c.ruleset).languages);
  // Whoever grew up in a place speaks its language, on top of what they choose.
  const home = c.story.backgroundPlace;
  if (home?.language) add("place", home.name, { fixed: [home.language] });
  const level = totalLevel(c);
  const species = c.speciesRef ? reg.getKind(c.speciesRef, "species") : undefined;
  if (species) {
    const variant = species.variants.find((v) => v.id === c.speciesVariantId);
    const replaced = new Set(variant?.replaces ?? []);
    for (const x of [...species.traits.filter((x) => !replaced.has(x.name)), ...(variant?.traits ?? [])]) if (traitLevel(x) <= Math.max(1, level)) add(`trait:${x.name}`, species.name, x.languages);
  }
  const bg = c.backgroundRef ? reg.getKind(c.backgroundRef, "background") : undefined;
  add("background", bg?.name ?? "", bg?.languages);
  for (const cl of c.classes) {
    for (const src of [reg.getKind(cl.classRef, "class"), cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined]) {
      for (const f of src?.features ?? []) if (f.level <= cl.level) add(`feature:${src!.ref}@${f.level}:${f.name}`, `${f.name} (${src!.name})`, f.languages);
    }
  }
  const bgFeat = bg?.featRef ? reg.getKind(bg.featRef.includes(":") ? bg.featRef : `${bg.packId}:${bg.featRef}`, "feat") : undefined;
  if (bgFeat) add(`background-feat:${bgFeat.ref}`, bgFeat.name, bgFeat.languages);
  for (const f of c.feats) {
    const def = reg.getKind(f.ref, "feat");
    if (def) add(`feat:${f.slot}`, def.name, def.languages);
  }
  return out;
}

/** The entry for a language, by name; of the character's own rules first when several books have it. */
export function languageEntry(reg: ContentRegistry, name: string, ruleset?: string): IndexedEntity<"language"> | undefined {
  const found = reg.all("language").filter((l) => key(l.name) === key(name));
  return found.find((l) => reg.rulesetOf(l.packId) === ruleset) ?? found[0];
}

export interface KnownLanguage {
  name: string;
  /** Where it comes from, for the screen. */
  sources: string[];
}

export interface LanguageSlot {
  source: string;
  label: string;
  count: number;
  picked: string[];
  /** Entries that can still be picked: allowed by the choice, and not known already. */
  options: IndexedEntity<"language">[];
  /** Languages the choice names that no pack describes. */
  named: string[];
}

/** `more`: kinds of language a campaign adds to the choice. */
function allowed(choice: LanguageChoice, reg: ContentRegistry, more: readonly string[] = []): { options: IndexedEntity<"language">[]; named: string[] } {
  const all = reg.all("language");
  const extra = new Set(more.map(key));
  const withMore = (options: IndexedEntity<"language">[]) => [...options, ...all.filter((l) => extra.has(key(l.category)) && !options.includes(l))];
  if (choice.from.length) {
    const names = new Set(choice.from.map(key));
    const options = all.filter((l) => names.has(key(l.name)));
    return { options: withMore(options), named: choice.from.filter((n) => !options.some((l) => key(l.name) === key(n))) };
  }
  const cats = new Set(choice.fromCategories.map(key));
  // "Any language" never means a secret one (a guild's cant): those have to be given.
  return { options: withMore(all.filter((l) => (cats.size ? cats.has(key(l.category)) : key(l.category) !== "secret"))), named: [] };
}

/**
 * The kinds of language a ruleset lets characters start with, and the others there are, which a campaign can
 * add. Undefined when it offers no choice, or one that isn't by kind.
 */
export function startingKinds(ruleset: string, reg: ContentRegistry): { own: string[]; others: string[] } | undefined {
  const choice = rulesetDef(ruleset).languages?.choose;
  if (!choice?.fromCategories.length || choice.from.length) return undefined;
  const own = [...new Set(choice.fromCategories.map(key))];
  return { own, others: [...new Set(reg.all("language").map((l) => key(l.category)))].filter((k) => !own.includes(k)).sort() };
}

/**
 * What a choice holds now. Picks past its number (it gives fewer than it did) don't count, nor does one that
 * something else gives now: that leaves the choice open for another language.
 */
const picksOf = (c: Character, id: string, choice: LanguageChoice, grants: GrantInstance[]) => {
  const given = new Set(grants.flatMap((g) => g.grant.fixed.map(key)));
  return c.languages.picks
    .filter((p) => p.source === id && !given.has(key(p.language)))
    .map((p) => p.language)
    .slice(0, choice.count);
};

/** Languages the character has without the player's own additions. */
function granted(c: Character, reg: ContentRegistry): KnownLanguage[] {
  const out = new Map<string, KnownLanguage>();
  const add = (name: string, source: string) => {
    const known = out.get(key(name));
    if (!known) out.set(key(name), { name, sources: [source] });
    else if (!known.sources.includes(source)) known.sources.push(source);
  };
  const grants = activeGrants(c, reg);
  for (const g of grants) for (const name of g.grant.fixed) add(name, g.label);
  for (const g of grants) if (g.grant.choose) for (const name of picksOf(c, g.id, g.grant.choose, grants)) add(name, g.label);
  return [...out.values()];
}

/** Everything the character speaks: given, chosen, and written in by the player. */
export function knownLanguages(c: Character, reg: ContentRegistry): KnownLanguage[] {
  const out = granted(c, reg);
  for (const name of c.custom.proficiencies.languages) if (!out.some((l) => key(l.name) === key(name))) out.push({ name, sources: [t("Added by you")] });
  return out;
}

/** The choices of languages the character has, filled or not. `more`: kinds its campaign adds to the starting ones. */
export function languageSlots(c: Character, reg: ContentRegistry, more: readonly string[] = []): LanguageSlot[] {
  // The player's own additions stay on offer: picking one here is how a language written in by hand fills a choice.
  const known = new Set(granted(c, reg).map((l) => key(l.name)));
  const grants = activeGrants(c, reg);
  return grants.flatMap((g) => {
    const choice = g.grant.choose;
    if (!choice) return [];
    const { options, named } = allowed(choice, reg, g.id === "ruleset" ? more : []);
    return [
      {
        source: g.id,
        label: g.label,
        count: choice.count,
        picked: picksOf(c, g.id, choice, grants),
        options: options.filter((l) => !known.has(key(l.name))),
        named: named.filter((n) => !known.has(key(n))),
      },
    ];
  });
}

/** Picks left in a choice, never more than there are languages to pick. */
export const languagesLeft = (s: LanguageSlot) => Math.max(0, Math.min(s.count - s.picked.length, new Set([...s.options.map((l) => key(l.name)), ...s.named.map(key)]).size));

const withPicks = (c: Character, picks: Character["languages"]["picks"]): Character => ({ ...c, languages: { ...c.languages, picks }, updatedAt: new Date().toISOString() });

export function pickLanguage(c: Character, reg: ContentRegistry, source: string, language: string, more: readonly string[] = []): Character {
  const slot = languageSlots(c, reg, more).find((s) => s.source === source);
  if (!slot || languagesLeft(slot) === 0) return c;
  if (![...slot.options.map((l) => l.name), ...slot.named].some((n) => key(n) === key(language))) return c;
  // Whatever is left over from a choice that used to give more makes room for the new pick.
  const kept = c.languages.picks.filter((p) => p.source !== source || slot.picked.includes(p.language));
  return withPicks(c, [...kept, { language, source }]);
}

export const unpickLanguage = (c: Character, source: string, language: string): Character =>
  withPicks(
    c,
    c.languages.picks.filter((p) => !(p.source === source && key(p.language) === key(language))),
  );

/**
 * Keeps the place where the character spent its background as its campaign's world has it now: its name and its
 * language. Unchanged when it already fits, or when this device can't see the place.
 */
export function fitBackgroundPlace(c: Character, entries: LoreEntry[]): Character {
  const home = c.story.backgroundPlace;
  const place = home?.entryId ? entries.find((e) => e.id === home.entryId) : undefined;
  if (!home || !place) return c;
  const now = backgroundPlaceAt(entries, place);
  if (now.name === home.name && now.language === home.language) return c;
  return { ...c, story: { ...c.story, backgroundPlace: now }, updatedAt: new Date().toISOString() };
}

/** A place of the world as a character keeps it. */
export function backgroundPlaceAt(entries: LoreEntry[], place: LoreEntry): NonNullable<Character["story"]["backgroundPlace"]> {
  const language = languageAt(entries, place.id);
  return { entryId: place.id, name: place.name, ...(language ? { language } : {}) };
}

const NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4 };

/** "You can speak, read, and write Common, Elvish, and one extra language of your choice" as a grant. */
export function languagesFromText(text: string): LanguageGrant | undefined {
  const m = /speak, read,? and write ([^.]+)/i.exec(text);
  if (!m) return undefined;
  const out: LanguageGrant = { fixed: [] };
  const choose = (count: number, from: string[] = []) => {
    out.choose ??= { count, from, fromCategories: [] };
  };
  for (const part of m[1].replace(/\s*\([^)]*\)/g, "").split(/,\s*(?:and\s+)?|\s+and\s+/)) {
    const p = part.trim();
    const many = /^(a|an|one|two|three|four)\b.*\blanguages?\b/i.exec(p);
    const either = /^your choice of (.+)$/i.exec(p);
    // "Draconic or one other language of your choice": whoever knows it already picks another, so it's a free choice.
    const orAny = /\bor (a|an|one|two|another)\b.*\blanguages?\b/i.exec(p);
    if (many) choose(NUMBERS[many[1].toLowerCase()]);
    else if (orAny) choose(NUMBERS[orAny[1].toLowerCase()] ?? 1);
    else if (either)
      choose(
        1,
        either[1].split(/\s+or\s+/).map((x) => x.trim()),
      );
    else if (/^\p{Lu}[\p{L}'’ -]{1,60}$/u.test(p)) out.fixed.push(p);
  }
  return out.fixed.length || out.choose ? out : undefined;
}
