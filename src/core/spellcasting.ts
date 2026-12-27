/**
 * Spellcasting (2024 rules).
 * - Spell slots: add caster levels (full = level, half = level / 2 rounded up, third = level / 3 rounded down)
 *   and read the standard table. For one class this is exactly that class's own table.
 * - Pact Magic (Warlock) is separate: its own slots, all of one level.
 * - Each casting class (or subclass) knows cantrips and prepares spells from its
 *   spell list, up to the highest level its OWN levels would give, as if single-classed.
 */
import { nameFromRef } from "./registry";
import { abilityModifier, proficiencyBonus, totalLevel, type Character } from "./character";
import type { ContentRegistry } from "./registry";
import type { Ability, GrantedSpells, Spellcasting } from "./schema";
import { abilityScores, collectModifiers, modifierTotal } from "./modifiers";

/** Slots per spell level (1-9) for caster level 1-20. */
export const FULL_CASTER_SLOTS: number[][] = [
  [2],
  [3],
  [4, 2],
  [4, 3],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1],
];

/** Pact Magic: [slots, slot level] for Warlock level 1-20. */
export const PACT_SLOTS: [number, number][] = [
  [1, 1],
  [2, 1],
  [2, 2],
  [2, 2],
  [2, 3],
  [2, 3],
  [2, 4],
  [2, 4],
  [2, 5],
  [2, 5],
  [3, 5],
  [3, 5],
  [3, 5],
  [3, 5],
  [3, 5],
  [3, 5],
  [4, 5],
  [4, 5],
  [4, 5],
  [4, 5],
];

export function casterLevel(progression: Spellcasting["progression"], level: number): number {
  if (progression === "full") return level;
  if (progression === "half") return Math.ceil(level / 2);
  if (progression === "half-floor") return Math.floor(level / 2);
  if (progression === "third") return Math.floor(level / 3);
  return 0; // pact magic uses its own table
}

export const slotsForCasterLevel = (cl: number): number[] => (cl < 1 ? [] : FULL_CASTER_SLOTS[Math.min(cl, 20) - 1]);

export interface CastingSource {
  /** Class or subclass ref that grants casting. */
  ref: string;
  name: string;
  classRef: string;
  classLevel: number;
  casting: Spellcasting;
  /** Class ref whose spells can be chosen. */
  spellListRef: string;
  ability: Ability;
  saveDc: number;
  attackBonus: number;
  cantrips: number;
  prepared: number;
  /** Highest spell level this source can prepare (as if single-classed). */
  maxSpellLevel: number;
}

export function castingSources(c: Character, reg: ContentRegistry): CastingSource[] {
  const pb = proficiencyBonus(totalLevel(c));
  const mods = collectModifiers(c, reg);
  const scores = abilityScores(c, reg);
  const dcBonus = modifierTotal(mods, "spell-dc", {}).total;
  const attackBonus = modifierTotal(mods, "spell-attack", {}).total;
  const out: CastingSource[] = [];
  for (const cl of c.classes) {
    const cls = reg.getKind(cl.classRef, "class");
    const sub = cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined;
    const pairs: [string, string, Spellcasting | undefined][] = [
      [cl.classRef, cls?.name ?? nameFromRef(cl.classRef), cls?.spellcasting],
      [cl.subclassRef ?? "", sub?.name ?? "", sub?.spellcasting],
    ];
    for (const [ref, name, casting] of pairs) {
      if (!casting || !ref) continue;
      const i = cl.level - 1;
      const mod = abilityModifier(scores[casting.ability]);
      // 2014 prepared casters: ability modifier + level (or half level), minimum 1, once they can cast.
      const canCast = casting.progression === "pact" || slotsForCasterLevel(casterLevel(casting.progression, cl.level)).length > 0;
      const prepared = casting.preparedFormula ? (canCast ? Math.max(1, mod + Math.floor(cl.level / casting.preparedFormula.levelDivisor)) : 0) : (casting.prepared[i] ?? 0);
      if ((casting.cantrips[i] ?? 0) === 0 && prepared === 0) continue;
      const maxSpellLevel = casting.progression === "pact" ? PACT_SLOTS[i][1] : slotsForCasterLevel(casterLevel(casting.progression, cl.level)).length;
      const listRef = casting.spellListRef ? (casting.spellListRef.includes(":") ? casting.spellListRef : `${ref.split(":")[0]}:${casting.spellListRef}`) : cl.classRef;
      out.push({
        ref,
        name,
        classRef: cl.classRef,
        classLevel: cl.level,
        casting,
        spellListRef: listRef,
        ability: casting.ability,
        saveDc: 8 + pb + mod + dcBonus,
        attackBonus: pb + mod + attackBonus,
        cantrips: casting.cantrips[i] ?? 0,
        prepared,
        maxSpellLevel,
      });
    }
  }
  return out;
}

export interface SpellSlots {
  /** Shared slots by spell level 1-9 (index 0 = level 1). */
  slots: number[];
  pact?: { count: number; level: number };
}

export function spellSlots(c: Character, reg: ContentRegistry): SpellSlots {
  let level = 0;
  let pact: SpellSlots["pact"];
  for (const s of castingSources(c, reg)) {
    if (s.casting.progression === "pact") {
      const [count, slotLevel] = PACT_SLOTS[s.classLevel - 1];
      pact = { count, level: slotLevel };
    } else level += casterLevel(s.casting.progression, s.classLevel);
  }
  return { slots: slotsForCasterLevel(level), ...(pact ? { pact } : {}) };
}

/** Spells a source can pick: on its list, level 0 for cantrips or 1..max for prepared. */
/** Whether a spell is on a class's list: the spell names the class, or the class lists the spell by name. */
export function onSpellList(sp: { classRefs: string[]; packId: string; name: string }, listRef: string, reg: ContentRegistry): boolean {
  if (sp.classRefs.some((r) => (r.includes(":") ? r : `${sp.packId}:${r}`) === listRef)) return true;
  const names = reg.getKind(listRef, "class")?.spellList;
  return !!names && names.includes(sp.name.toLowerCase());
}

/**
 * Spells the character already has from somewhere that isn't a pick: always-prepared domain and oath
 * spells, lineage spells, spells a feat gives. Picking one again would waste a slot, so lists don't offer them.
 */
export function givenSpells(c: Character, reg: ContentRegistry): Map<string, string> {
  const out = new Map<string, string>();
  for (const g of grantedSpells(c, reg)) if (!out.has(g.ref)) out.set(g.ref, g.source);
  return out;
}

/** Spells picked that something else now gives too (a subclass added it after the pick), or that two lists both hold. */
export function redundantSpells(c: Character, reg: ContentRegistry): { ref: string; source: string; by: string }[] {
  const given = givenSpells(c, reg);
  const sources = castingSources(c, reg);
  const seen = new Map<string, string>();
  const out: { ref: string; source: string; by: string }[] = [];
  for (const s of c.spells) {
    if (s.kind === "choice") continue;
    const by = given.get(s.ref) ?? seen.get(s.ref);
    if (by) out.push({ ref: s.ref, source: s.source, by });
    else seen.set(s.ref, sources.find((x) => x.ref === s.source)?.name ?? s.source);
  }
  return out;
}

/** Picks that count toward a source's limit: the redundant ones don't fill a slot, they're asked to be replaced. */
export function effectiveSpells(c: Character, source: CastingSource, kind: "cantrip" | "prepared", reg: ContentRegistry) {
  const redundant = new Set(
    redundantSpells(c, reg)
      .filter((r) => r.source === source.ref)
      .map((r) => r.ref),
  );
  return chosenSpells(c, source, kind).filter((x) => !redundant.has(x.ref));
}

export function spellOptions(c: Character, source: CastingSource, kind: "cantrip" | "prepared", reg: ContentRegistry) {
  // Nothing the character already has, from any list or any grant.
  const taken = new Set([...c.spells.map((s) => s.ref), ...givenSpells(c, reg).keys()]);
  return reg
    .all("spell")
    .filter((sp) => onSpellList(sp, source.spellListRef, reg))
    .filter((sp) => (kind === "cantrip" ? sp.level === 0 : sp.level >= 1 && sp.level <= source.maxSpellLevel))
    .filter((sp) => !taken.has(sp.ref))
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
}

export function chosenSpells(c: Character, source: CastingSource, kind: "cantrip" | "prepared") {
  // "choice" spells (Mystic Arcanum...) belong to their own slots, not to the normal limits.
  return c.spells.filter((s) => s.source === source.ref && s.kind === kind);
}

export function addSpell(c: Character, source: CastingSource, kind: "cantrip" | "prepared", ref: string, reg: ContentRegistry): Character {
  const limit = kind === "cantrip" ? source.cantrips : source.prepared;
  if (effectiveSpells(c, source, kind, reg).length >= limit) throw new Error(`No more ${kind === "cantrip" ? "cantrips" : "prepared spells"} for ${source.name}.`);
  if (!spellOptions(c, source, kind, reg).some((s) => s.ref === ref)) throw new Error("That spell isn't available here.");
  return { ...c, spells: [...c.spells, { ref, source: source.ref, kind }], updatedAt: new Date().toISOString() };
}

export function removeSpell(c: Character, source: CastingSource, ref: string): Character {
  return { ...c, spells: c.spells.filter((s) => !(s.source === source.ref && s.ref === ref)), updatedAt: new Date().toISOString() };
}

/** Over the limit (e.g. after changing level) or above the max spell level. */
export function spellProblems(c: Character, reg: ContentRegistry): string[] {
  const problems: string[] = [];
  const sources = castingSources(c, reg);
  for (const r of redundantSpells(c, reg)) problems.push(`${reg.get(r.ref)?.name ?? nameFromRef(r.ref)} is already given by ${r.by}: pick another spell instead.`);
  for (const s of sources) {
    const cantrips = chosenSpells(c, s, "cantrip").length;
    const prepared = chosenSpells(c, s, "prepared");
    if (cantrips > s.cantrips) problems.push(`${s.name}: ${cantrips} cantrips, limit ${s.cantrips}.`);
    if (prepared.length > s.prepared) problems.push(`${s.name}: ${prepared.length} prepared spells, limit ${s.prepared}.`);
    const tooHigh = prepared.filter((p) => (reg.getKind(p.ref, "spell")?.level ?? 0) > s.maxSpellLevel);
    if (tooHigh.length) problems.push(`${s.name}: can't prepare spells above level ${s.maxSpellLevel} yet.`);
  }
  const choiceIds = new Set(spellChoiceSlots(c, reg).map((s) => s.id));
  const orphan = c.spells.filter((s) => (s.kind === "choice" ? !choiceIds.has(s.choiceId ?? "") : !sources.some((src) => src.ref === s.source)));
  if (orphan.length) problems.push(`${orphan.length} spell(s) from a class that no longer casts. Remove them.`);
  return problems;
}

/** Resolves a class id from pack data ("wizard") to a ref, preferring the given pack, then any pack. */
export function resolveClassRef(idOrRef: string, packId: string, reg: ContentRegistry): string {
  if (idOrRef.includes(":")) return idOrRef;
  if (reg.getKind(`${packId}:${idOrRef}`, "class")) return `${packId}:${idOrRef}`;
  return reg.known("class").find((k) => k.id === idOrRef)?.ref ?? `${packId}:${idOrRef}`;
}

export const qualifySpell = (ref: string, packId: string) => (ref.includes(":") ? ref : `${packId}:${ref}`);

/**
 * Ids the SRD may give a spell whose book name starts with a wizard's name ("somebodys-tiny-hut" is "tiny-hut" there,
 * "somebodys-hand" is "arcane-hand"), so expansion lists written with book names still resolve.
 */
export const srdSpellIds = (id: string): string[] => {
  const rest = id.match(/^[a-z]+s-(.+)$/)?.[1];
  return rest ? [rest, `arcane-${rest}`, `arcanists-${rest}`] : [];
};

/** A spell ref as written in pack data -> a ref the registry knows (tries the SRD rename when the book name is missing). */
export function resolveSpellRef(ref: string, reg: ContentRegistry): string | undefined {
  if (reg.getKind(ref, "spell")) return ref;
  const id = ref.split(":").pop() ?? ref;
  const spells = reg.known("spell");
  // A spell another enabled pack defines, then the SRD's name for it.
  for (const name of [id, ...srdSpellIds(id)]) {
    const found = spells.find((x) => x.id === name);
    if (found) return found.ref;
  }
  return undefined;
}

export interface GrantedSpell {
  ref: string;
  kind: GrantedSpells["kind"];
  source: string;
  /** The class's level, or the character's: what a table of uses goes by. */
  level: number;
  /** Casts that spend no slot. */
  uses?: GrantedSpells["uses"];
}

/** Spells given by classes, subclasses, species/lineage and feats at the current level. They don't count against limits. */
export function grantedSpells(c: Character, reg: ContentRegistry): GrantedSpell[] {
  const out: GrantedSpell[] = [];
  const level = totalLevel(c);
  const add = (list: GrantedSpells[], atLevel: number, packId: string, source: string, variant?: string) => {
    for (const g of list) {
      if (g.level > atLevel || (g.variant && g.variant !== variant)) continue;
      for (const ref of g.spells)
        out.push({ ref: resolveSpellRef(qualifySpell(ref, packId), reg) ?? qualifySpell(ref, packId), kind: g.kind, source, level: atLevel, ...(g.uses ? { uses: g.uses } : {}) });
    }
  };
  for (const cl of c.classes) {
    const cls = reg.getKind(cl.classRef, "class");
    const sub = cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined;
    if (cls) add(cls.grantedSpells, cl.level, cls.packId, cls.name);
    if (sub) add(sub.grantedSpells, cl.level, sub.packId, sub.name);
  }
  const species = c.speciesRef ? reg.getKind(c.speciesRef, "species") : undefined;
  if (species) add(species.grantedSpells, level, species.packId, species.name, c.speciesVariantId);
  const bg = c.backgroundRef ? reg.getKind(c.backgroundRef, "background") : undefined;
  const featRefs = [...(bg?.featRef ? [bg.featRef.includes(":") ? bg.featRef : `${bg.packId}:${bg.featRef}`] : []), ...c.feats.map((f) => f.ref)];
  for (const ref of featRefs) {
    const f = reg.getKind(ref, "feat");
    if (f) add(f.grantedSpells, level, f.packId, f.name);
  }
  // Same spell from two sources: keep the first.
  return out.filter((g, i) => out.findIndex((x) => x.ref === g.ref) === i && reg.getKind(g.ref, "spell"));
}

/** Spells that can be cast a number of times without a slot: a lineage's, Hunter's Mark, a Mystic Arcanum. */
export function freeCasts(c: Character, reg: ContentRegistry): (Pick<GrantedSpell, "ref" | "source" | "level"> & { uses: NonNullable<GrantedSpells["uses"]> })[] {
  const given = grantedSpells(c, reg).flatMap((g) => (g.uses ? [{ ...g, uses: g.uses }] : []));
  const picked = spellChoiceSlots(c, reg).flatMap((s) => (s.uses ? s.chosen.map((ref) => ({ ref, source: s.source, level: s.classLevel, uses: s.uses! })) : []));
  return [...given, ...picked].filter((x, i, all) => !!reg.getKind(x.ref, "spell")?.level && all.findIndex((y) => y.ref === x.ref) === i);
}

export interface SpellChoiceSlot {
  id: string;
  source: string;
  classLevel: number;
  uses?: GrantedSpells["uses"];
  spellLevel: number;
  count: number;
  listRef: string;
  chosen: string[];
}

/** Extra spell picks (Mystic Arcanum...) from classes and subclasses at the current level. */
export function spellChoiceSlots(c: Character, reg: ContentRegistry): SpellChoiceSlot[] {
  const out: SpellChoiceSlot[] = [];
  for (const cl of c.classes) {
    for (const src of [reg.getKind(cl.classRef, "class"), cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined]) {
      if (!src) continue;
      for (const ch of src.spellChoices) {
        if (ch.level > cl.level) continue;
        const id = `${src.ref}@${ch.level}`;
        out.push({
          id,
          source: ch.source,
          classLevel: cl.level,
          ...(ch.uses ? { uses: ch.uses } : {}),
          spellLevel: ch.spellLevel,
          count: ch.count,
          listRef: resolveClassRef(ch.listRef ?? cl.classRef, src.packId, reg),
          chosen: c.spells.filter((s) => s.kind === "choice" && s.choiceId === id).map((s) => s.ref),
        });
      }
    }
  }
  return out;
}

export function spellChoiceOptions(c: Character, slot: SpellChoiceSlot, reg: ContentRegistry) {
  const taken = new Set([...c.spells.map((s) => s.ref), ...givenSpells(c, reg).keys()]);
  return reg
    .all("spell")
    .filter((sp) => sp.level === slot.spellLevel && !taken.has(sp.ref))
    .filter((sp) => onSpellList(sp, slot.listRef, reg))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function chooseSpell(c: Character, slot: SpellChoiceSlot, ref: string, reg: ContentRegistry): Character {
  if (slot.chosen.length >= slot.count) throw new Error(`${slot.source}: nothing left to choose.`);
  if (!spellChoiceOptions(c, slot, reg).some((s) => s.ref === ref)) throw new Error("That spell isn't available here.");
  return { ...c, spells: [...c.spells, { ref, source: slot.id.split("@")[0], kind: "choice", choiceId: slot.id }], updatedAt: new Date().toISOString() };
}

export function unchooseSpell(c: Character, slot: SpellChoiceSlot, ref: string): Character {
  return { ...c, spells: c.spells.filter((s) => !(s.kind === "choice" && s.choiceId === slot.id && s.ref === ref)), updatedAt: new Date().toISOString() };
}
