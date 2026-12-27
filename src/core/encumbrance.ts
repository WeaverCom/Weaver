/**
 * Optional carrying rules. Off by default. Weight comes from the items' own data, coins weigh 50 to the
 * pound, and things stored in an extradimensional bag or carried by a companion weigh nothing on the
 * character. "Variant" follows the 5e variant rule: over 5 x STR slows you by 10 feet, over 10 x STR by 20
 * feet and gives disadvantage on checks, attacks and some saves; "standard" only tracks the limit (STR x 15).
 */
import type { Character } from "./character";
import { abilityScores } from "./modifiers";
import type { ContentRegistry } from "./registry";

export type LoadLevel = "light" | "encumbered" | "heavy" | "over";

/** Bags whose contents don't count: they hold more than they weigh. */
const EXTRADIMENSIONAL = /bag of holding|handy haversack|portable hole/i;

export interface CarryReport {
  mode: Character["encumbrance"];
  /** Pounds on the character. */
  carried: number;
  /** STR x 15, doubled for a build that counts as a size larger. */
  capacity: number;
  level: LoadLevel;
  /** Feet of speed lost. */
  speedPenalty: number;
  /** Disadvantage on ability checks, attacks and STR/DEX/CON saves. */
  disadvantage: boolean;
  lines: { id: string; name: string; weight: number }[];
}

const weightOf = (reg: ContentRegistry, entry: Character["inventory"][number]) => {
  const def = entry.ref ? reg.getKind(entry.ref, "item") : undefined;
  return (def?.weight ?? 0) * entry.quantity;
};

/** Is this entry's weight carried by the character (not by a mount, nor inside an extradimensional bag)? */
function onCharacter(c: Character, reg: ContentRegistry, entry: Character["inventory"][number], depth = 0): boolean {
  if (!entry.inside) return true;
  if (c.companions.some((x) => x.id === entry.inside)) return false;
  const holder = c.inventory.find((e) => e.id === entry.inside);
  if (!holder || depth > 5) return true;
  const name = holder.name || (holder.ref ? reg.get(holder.ref)?.name : "") || "";
  if (EXTRADIMENSIONAL.test(name)) return false;
  return onCharacter(c, reg, holder, depth + 1);
}

/** Does the species count as a larger size for carrying (Powerful Build)? */
function largerBuild(c: Character, reg: ContentRegistry): boolean {
  const species = c.speciesRef ? reg.getKind(c.speciesRef, "species") : undefined;
  return !!species?.traits.some((t) => /counts? as one size larger when determining your carrying capacity|carrying capacity.*one size larger/i.test(t.description));
}

export function carryReport(c: Character, reg: ContentRegistry): CarryReport {
  const mode = c.encumbrance;
  const lines = c.inventory
    .filter((e) => onCharacter(c, reg, e))
    .map((e) => ({ id: e.id, name: e.name || (e.ref ? reg.get(e.ref)?.name : "") || "?", weight: weightOf(reg, e) }))
    .filter((l) => l.weight > 0);
  const coins = Object.values(c.coins).reduce((n, v) => n + v, 0) / 50;
  const carried = Math.round((lines.reduce((n, l) => n + l.weight, 0) + coins) * 10) / 10;
  const str = abilityScores(c, reg).str;
  const capacity = str * 15 * (largerBuild(c, reg) ? 2 : 1);
  const base = str * (largerBuild(c, reg) ? 2 : 1);
  let level: LoadLevel = "light";
  let speedPenalty = 0;
  let disadvantage = false;
  if (mode === "variant") {
    if (carried > capacity) level = "over";
    else if (carried > base * 10) (level = "heavy"), (speedPenalty = 20), (disadvantage = true);
    else if (carried > base * 5) (level = "encumbered"), (speedPenalty = 10);
  } else if (mode === "standard" && carried > capacity) level = "over";
  return { mode, carried, capacity, level, speedPenalty, disadvantage, lines };
}

/** What the worn armor costs its wearer: speed when it's too heavy for them, and a quiet step. */
export interface ArmorBurden {
  ref: string;
  name: string;
  /** Strength it needs, when the wearer has less. */
  needs?: number;
  /** Feet of speed lost. */
  speedPenalty: number;
  /** Disadvantage on Stealth. */
  stealth: boolean;
}

/** Species text that spares its people the weight of armor. */
const ARMOR_NO_SLOWER = /speed (?:is not|isn['’]t) reduced by wearing heavy armor/i;

export function armorBurden(c: Character, reg: ContentRegistry): ArmorBurden | undefined {
  for (const e of c.inventory) {
    const def = e.equipped && e.ref ? reg.getKind(e.ref, "item") : undefined;
    if (!def?.armor || def.armor.type === "shield") continue;
    const species = c.speciesRef ? reg.getKind(c.speciesRef, "species") : undefined;
    // The variant carrying rule goes by weight instead of the armor's own Strength number.
    const slow = !!def.armor.strength && abilityScores(c, reg).str < def.armor.strength && c.encumbrance !== "variant" && !species?.traits.some((t) => ARMOR_NO_SLOWER.test(t.description));
    return { ref: def.ref, name: e.name || def.name, ...(slow ? { needs: def.armor.strength } : {}), speedPenalty: slow ? 10 : 0, stealth: !!def.armor.stealthDisadvantage };
  }
  return undefined;
}

/** Speed lost to the load, as a modifier-style number for the sheet (0 when the rules are off). */
export const loadSpeedPenalty = (c: Character, reg: ContentRegistry): number => (c.encumbrance === "variant" ? carryReport(c, reg).speedPenalty : 0);
