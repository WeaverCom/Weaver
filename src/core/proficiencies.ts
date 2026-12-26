/** Armor, weapon and tool proficiencies, as the text the packs write them in ("Martial weapons", "Longswords"). */
import { totalLevel, type Character } from "./character";
import type { ContentRegistry } from "./registry";
import { traitLevel } from "./schema";

/** Armor/weapon/tool proficiencies from class and subclass features, species traits and feats. */
export function grantedProficiencies(c: Character, reg: ContentRegistry) {
  const out = { armor: [] as string[], weapons: [] as string[], tools: [] as string[] };
  const add = (g?: { armor: string[]; weapons: string[]; tools: string[] }) => {
    if (!g) return;
    out.armor.push(...g.armor);
    out.weapons.push(...g.weapons);
    out.tools.push(...g.tools);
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
