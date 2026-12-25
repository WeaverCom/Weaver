/**
 * Weapon mastery: the kinds of weapon whose mastery property a character can use. Class features and feats say
 * how many they choose (`masteries` in the packs); the choices are kept by the weapon's name, and a magic
 * weapon counts as the ordinary one it is. Nothing here knows a specific class, weapon or property.
 */
import { weaponProficient } from "./attacks";
import type { Character } from "./character";
import type { ContentRegistry, IndexedEntity } from "./registry";
import type { MasteryGrant } from "./schema";
import { weaponProficiencies } from "./proficiencies";

type Weapon = IndexedEntity<"item">;
const key = (name: string) => name.trim().toLowerCase().replace(/’/g, "'");

interface Grant {
  id: string;
  label: string;
  count: number;
  kind?: "melee" | "ranged";
}

/** What gives the character masteries now, with an id that stays the same as it levels. */
function grantsOf(c: Character, reg: ContentRegistry): Grant[] {
  const out: Grant[] = [];
  const add = (id: string, label: string, level: number, g: MasteryGrant | undefined) => {
    const count = !g ? 0 : typeof g.count === "number" ? g.count : (g.count[level - 1] ?? 0);
    if (count > 0) out.push({ id, label, count, ...(g?.kind ? { kind: g.kind } : {}) });
  };
  for (const cl of c.classes) {
    for (const src of [reg.getKind(cl.classRef, "class"), cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined]) {
      for (const f of src?.features ?? []) if (f.level <= cl.level) add(`feature:${src!.ref}@${f.level}:${f.name}`, `${f.name} (${src!.name})`, cl.level, f.masteries);
    }
  }
  const bg = c.backgroundRef ? reg.getKind(c.backgroundRef, "background") : undefined;
  const bgFeat = bg?.featRef ? reg.getKind(bg.featRef.includes(":") ? bg.featRef : `${bg.packId}:${bg.featRef}`, "feat") : undefined;
  if (bgFeat) add(`background-feat:${bgFeat.ref}`, bgFeat.name, 1, bgFeat.masteries);
  for (const f of c.feats) {
    const def = reg.getKind(f.ref, "feat");
    if (def) add(`feat:${f.slot}`, def.name, 1, def.masteries);
  }
  return out;
}

/** Ordinary weapons with a mastery property: what there is to choose from. */
const ordinary = (reg: ContentRegistry): Weapon[] => reg.all("item").filter((e) => e.mastery && e.weapon && !e.magic && !e.focus);

/** The ordinary weapons a weapon counts as: itself, the one its name says, else those with the same numbers. */
export function weaponKinds(def: Weapon, reg: ContentRegistry): string[] {
  const all = ordinary(reg);
  const name = key(def.name);
  const named = all.filter((k) => ` ${name.replace(/[^\p{L}\p{N}' ]/gu, " ")} `.includes(` ${key(k.name)} `));
  if (named.length) {
    const longest = Math.max(...named.map((k) => k.name.length));
    return [...new Set(named.filter((k) => k.name.length === longest).map((k) => k.name))];
  }
  const w = def.weapon;
  const alike = all.filter((k) => k.mastery === def.mastery && k.weapon!.category === w?.category && k.weapon!.kind === w.kind && k.weapon!.damage === w.damage && k.weapon!.versatile === w.versatile);
  return alike.length ? [...new Set(alike.map((k) => k.name))] : [def.name];
}

export interface MasterySlot {
  source: string;
  label: string;
  count: number;
  /** Weapons chosen, by name. */
  picked: string[];
  /** Weapons that can still be chosen: ones the character is proficient with, not chosen already. */
  options: Weapon[];
}

const picksOf = (c: Character, g: Grant) =>
  c.masteries.picks
    .filter((p) => p.source === g.id)
    .map((p) => p.weapon)
    .slice(0, g.count);

/** The choices of weapons the character has, filled or not. */
export function masterySlots(c: Character, reg: ContentRegistry): MasterySlot[] {
  const grants = grantsOf(c, reg);
  if (!grants.length) return [];
  const taken = new Set(grants.flatMap((g) => picksOf(c, g).map(key)));
  const profs = weaponProficiencies(c, reg);
  const free = ordinary(reg).filter((w, i, all) => !taken.has(key(w.name)) && weaponProficient(profs, w) && all.findIndex((x) => key(x.name) === key(w.name)) === i);
  return grants.map((g) => ({ source: g.id, label: g.label, count: g.count, picked: picksOf(c, g), options: free.filter((w) => !g.kind || w.weapon!.kind === g.kind) }));
}

/** Picks left in a choice, never more than there are weapons to pick. */
export const masteriesLeft = (s: MasterySlot) => Math.max(0, Math.min(s.count - s.picked.length, s.options.length));

const withPicks = (c: Character, picks: Character["masteries"]["picks"]): Character => ({ ...c, masteries: { ...c.masteries, picks }, updatedAt: new Date().toISOString() });

export function pickMastery(c: Character, reg: ContentRegistry, source: string, weapon: string): Character {
  const slot = masterySlots(c, reg).find((s) => s.source === source);
  if (!slot || masteriesLeft(slot) === 0 || !slot.options.some((w) => key(w.name) === key(weapon))) return c;
  // Whatever is left over from a choice that used to give more makes room for the new pick.
  const kept = c.masteries.picks.filter((p) => p.source !== source || slot.picked.includes(p.weapon));
  return withPicks(c, [...kept, { weapon, source }]);
}

export const unpickMastery = (c: Character, source: string, weapon: string): Character =>
  withPicks(
    c,
    c.masteries.picks.filter((p) => !(p.source === source && key(p.weapon) === key(weapon))),
  );

/** Tells which weapons the character can use the mastery property of. */
export function masteryCheck(c: Character, reg: ContentRegistry): (def: Weapon) => boolean {
  const grants = grantsOf(c, reg);
  if (!grants.length) return () => false;
  const picked = new Set(grants.flatMap((g) => picksOf(c, g).map(key)));
  // Made before Weaver asked, and nothing chosen yet: every weapon keeps showing its own, as it did.
  if (!picked.size && c.masteries.optional) return () => true;
  return (def) => picked.size > 0 && weaponKinds(def, reg).some((k) => picked.has(key(k)));
}

/** What a mastery property does, from the packs. */
export const masteryRule = (name: string, reg: ContentRegistry) => reg.all("rule").find((r) => r.category === "mastery" && key(r.name) === key(name));

const NUMBERS: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

/** "use the mastery properties of two kinds of Simple or Martial Melee weapons of your choice" as a grant. */
export function masteriesFromText(text: string): MasteryGrant | undefined {
  const m = /\buse the mastery propert(?:y|ies) of (a|one|two|three|four|five|six) kinds? of ([^.]*?)weapons?\b/i.exec(text.replace(/\s+/g, " "));
  if (!m) return undefined;
  const kind = /\bmelee\b/i.test(m[2]) ? "melee" : /\branged\b/i.test(m[2]) ? "ranged" : undefined;
  return { count: NUMBERS[m[1].toLowerCase()], ...(kind ? { kind } : {}) };
}
