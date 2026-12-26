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
import { proficiencyBonus, totalLevel, type Character, type InventoryEntry } from "./character";
import type { ContentRegistry, IndexedEntity } from "./registry";
import type { Ability, Modifier, ModifierTarget } from "./schema";

export interface AppliedModifier {
  modifier: Modifier;
  /** Where it comes from, for breakdowns ("Ring of Protection", "Archery"). */
  source: string;
  /** Inventory entry id when it comes from an item (its attack/damage modifiers apply only to that item). */
  itemEntryId?: string;
}

export interface ModifierContext {
  attack?: "melee" | "ranged";
  /** Whether body armor (not a shield) is worn. */
  armorWorn?: boolean;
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

export function collectModifiers(c: Character, reg: ContentRegistry): AppliedModifier[] {
  const out: AppliedModifier[] = [];
  const add = (mods: Modifier[] | undefined, source: string, itemEntryId?: string) => {
    for (const modifier of mods ?? []) out.push({ modifier, source, ...(itemEntryId ? { itemEntryId } : {}) });
  };
  const level = totalLevel(c);

  for (const cl of c.classes) {
    for (const src of [reg.getKind(cl.classRef, "class"), cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined]) {
      for (const f of src?.features ?? [])
        if (f.level <= cl.level && (!f.toggle || c.play.toggles[`${src!.ref}#${f.name}`]))
          add(
            f.modifiers.filter((m) => (m.minLevel ?? 1) <= cl.level && cl.level <= (m.maxLevel ?? 20)),
            f.name,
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
  const load = loadSpeedPenalty(c, reg);
  if (load) add([{ target: "speed", value: -load, note: "Heavy load" }], "Encumbered");
  const armor = armorBurden(c, reg);
  if (armor?.speedPenalty) add([{ target: "speed", value: -armor.speedPenalty, note: `Needs Strength ${armor.needs}` }], armor.name);
  add(c.custom.modifiers, "Custom");
  return out;
}

/** Does this modifier apply in this situation? */
export function applies(m: AppliedModifier, target: ModifierTarget, ctx: ModifierContext): boolean {
  const mod = m.modifier;
  if (mod.target !== target) return false;
  // An item's attack/damage modifiers belong to that item only (a +1 sword doesn't improve your bow).
  if ((target === "attack" || target === "damage") && m.itemEntryId && m.itemEntryId !== ctx.itemEntryId) return false;
  if (mod.when?.attack && mod.when.attack !== ctx.attack) return false;
  if (mod.when?.armor && mod.when.armor !== (ctx.armorWorn ? "worn" : "none")) return false;
  if (target === "save" && mod.ability && mod.ability !== ctx.ability) return false;
  if (target === "skill" && mod.skill && mod.skill.toLowerCase() !== ctx.skill?.toLowerCase()) return false;
  return true;
}

export function modifierTotal(all: AppliedModifier[], target: ModifierTarget, ctx: ModifierContext, c: Character): { total: number; parts: { source: string; value: number }[] } {
  const pb = proficiencyBonus(totalLevel(c));
  const parts = all.filter((m) => applies(m, target, ctx)).map((m) => ({ source: m.source, value: m.modifier.value === "proficiency" ? pb : m.modifier.value }));
  return { total: parts.reduce((n, p) => n + p.value, 0), parts };
}

/** Short human text for a modifier ("+2 attack (ranged)"), used in editors and breakdowns. */
export function describeModifier(m: Modifier): string {
  const v = m.value === "proficiency" ? "+PB" : m.value >= 0 ? `+${m.value}` : String(m.value);
  const scope = [m.ability && `${m.ability.toUpperCase()} save`, m.skill, m.when?.attack, m.when?.armor === "worn" ? "in armor" : m.when?.armor === "none" ? "unarmored" : ""].filter(Boolean);
  return `${v} ${m.target}${scope.length ? ` (${scope.join(", ")})` : ""}`;
}
