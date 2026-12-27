import { traitLevel } from "./schema";
/**
 * The modifier engine. Collects every Modifier that currently applies to a character, from any
 * source, and sums them for a given target and situation. Rules code never asks "is this the
 * Ring of Protection?": it asks "what modifies AC right now?".
 *
 * Sources: class/subclass features (up to the class level), species and lineage traits (up to
 * character level), feats (background + chosen), chosen options, inventory items (equipped, and
 * attuned when the item requires attunement) plus the entry's own modifiers, and custom modifiers.
 */
import { armorBurden, loadSpeedPenalty } from "./encumbrance";
import { abilityModifier, proficiencyBonus, totalLevel, type Character, type InventoryEntry } from "./character";
import type { ContentRegistry, IndexedEntity } from "./registry";
import type { Ability, Modifier, ModifierTarget } from "./schema";

export interface AppliedModifier {
  /** Its value worked out as a number. */
  modifier: Omit<Modifier, "value"> & { value: number };
  /** Where it comes from, for breakdowns ("Ring of Protection", "Archery"). */
  source: string;
  /** Inventory entry id when it comes from an item (its attack/damage modifiers apply only to that item). */
  itemEntryId?: string;
}

export interface ModifierContext {
  attack?: "melee" | "ranged";
  /** Whether body armor (not a shield) is worn. */
  armorWorn?: boolean;
  heavyArmor?: boolean;
  /** The save's ability, or the one an attack uses. */
  ability?: Ability;
  skill?: string;
  /** For attack/damage: the inventory entry making the attack. */
  itemEntryId?: string;
}

/** Item definition + whether its modifiers are active for this entry. */
export function inventoryItem(entry: InventoryEntry, reg: ContentRegistry) {
  const def = entry.ref ? reg.getKind(entry.ref, "item") : undefined;
  const needsAttunement = !!def && def.attunement !== false;
  const active = entry.equipped && (!needsAttunement || entry.attuned);
  return { def, active, name: entry.name || def?.name || "Item" };
}

type RawModifier = Omit<AppliedModifier, "modifier"> & { modifier: Modifier; level: number };

/** Every modifier that applies, as its source writes it. Not the ones that come from what's carried or worn being too heavy. */
function rawModifiers(c: Character, reg: ContentRegistry): RawModifier[] {
  const out: RawModifier[] = [];
  const level = totalLevel(c);
  const add = (mods: Modifier[] | undefined, source: string, itemEntryId?: string, lvl = level) => {
    for (const modifier of mods ?? []) out.push({ modifier, source, level: lvl, ...(itemEntryId ? { itemEntryId } : {}) });
  };

  for (const cl of c.classes) {
    for (const src of [reg.getKind(cl.classRef, "class"), cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined]) {
      for (const f of src?.features ?? [])
        if (f.level <= cl.level && (!f.toggle || c.play.toggles[`${src!.ref}#${f.name}`]))
          add(
            f.modifiers.filter((m) => (m.minLevel ?? 1) <= cl.level && cl.level <= (m.maxLevel ?? 20)),
            f.name,
            undefined,
            cl.level,
          );
    }
  }
  const species = c.speciesRef ? reg.getKind(c.speciesRef, "species") : undefined;
  if (species) {
    const variant = species.variants.find((v) => v.id === c.speciesVariantId);
    const replaced = new Set(variant?.replaces ?? []);
    for (const t of [...species.traits.filter((x) => !replaced.has(x.name)), ...(variant?.traits ?? [])]) if (traitLevel(t) <= level) add(t.modifiers, t.name);
  }
  const feat = (ref: string) => reg.getKind(ref, "feat");
  const bg = c.backgroundRef ? reg.getKind(c.backgroundRef, "background") : undefined;
  const bgFeat = bg?.featRef ? feat(bg.featRef.includes(":") ? bg.featRef : `${bg.packId}:${bg.featRef}`) : undefined;
  if (bgFeat) add(bgFeat.modifiers, bgFeat.name);
  for (const f of c.feats) {
    const def = feat(f.ref);
    if (def) add(def.modifiers, def.name);
  }
  for (const o of c.optionalFeatures) {
    const def = reg.get(o.ref) as IndexedEntity<"optional-feature"> | IndexedEntity<"feat"> | undefined;
    if (def && "modifiers" in def) add(def.modifiers, def.name);
  }
  for (const entry of c.inventory) {
    const { def, active, name } = inventoryItem(entry, reg);
    if (!active) continue;
    add(def?.modifiers, name, entry.id);
    add(entry.modifiers, name, entry.id);
  }
  for (const e of c.play.effects) add(e.modifiers, e.name);
  add(c.custom.modifiers, "Custom");
  return out;
}

const numberOf = (m: RawModifier, c: Character, scores: Scores): number => {
  const v = m.modifier.value;
  if (typeof v === "number") return v;
  if (v === "proficiency") return proficiencyBonus(totalLevel(c));
  if (v === "level") return m.level;
  return Math.max(v.min, abilityModifier(scores[v.ability]));
};

type Scores = Character["abilityScores"];
const scoresOf = new WeakMap<Character, { reg: ContentRegistry; scores: Scores }>();

/**
 * The ability scores in play: the ones chosen, with what features and worn items do to them (a belt of giant
 * strength). Choosing scores, feats and classes goes by the chosen ones (`c.abilityScores`).
 */
export function abilityScores(c: Character, reg: ContentRegistry): Scores {
  const known = scoresOf.get(c);
  if (known?.reg === reg) return known.scores;
  const mods = rawModifiers(c, reg).filter((m) => m.modifier.target === "score" && m.modifier.ability);
  let scores = c.abilityScores;
  // Added first, then "your Strength is 21": a belt doesn't stack with what it replaces.
  for (const op of ["add", "minimum"] as const) {
    for (const m of mods.filter((x) => (x.modifier.op ?? "add") === op)) {
      const a = m.modifier.ability!;
      const now = scores[a];
      const n = numberOf(m, c, c.abilityScores);
      const next = op === "minimum" ? Math.max(now, n) : n > 0 ? Math.max(now, Math.min(m.modifier.max ?? 30, now + n)) : now + n;
      scores = { ...scores, [a]: Math.min(30, Math.max(1, next)) };
    }
  }
  scoresOf.set(c, { reg, scores });
  return scores;
}

export function collectModifiers(c: Character, reg: ContentRegistry): AppliedModifier[] {
  const scores = abilityScores(c, reg);
  const out: AppliedModifier[] = rawModifiers(c, reg).map(({ level: _, ...m }, i, all) => ({ ...m, modifier: { ...m.modifier, value: numberOf(all[i], c, scores) } }));
  const slower = (feet: number, source: string, note: string) => out.push({ modifier: { target: "speed", value: -feet, note }, source });
  const load = loadSpeedPenalty(c, reg);
  if (load) slower(load, "Encumbered", "Heavy load");
  const armor = armorBurden(c, reg);
  if (armor?.speedPenalty) slower(armor.speedPenalty, armor.name, `Needs Strength ${armor.needs}`);
  return out;
}

/** Does this modifier apply in this situation? */
export function applies(m: AppliedModifier, target: ModifierTarget, ctx: ModifierContext): boolean {
  const mod = m.modifier;
  if (mod.target !== target) return false;
  // An item's attack/damage modifiers belong to that item only (a +1 sword doesn't improve your bow).
  if ((target === "attack" || target === "damage") && m.itemEntryId && m.itemEntryId !== ctx.itemEntryId) return false;
  if (mod.when?.attack && mod.when.attack !== ctx.attack) return false;
  if (mod.when?.armor === "not-heavy" ? ctx.heavyArmor : mod.when?.armor && mod.when.armor !== (ctx.armorWorn ? "worn" : "none")) return false;
  if (mod.when?.ability && mod.when.ability !== ctx.ability) return false;
  if (target === "save" && mod.ability && mod.ability !== ctx.ability) return false;
  if (target === "skill" && mod.skill && mod.skill.toLowerCase() !== ctx.skill?.toLowerCase()) return false;
  return true;
}

export function modifierTotal(all: AppliedModifier[], target: ModifierTarget, ctx: ModifierContext): { total: number; parts: { source: string; value: number }[] } {
  const parts = all.filter((m) => applies(m, target, ctx)).map((m) => ({ source: m.source, value: m.modifier.value }));
  return { total: parts.reduce((n, p) => n + p.value, 0), parts };
}

/** Short human text for a modifier ("+2 attack (ranged)"), used in editors and breakdowns. */
export function describeModifier(m: Modifier): string {
  if (m.target === "critical" && typeof m.value === "number") return `critical hits on ${20 - m.value}-20`;
  const n = typeof m.value === "object" ? `${m.value.ability.toUpperCase()} modifier` : m.value === "proficiency" ? "PB" : m.value;
  const v = typeof n === "number" && n < 0 ? String(n) : `+${n}`;
  if (m.target === "score") return `${m.ability?.toUpperCase() ?? "?"} ${m.op === "minimum" ? `at least ${n}` : v}${m.max ? ` (up to ${m.max})` : ""}`;
  const armor = { worn: "in armor", none: "unarmored", "not-heavy": "not in heavy armor" };
  const scope = [m.ability && `${m.ability.toUpperCase()} save`, m.skill, m.when?.attack, m.when?.ability && `with ${m.when.ability.toUpperCase()}`, m.when?.armor && armor[m.when.armor]].filter(
    Boolean,
  );
  return `${v} ${m.target}${scope.length ? ` (${scope.join(", ")})` : ""}`;
}
