/**
 * Attacks, derived from the inventory (equipped weapons), an Unarmed Strike, and the player's custom attacks.
 * Proficiency is matched against proficiency TEXT from any source, so packs can say "Martial weapons",
 * "Longswords" or "Martial weapons that have the Finesse or Light property" without code changes.
 */
import { abilityModifier, proficiencyBonus, totalLevel, type Character } from "./character";
import { masteryCheck } from "./masteries";
import { collectModifiers, inventoryItem, modifierTotal } from "./modifiers";
import type { ContentRegistry, IndexedEntity } from "./registry";
import type { Ability } from "./schema";

export interface Attack {
  name: string;
  /** Inventory entry id, or "unarmed" / "custom:<i>". */
  id: string;
  attackBonus: number;
  damage: string;
  /** e.g. "Versatile 1d10+3", "Range 80/320", "Mastery: Sap". */
  notes: string[];
  proficient: boolean;
  ability?: Ability;
  /** The mastery property the character can use with it. */
  mastery?: string;
  /** The item's pack entry, to open its rules text. */
  ref?: string;
}

const singular = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim().replace(/e?s$/, "");

/** Does any proficiency string cover this weapon? */
export function weaponProficient(profs: string[], weapon: IndexedEntity<"item">): boolean {
  const w = weapon.weapon;
  if (!w) return false;
  const props = weapon.properties.map((p) => p.toLowerCase());
  return profs.some((raw) => {
    const p = raw.toLowerCase().trim();
    const cat = p.match(/^(simple|martial) weapons?\b(.*)$/);
    if (cat) {
      if (cat[1] !== w.category) return false;
      const rest = cat[2].match(/(?:that )?(?:have|with) the (.+?) propert/);
      if (!rest) return cat[2].trim() === "";
      const needed = rest[1]
        .split(/,| or | and /)
        .map((x) => x.trim())
        .filter(Boolean);
      return needed.some((n) => props.includes(n));
    }
    return singular(p) === singular(weapon.name);
  });
}

const fmtMod = (n: number) => (n === 0 ? "" : n > 0 ? `+${n}` : String(n));

export function attacks(c: Character, reg: ContentRegistry, weaponProfs: string[]): Attack[] {
  const pb = proficiencyBonus(totalLevel(c));
  const mods = collectModifiers(c, reg);
  const mod = (a: Ability) => abilityModifier(c.abilityScores[a]);
  const out: Attack[] = [];
  const mastered = masteryCheck(c, reg);

  for (const entry of c.inventory) {
    if (!entry.equipped) continue;
    const { def, name } = inventoryItem(entry, reg);
    const w = def?.weapon;
    if (!def || !w) continue;
    const finesse = def.properties.includes("Finesse");
    const ability: Ability = w.kind === "ranged" ? "dex" : finesse && mod("dex") > mod("str") ? "dex" : "str";
    const proficient = weaponProficient(weaponProfs, def);
    const ctx = { attack: w.kind, itemEntryId: entry.id } as const;
    const atk = mod(ability) + (proficient ? pb : 0) + modifierTotal(mods, "attack", ctx, c).total;
    const dmgBonus = mod(ability) + modifierTotal(mods, "damage", ctx, c).total;
    const mastery = def.mastery && mastered(def) ? def.mastery : undefined;
    const notes = [
      w.versatile && `Versatile ${w.versatile}${fmtMod(dmgBonus)}`,
      w.range && `Range ${w.range}`,
      def.properties.filter((p) => p !== "Versatile").join(", "),
      mastery && `Mastery: ${mastery}`,
      !proficient && "not proficient",
    ].filter(Boolean) as string[];
    out.push({ id: entry.id, ref: def.ref, name, attackBonus: atk, damage: `${w.damage}${fmtMod(dmgBonus)} ${w.damageType}`.trim(), notes, proficient, ability, ...(mastery ? { mastery } : {}) });
  }

  // Everyone can make an Unarmed Strike (2024): STR + PB to hit, 1 + STR bludgeoning.
  const unarmedCtx = { attack: "melee" as const, itemEntryId: "unarmed" };
  out.push({
    id: "unarmed",
    name: "Unarmed Strike",
    attackBonus: mod("str") + pb + modifierTotal(mods, "attack", unarmedCtx, c).total,
    damage: `${Math.max(0, 1 + mod("str") + modifierTotal(mods, "damage", unarmedCtx, c).total)} bludgeoning`,
    notes: [],
    proficient: true,
    ability: "str",
  });

  c.custom.attacks.forEach((a, i) => out.push({ id: `custom:${i}`, name: a.name, attackBonus: a.attackBonus, damage: a.damage, notes: a.notes ? [a.notes] : [], proficient: true }));
  return out;
}
