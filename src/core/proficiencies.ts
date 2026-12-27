/** Armor, weapon, tool and saving throw proficiencies, as the text the packs write them in ("Martial weapons", "Longswords"). */
import { totalLevel, type Character } from "./character";
import type { ContentRegistry } from "./registry";
import { rulesetDef } from "./rulesets";
import { traitLevel, type Ability, type ProficiencyGrant } from "./schema";
import { t } from "../i18n";
import { txName } from "../i18n/content";

/** Proficiencies from class and subclass features, species traits and feats. */
export function grantedProficiencies(c: Character, reg: ContentRegistry) {
  const out = { armor: [] as string[], weapons: [] as string[], tools: [] as string[], saves: [] as Ability[] };
  const add = (g?: ProficiencyGrant) => {
    if (!g) return;
    out.armor.push(...g.armor);
    out.weapons.push(...g.weapons);
    out.tools.push(...g.tools);
    out.saves.push(...(g.saves ?? []));
  };
  const level = totalLevel(c);
  c.classes.forEach((cl) => {
    for (const src of [reg.getKind(cl.classRef, "class"), cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined]) {
      for (const f of src?.features ?? []) if (f.level <= cl.level) add(f.proficiencies);
    }
  });
  const species = c.speciesRef ? reg.getKind(c.speciesRef, "species") : undefined;
  if (species) {
    const variant = species.variants.find((v) => v.id === c.speciesVariantId);
    const replaced = new Set(variant?.replaces ?? []);
    for (const t of [...species.traits.filter((x) => !replaced.has(x.name)), ...(variant?.traits ?? [])]) if (traitLevel(t) <= level) add(t.proficiencies);
  }
  const bg = c.backgroundRef ? reg.getKind(c.backgroundRef, "background") : undefined;
  const refs = [...(bg?.featRef ? [bg.featRef.includes(":") ? bg.featRef : `${bg.packId}:${bg.featRef}`] : []), ...c.feats.map((f) => f.ref)];
  for (const r of refs) add(reg.getKind(r, "feat")?.proficiencies);
  return out;
}

/** Every weapon proficiency the character has: its first class's, those features give, and the player's own. */
export function weaponProficiencies(c: Character, reg: ContentRegistry): string[] {
  const start = c.classes[0] ? reg.getKind(c.classes[0].classRef, "class") : undefined;
  return [...new Set([...(start?.proficiencies.weapons ?? []), ...grantedProficiencies(c, reg).weapons, ...c.custom.proficiencies.weapons])];
}

/** Every armor proficiency the character has ("Light armor", "Shields"). */
export function armorProficiencies(c: Character, reg: ContentRegistry): string[] {
  const start = c.classes[0] ? reg.getKind(c.classes[0].classRef, "class") : undefined;
  return [...new Set([...(start?.proficiencies.armor ?? []), ...grantedProficiencies(c, reg).armor, ...c.custom.proficiencies.armor])];
}

/** Something worn without the training for it. */
export interface Untrained {
  ref: string;
  name: string;
  /** It spoils Strength and Dexterity rolls, and stops spells. If not, it's a shield that gives no Armor Class. */
  spoils: boolean;
}

export function untrainedArmor(c: Character, reg: ContentRegistry): Untrained[] {
  const known = armorProficiencies(c, reg).map((p) => p.toLowerCase());
  if (!c.classes.length) return [];
  return c.inventory.flatMap((e) => {
    const def = e.equipped && e.ref ? reg.getKind(e.ref, "item") : undefined;
    const type = def?.armor?.type;
    if (!def || !type) return [];
    const trained = known.some((p) => (type === "shield" ? /\bshields?\b/.test(p) : p.includes(type) || /\ball armor\b/.test(p) || p === def.name.toLowerCase()));
    return trained ? [] : [{ ref: def.ref, name: e.name || txName(def), spoils: type !== "shield" || !!rulesetDef(c.ruleset).shieldsAsArmor }];
  });
}

/** What that means, in words. Empty when there's nothing to say. */
export function untrainedText(worn: Untrained[]): string {
  const names = (list: Untrained[]) => list.map((u) => u.name).join(", ");
  const spoiled = worn.filter((u) => u.spoils);
  const idle = worn.filter((u) => !u.spoils);
  return [
    spoiled.length ? t("No training with {armor}: disadvantage on Strength and Dexterity rolls, and no spells.", { armor: names(spoiled) }) : "",
    idle.length ? t("No training with {armor}: it adds nothing to Armor Class.", { armor: names(idle) }) : "",
  ]
    .filter(Boolean)
    .join(" ");
}
