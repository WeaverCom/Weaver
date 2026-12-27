/**
 * Attacks, derived from the inventory (equipped weapons), an Unarmed Strike, and the player's custom attacks.
 * Proficiency is matched against proficiency TEXT from any source, so packs can say "Martial weapons",
 * "Longswords" or "Martial weapons that have the Finesse or Light property" without code changes.
 */
import { abilityModifier, proficiencyBonus, totalLevel, type Character } from "./character";
import { masteryCheck } from "./masteries";
import { abilityScores, applies, collectModifiers, inventoryItem, modifierTotal } from "./modifiers";
import type { ContentRegistry, IndexedEntity } from "./registry";
import type { Ability, WeaponStyle } from "./schema";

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
  /** The lowest roll on the die that's a critical hit, when it isn't only 20. */
  critFrom?: number;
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

/** The ways of fighting (Martial Arts) that count now: no armor or shield worn. The die is the one for the class's level. */
function weaponStyles(c: Character, reg: ContentRegistry): (WeaponStyle & { size: number })[] {
  if (c.inventory.some((e) => e.equipped && inventoryItem(e, reg).def?.armor)) return [];
  return c.classes.flatMap((cl) =>
    [reg.getKind(cl.classRef, "class"), cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined].flatMap((src) =>
      (src?.features ?? []).flatMap((f) => (f.weaponStyle && f.level <= cl.level ? [{ ...f.weaponStyle, size: f.weaponStyle.die[Math.min(20, cl.level) - 1] }] : [])),
    ),
  );
}

const styleCovers = (style: WeaponStyle, def: IndexedEntity<"item">) =>
  style.weapons.some(
    (w) =>
      (!w.name || singular(w.name) === singular(def.name)) &&
      (!w.category || w.category === def.weapon?.category) &&
      (!w.kind || w.kind === def.weapon?.kind) &&
      w.with.every((p) => def.properties.includes(p)) &&
      !w.without.some((p) => def.properties.includes(p)),
  );

const averageOf = (dice: string) => {
  const m = /^(\d+)d(\d+)$/.exec(dice);
  return m ? (Number(m[1]) * (Number(m[2]) + 1)) / 2 : 0;
};

export function attacks(c: Character, reg: ContentRegistry, weaponProfs: string[]): Attack[] {
  const pb = proficiencyBonus(totalLevel(c));
  const mods = collectModifiers(c, reg);
  const scores = abilityScores(c, reg);
  const mod = (a: Ability) => abilityModifier(scores[a]);
  const styles = weaponStyles(c, reg);
  const better = (a: Ability, others: Ability[]) => others.reduce((best, x) => (mod(x) > mod(best) ? x : best), a);
  const crit = (ctx: { attack: "melee" | "ranged"; ability: Ability; itemEntryId: string }) => {
    // Ranges don't add up: the widest counts.
    const wider = Math.max(0, ...mods.filter((m) => applies(m, "critical", ctx)).map((m) => m.modifier.value));
    return wider ? { critFrom: 20 - wider } : {};
  };
  const out: Attack[] = [];
  const mastered = masteryCheck(c, reg);

  for (const entry of c.inventory) {
    if (!entry.equipped) continue;
    const { def, name } = inventoryItem(entry, reg);
    const w = def?.weapon;
    if (!def || !w) continue;
    const finesse = def.properties.includes("Finesse");
    const fits = styles.filter((s) => styleCovers(s, def));
    const ability = w.kind === "ranged" ? "dex" : better("str", [...(finesse ? (["dex"] as const) : []), ...fits.map((s) => s.ability)]);
    const styleDie = fits.map((s) => `1d${s.size}`).reduce((best, d) => (averageOf(d) > averageOf(best) ? d : best), w.damage);
    const proficient = weaponProficient(weaponProfs, def);
    const ctx = { attack: w.kind, itemEntryId: entry.id, ability };
    const atk = mod(ability) + (proficient ? pb : 0) + modifierTotal(mods, "attack", ctx).total;
    const dmgBonus = mod(ability) + modifierTotal(mods, "damage", ctx).total;
    const mastery = def.mastery && mastered(def) ? def.mastery : undefined;
    const notes = [
      w.versatile && averageOf(w.versatile) > averageOf(styleDie) && `Versatile ${w.versatile}${fmtMod(dmgBonus)}`,
      w.range && `Range ${w.range}`,
      def.properties.filter((p) => p !== "Versatile").join(", "),
      mastery && `Mastery: ${mastery}`,
      !proficient && "not proficient",
    ].filter(Boolean) as string[];
    out.push({
      id: entry.id,
      ref: def.ref,
      name,
      attackBonus: atk,
      damage: `${styleDie}${fmtMod(dmgBonus)} ${w.damageType}`.trim(),
      notes,
      proficient,
      ability,
      ...(mastery ? { mastery } : {}),
      ...crit(ctx),
    });
  }

  // Everyone can make an Unarmed Strike (2024): STR + PB to hit, 1 + STR bludgeoning.
  const bare = styles.filter((s) => s.unarmed);
  const unarmedAbility = better(
    "str",
    bare.map((s) => s.ability),
  );
  const unarmedDie = Math.max(0, ...bare.map((s) => s.size));
  const unarmedCtx = { attack: "melee" as const, itemEntryId: "unarmed", ability: unarmedAbility };
  const unarmedBonus = mod(unarmedAbility) + modifierTotal(mods, "damage", unarmedCtx).total;
  out.push({
    id: "unarmed",
    name: "Unarmed Strike",
    attackBonus: mod(unarmedAbility) + pb + modifierTotal(mods, "attack", unarmedCtx).total,
    damage: `${unarmedDie ? `1d${unarmedDie}${fmtMod(unarmedBonus)}` : Math.max(0, 1 + unarmedBonus)} bludgeoning`,
    notes: [],
    proficient: true,
    ability: unarmedAbility,
    ...crit(unarmedCtx),
  });

  c.custom.attacks.forEach((a, i) => out.push({ id: `custom:${i}`, name: a.name, attackBonus: a.attackBonus, damage: a.damage, notes: a.notes ? [a.notes] : [], proficient: true }));
  return out;
}
