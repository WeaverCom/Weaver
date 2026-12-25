/**
 * The character sheet as data. Everything is derived from the character + the enabled packs,
 * with no knowledge of any specific class, species or book, so content from expansions and
 * user packs shows up automatically. The player's own `custom` additions are folded in last.
 */
import { nameFromRef } from "./registry";
import { knownLanguages } from "./languages";
import { traitLevel } from "./schema";
import { ABILITIES, ABILITY_NAMES } from "./abilities";
import { abilityModifier, proficiencyBonus, totalLevel, type Character } from "./character";
import { featSlots } from "./feats";
import { hitPoints } from "./hp";
import type { ContentRegistry } from "./registry";
import type { Ability, AcFormula, ModifierTarget } from "./schema";
import type { IndexedEntity } from "./registry";
import { collectModifiers, inventoryItem, modifierTotal, type ModifierContext } from "./modifiers";
import { attacks, type Attack } from "./attacks";
import { passivePerception, skillRows, type SkillRow } from "./skills";
import { castingSources, chosenSpells, grantedSpells, spellChoiceSlots, spellSlots, type CastingSource, type SpellSlots } from "./spellcasting";
import { t } from "../i18n";
import { tx, txName } from "../i18n/content";

/** Something the sheet names, with the pack entry behind it when there is one (to open its rules text). */
export interface Named {
  name: string;
  ref?: string;
}

export interface SheetFeature {
  name: string;
  /** The pack entry, when the feature is one (a feat, a class option). */
  ref?: string;
  description: string;
  /** Where it comes from, e.g. "Bard 2", "Elf", "Custom". */
  source: string;
}

export interface SheetFeatureGroup {
  id: string;
  title: string;
  items: SheetFeature[];
  /** What this source gives at a later level, not yet usable (shown greyed, "from level 3"). */
  later?: { name: string; level: number }[];
}

export interface AcOption {
  /** Stable id used to remember the player's choice. */
  id: string;
  label: string;
  value: number;
}

export interface SheetModel {
  header: {
    name: string;
    level: number;
    proficiencyBonus: number;
    classes: { name: string; level: number; subclass?: string }[];
    species?: string;
    lineage?: string;
    background?: string;
    size?: string;
    /** Pack entries behind the header's words, to open their rules text. */
    refs: { classes: Named[]; species?: Named; background?: Named };
  };
  abilities: { ability: Ability; name: string; score: number; modifier: number; save: number; saveProficient: boolean }[];
  combat: {
    maxHp: number;
    ac: number;
    acSource: string;
    /** Unarmored formulas the player may pick from (best one is used by default). */
    acOptions: AcOption[];
    initiative: number;
    speed: number;
    hitDice: string[];
    passivePerception: number;
  };
  attacks: Attack[];
  skills: (SkillRow & { ref?: string })[];
  spellcasting: {
    slots: SpellSlots;
    sources: (CastingSource & { cantripNames: string[]; preparedNames: string[]; cantripSpells: Named[]; preparedSpells: Named[] })[];
    /** Always-prepared / lineage spells (don't count against limits). */
    granted: { name: string; ref: string; kind: string; source: string }[];
    /** Extra picks like Mystic Arcanum. */
    choices: { source: string; spellLevel: number; names: string[]; spells: Named[] }[];
  };
  features: SheetFeatureGroup[];
  proficiencies: { armor: string[]; weapons: string[]; tools: string[]; languages: string[] };
  inventory: { name: string; ref?: string; quantity: number; equipped: boolean; attuned: boolean; active: boolean; notes: string }[];
  story: Character["story"];
  notes: string;
  coins: Character["coins"];
}

const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];

/** A ref as the sheet shows it: its entry's name (the ref itself when the entry is missing), and the ref when it resolves. */
const named = (reg: ContentRegistry, ref: string): Named => {
  const e = reg.get(ref);
  return e ? { name: e.name, ref: e.ref } : { name: nameFromRef(ref) };
};

/** Every feature/trait the character has, grouped by where it comes from. */
export function featureGroups(c: Character, reg: ContentRegistry): SheetFeatureGroup[] {
  const groups: SheetFeatureGroup[] = [];
  const level = totalLevel(c);
  for (const cl of c.classes) {
    const cls = reg.getKind(cl.classRef, "class");
    if (cls) {
      groups.push({
        id: `class:${cls.ref}`,
        title: t("{name} features", { name: txName(cls) }),
        items: cls.features.filter((f) => f.level <= cl.level).map((f) => ({ name: f.name, description: f.description, source: `${txName(cls)} ${f.level}` })),
      });
    }
    const sub = cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined;
    if (sub) {
      groups.push({
        id: `subclass:${sub.ref}`,
        title: t("{name} features", { name: txName(sub) }),
        items: sub.features.filter((f) => f.level <= cl.level).map((f) => ({ name: f.name, description: f.description, source: `${txName(sub)} ${f.level}` })),
      });
    }
  }
  const species = c.speciesRef ? reg.getKind(c.speciesRef, "species") : undefined;
  if (species) {
    const variant = species.variants.find((v) => v.id === c.speciesVariantId);
    const replaced = new Set(variant?.replaces ?? []);
    const all = [...species.traits.filter((x) => !replaced.has(x.name)), ...(variant?.traits ?? [])];
    const traits = all.filter((x) => traitLevel(x) <= level);
    const later = all.filter((x) => traitLevel(x) > level).map((x) => ({ name: x.name, level: traitLevel(x) }));
    const shown = tx(species);
    const lineage = shown.variants.find((v) => v.id === variant?.id)?.name;
    groups.push({
      id: `species:${species.ref}`,
      title: t("{name} traits", { name: `${shown.name}${lineage ? ` (${lineage})` : ""}` }),
      items: traits.map((x) => ({ name: x.name, description: x.description, source: shown.name })),
      ...(later.length ? { later } : {}),
    });
  }
  const feats: SheetFeature[] = [];
  const bg = c.backgroundRef ? reg.getKind(c.backgroundRef, "background") : undefined;
  if (bg?.features?.length) {
    groups.push({
      id: `background:${bg.ref}`,
      title: t("{name} background", { name: txName(bg) }),
      items: bg.features!.map((f) => ({ name: f.name, description: f.description, source: txName(bg) })),
    });
  }
  if (bg?.featRef) {
    const f = reg.get(bg.featRef.includes(":") ? bg.featRef : `${bg.packId}:${bg.featRef}`);
    if (f) feats.push({ name: `${f.name}${bg.featNote ? ` (${bg.featNote})` : ""}`, ref: f.ref, description: f.description, source: t("{name} background", { name: txName(bg) }) });
  }
  for (const slot of featSlots(c, reg)) {
    const f = slot.chosen ? reg.get(slot.chosen.ref) : undefined;
    if (f) feats.push({ name: f.name, ref: f.ref, description: f.description, source: slot.type === "origin" ? slot.className : `${slot.className} ${slot.level}` });
  }
  if (feats.length) groups.push({ id: "feats", title: t("Feats"), items: feats });
  const options = c.optionalFeatures
    .map((o) => ({ o, e: reg.get(o.ref) }))
    .filter((x) => x.e)
    .map(({ o, e }) => ({ name: e!.name, ref: e!.ref, description: e!.description, source: o.group }));
  if (options.length) groups.push({ id: "options", title: t("Options"), items: options });
  if (c.custom.features.length) {
    groups.push({ id: "custom", title: t("Custom features"), items: c.custom.features.map((f) => ({ ...f })) });
  }
  return groups.filter((g) => g.items.length);
}

/** Unarmored AC formulas from any feature or trait the character has (Unarmored Defense, Draconic Resilience...). */
function acFormulas(c: Character, reg: ContentRegistry): { id: string; label: string; formula: AcFormula }[] {
  const out: { id: string; label: string; formula: AcFormula }[] = [];
  for (const cl of c.classes) {
    for (const src of [reg.getKind(cl.classRef, "class"), cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined]) {
      for (const f of src?.features ?? []) {
        if (f.acFormula && f.level <= cl.level) out.push({ id: `${src!.ref}#${f.name}`, label: f.name, formula: f.acFormula });
      }
    }
  }
  return out;
}

/** Equipped body armor and shield from the inventory (first of each). */
export function wornArmor(c: Character, reg: ContentRegistry) {
  let armor: { name: string; armor: NonNullable<IndexedEntity<"item">["armor"]> } | undefined;
  let shield: { name: string; armor: NonNullable<IndexedEntity<"item">["armor"]> } | undefined;
  for (const e of c.inventory) {
    if (!e.equipped) continue;
    const { def, name } = inventoryItem(e, reg);
    if (!def?.armor) continue;
    if (def.armor.type === "shield") shield ??= { name, armor: def.armor };
    else armor ??= { name, armor: def.armor };
  }
  return { armor, shield };
}

export function armorClass(c: Character, reg: ContentRegistry): { value: number; source: string; options: AcOption[] } {
  const mod = (a: Ability) => abilityModifier(c.abilityScores[a]);
  const dex = mod("dex");
  const { armor, shield: shieldItem } = wornArmor(c, reg);
  const shield = shieldItem ? shieldItem.armor.base + shieldItem.armor.bonus : 0;

  const formulas = acFormulas(c, reg);
  const options: AcOption[] = [
    { id: "unarmored", label: t("Unarmored (10 + DEX)"), value: 10 + dex + shield },
    ...formulas.map((f) => ({
      id: f.id,
      label: `${f.label} (${f.formula.base} + ${f.formula.abilities.map((a) => a.toUpperCase()).join(" + ")})`,
      value: f.formula.base + f.formula.abilities.reduce((n, a) => n + mod(a), 0) + (f.formula.allowsShield ? shield : 0),
    })),
  ];

  let value: number;
  let source: string;
  if (armor) {
    const dexPart = armor.armor.type === "light" ? dex : armor.armor.type === "medium" ? Math.min(dex, 2) : 0;
    value = armor.armor.base + armor.armor.bonus + dexPart + shield;
    source = `${armor.name}${shieldItem ? ` + ${shieldItem.name}` : ""}`;
  } else {
    const chosen = options.find((o) => o.id === c.equipment.acFormula);
    const best = chosen ?? options.reduce((a, b) => (b.value > a.value ? b : a));
    value = best.value;
    const shieldCounts = best.id === "unarmored" || formulas.find((f) => f.id === best.id)?.formula.allowsShield;
    source = `${best.label}${shieldItem && shieldCounts ? ` + ${shieldItem.name}` : ""}`;
  }
  const extra = modifierTotal(collectModifiers(c, reg), "ac", { armorWorn: !!armor }, c);
  for (const p of extra.parts) source += ` ${p.value >= 0 ? "+" : ""}${p.value} ${p.source}`;
  return { value: value + extra.total, source, options };
}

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

export function deriveSheet(c: Character, reg: ContentRegistry): SheetModel {
  const level = totalLevel(c);
  const pb = proficiencyBonus(level);
  const start = c.classes[0] ? reg.getKind(c.classes[0].classRef, "class") : undefined;
  const species = c.speciesRef ? reg.getKind(c.speciesRef, "species") : undefined;
  const bg = c.backgroundRef ? reg.getKind(c.backgroundRef, "background") : undefined;
  const saveProfs = new Set<Ability>([...(start?.savingThrows ?? []), ...c.custom.proficiencies.saves]);
  const ac = armorClass(c, reg);
  const mods = collectModifiers(c, reg);
  const armorWorn = !!wornArmor(c, reg).armor;
  const total = (target: ModifierTarget, ctx: ModifierContext = {}) => modifierTotal(mods, target, { armorWorn, ...ctx }, c).total;
  const granted = grantedProficiencies(c, reg);
  const proficiencies = {
    armor: uniq([...(start?.proficiencies.armor ?? []), ...granted.armor, ...c.custom.proficiencies.armor]),
    weapons: uniq([...(start?.proficiencies.weapons ?? []), ...granted.weapons, ...c.custom.proficiencies.weapons]),
    tools: uniq([...(start?.proficiencies.tools ?? []), ...(bg?.toolProficiencies ?? []), ...granted.tools, ...c.custom.proficiencies.tools]),
    languages: knownLanguages(c, reg).map((l) => l.name),
  };

  return {
    header: {
      name: c.name,
      level,
      proficiencyBonus: pb,
      classes: c.classes.map((cl) => ({
        name: reg.get(cl.classRef)?.name ?? nameFromRef(cl.classRef),
        level: cl.level,
        ...(cl.subclassRef ? { subclass: reg.get(cl.subclassRef)?.name ?? nameFromRef(cl.subclassRef) } : {}),
      })),
      ...(species ? { species: species.name, size: species.size.join(" or ") } : {}),
      ...(species?.variants.find((v) => v.id === c.speciesVariantId) ? { lineage: species.variants.find((v) => v.id === c.speciesVariantId)!.name } : {}),
      ...(bg ? { background: bg.name } : {}),
      refs: {
        classes: c.classes.flatMap((cl) => [cl.classRef, ...(cl.subclassRef ? [cl.subclassRef] : [])]).map((r) => named(reg, r)),
        ...(species ? { species: { name: species.name, ref: species.ref } } : {}),
        ...(bg ? { background: { name: bg.name, ref: bg.ref } } : {}),
      },
    },
    abilities: ABILITIES.map((a) => {
      const modifier = abilityModifier(c.abilityScores[a]);
      const prof = saveProfs.has(a);
      return { ability: a, name: ABILITY_NAMES[a], score: c.abilityScores[a], modifier, saveProficient: prof, save: modifier + (prof ? pb : 0) + total("save", { ability: a }) };
    }),
    combat: {
      maxHp: hitPoints(c, reg).max,
      ac: ac.value,
      acSource: ac.source,
      acOptions: ac.options,
      initiative: abilityModifier(c.abilityScores.dex) + total("initiative"),
      speed: (species?.speed ?? 30) + total("speed"),
      hitDice: c.classes.map((cl) => `${cl.level}d${reg.getKind(cl.classRef, "class")?.hitDie ?? 8}`),
      passivePerception: passivePerception(c, reg),
    },
    attacks: attacks(c, reg, proficiencies.weapons),
    skills: skillRows(c, reg).map((s) => ({ ...s, ref: reg.all("rule").find((r) => r.category === "skill" && r.name === s.skill)?.ref })),
    spellcasting: {
      slots: spellSlots(c, reg),
      sources: castingSources(c, reg).map((s) => ({
        ...s,
        cantripNames: chosenSpells(c, s, "cantrip").map((x) => reg.get(x.ref)?.name ?? nameFromRef(x.ref)),
        preparedNames: chosenSpells(c, s, "prepared").map((x) => reg.get(x.ref)?.name ?? nameFromRef(x.ref)),
        cantripSpells: chosenSpells(c, s, "cantrip").map((x) => named(reg, x.ref)),
        preparedSpells: chosenSpells(c, s, "prepared").map((x) => named(reg, x.ref)),
      })),
      granted: grantedSpells(c, reg).map((g) => ({ name: reg.get(g.ref)?.name ?? nameFromRef(g.ref), ref: g.ref, kind: g.kind, source: g.source })),
      choices: spellChoiceSlots(c, reg).map((sl) => ({
        source: sl.source,
        spellLevel: sl.spellLevel,
        names: sl.chosen.map((r) => reg.get(r)?.name ?? r),
        spells: sl.chosen.map((r) => named(reg, r)),
      })),
    },
    features: featureGroups(c, reg),
    proficiencies,
    inventory: c.inventory.map((e) => {
      const { def, name, active } = inventoryItem(e, reg);
      return { name, ref: def?.ref, quantity: e.quantity, equipped: e.equipped, attuned: e.attuned, active, notes: e.notes || def?.itemType || "" };
    }),
    story: c.story,
    notes: c.custom.notes,
    coins: c.coins,
  };
}
