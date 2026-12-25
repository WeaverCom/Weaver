/**
 * Rules the the community data format text can't express as data, applied by name after conversion (and to the SRD build):
 * armor/weapon proficiencies from features, feats and traits; movement and fighting-style bonuses;
 * resources that change how they recharge. Each grant is only added when the feature's own text
 * names it, so a differently-worded printing of the same feature is left alone.
 */
import { languagesFromText } from "../languages";
import { masteriesFromText } from "../masteries";
// biome-ignore lint/suspicious/noExplicitAny: shapes of outside files, checked field by field
type Raw = Record<string, any>;

interface ProfRule {
  /** Matches the owner entity (class, subclass, species, feat) name. */
  owner: RegExp;
  /** Matches the feature/trait name (feats: ignored). */
  feature?: RegExp;
  armor?: string[];
  weapons?: string[];
}

const HEAVY: ProfRule["armor"] = ["Heavy armor"];
export const PROFICIENCY_RULES: ProfRule[] = [
  { owner: /^(Life|Nature|Forge|Order|Solidarity|Strength) Domain/, feature: /Bonus Proficienc/, armor: HEAVY },
  { owner: /^(Tempest|War|Twilight|Zeal) Domain/, feature: /Bonus Proficienc/, armor: HEAVY, weapons: ["Martial weapons"] },
  { owner: /^College of Valor$/, feature: /Bonus Proficiencies|Martial Training/, armor: ["Medium armor", "Shields"], weapons: ["Martial weapons"] },
  { owner: /^College of Swords$/, feature: /Bonus Proficiencies/, armor: ["Medium armor"], weapons: ["Scimitar"] },
  { owner: /^Armorer$/, feature: /Tools of the Trade/, armor: HEAVY },
  { owner: /^Battle Smith$/, feature: /Battle Ready/, weapons: ["Martial weapons"] },
  { owner: /^(Bladesinging|Bladesinger)$/, feature: /Training in War and Song/, armor: ["Light armor"] },
  { owner: /^The Hexblade$/, feature: /Hex Warrior/, armor: ["Medium armor", "Shields"], weapons: ["Martial weapons"] },
  { owner: /^Dwarf$/, feature: /Dwarven Combat Training/, weapons: ["Battleaxe", "Handaxe", "Light hammer", "Warhammer"] },
  { owner: /^Elf\b/, feature: /Elf Weapon Training/, weapons: ["Longsword", "Shortsword", "Shortbow", "Longbow"] },
  { owner: /^(Gith|Githyanki)\b/, feature: /Martial Prodigy/, armor: ["Light armor", "Medium armor"], weapons: ["Shortsword", "Longsword", "Greatsword"] },
  { owner: /^Heavily Armored$/, armor: HEAVY },
  { owner: /^Lightly Armored$/, armor: ["Light armor", "Shields"] },
  { owner: /^Moderately Armored$/, armor: ["Medium armor", "Shields"] },
  { owner: /^Martial Weapon Training$/, weapons: ["Martial weapons"] },
];

const stems = (x: string) => x.toLowerCase().replace(/s$/, "");
const said = (text: string, item: string) => text.toLowerCase().includes(stems(item));

function grant(owner: string, feature: string | undefined, text: string) {
  const out = { armor: [] as string[], weapons: [] as string[], tools: [] as string[] };
  for (const r of PROFICIENCY_RULES) {
    if (!r.owner.test(owner)) continue;
    if (r.feature && !(feature && r.feature.test(feature))) continue;
    for (const a of r.armor ?? []) if (said(text, a) || (a === "Shields" && /shield/i.test(text))) out.armor.push(a);
    for (const w of r.weapons ?? []) if (said(text, w)) out.weapons.push(w);
  }
  return out.armor.length || out.weapons.length ? out : undefined;
}

type Mod = Raw;
const SPEED10: Mod = { target: "speed", value: 10 };
const monkSpeed = (min: number, max: number, v: number): Mod => ({ target: "speed", value: v, when: { armor: "none" }, minLevel: min, maxLevel: max, note: "Unarmored Movement" });

/** Fighting styles and feats with a simple numeric effect, by name. */
const NAMED_MODS: Record<string, { kinds: string[]; mods: Mod[]; only?: RegExp }> = {
  Archery: { kinds: ["optional-feature", "feat"], mods: [{ target: "attack", value: 2, when: { attack: "ranged" }, note: "Archery" }] },
  Defense: { kinds: ["optional-feature", "feat"], mods: [{ target: "ac", value: 1, when: { armor: "worn" }, note: "Defense" }] },
  Dueling: { kinds: ["optional-feature", "feat"], mods: [{ target: "damage", value: 2, when: { attack: "melee" }, note: "Dueling (one-handed melee weapon, no other weapon)" }] },
  Speedy: { kinds: ["feat"], mods: [{ ...SPEED10, note: "Speedy" }] },
  Mobile: { kinds: ["feat"], mods: [{ ...SPEED10, note: "Mobile" }] },
};

/** Per class: feature name -> modifiers. */
const CLASS_FEATURE_MODS: Record<string, Record<string, Mod[]>> = {
  barbarian: { "Fast Movement": [{ ...SPEED10, note: "Fast Movement (not in heavy armor)" }] },
  monk: {
    "Unarmored Movement": [monkSpeed(2, 5, 10), monkSpeed(6, 9, 15), monkSpeed(10, 13, 20), monkSpeed(14, 17, 25), monkSpeed(18, 20, 30)],
  },
  ranger: { Roving: [{ ...SPEED10, note: "Roving (not in heavy armor)" }] },
};

/** Rage's damage bonus by level; on only while the player switches Rage on. */
const RAGE_MODS: Mod[] = [
  { target: "damage", value: 2, when: { attack: "melee" }, minLevel: 1, maxLevel: 8, note: "Rage (Strength attacks)" },
  { target: "damage", value: 3, when: { attack: "melee" }, minLevel: 9, maxLevel: 15, note: "Rage (Strength attacks)" },
  { target: "damage", value: 4, when: { attack: "melee" }, minLevel: 16, maxLevel: 20, note: "Rage (Strength attacks)" },
];

const has = (e: Raw, key: string) => Array.isArray(e[key]) && e[key].length > 0;

/** Applies the rules above to converted entities in place. Safe to run twice. */
export function applyKnownRules<T extends object>(entities: T[]): T[] {
  for (const e of entities as Raw[]) {
    if (e.kind === "feat" || e.kind === "optional-feature") {
      const n = NAMED_MODS[e.name as string];
      if (n?.kinds.includes(e.kind) && !has(e, "modifiers")) e.modifiers = n.mods.map((m) => ({ ...m }));
      if (e.kind === "feat") {
        if (e.name === "Alert" && e.description?.includes("+5") && !has(e, "modifiers")) e.modifiers = [{ target: "initiative", value: 5, note: "Alert" }];
        if (e.name === "Skill Expert" && e.grants?.skills && !e.grants.expertise) e.grants = { ...e.grants, expertise: 1 };
        const g = grant(e.name, undefined, e.description ?? "");
        if (g && !e.proficiencies) e.proficiencies = g;
        const mastered = e.masteries ? undefined : masteriesFromText(e.description ?? "");
        if (mastered) e.masteries = mastered;
      }
    }
    if (e.kind === "class" || e.kind === "subclass") {
      const byFeature = e.kind === "class" ? CLASS_FEATURE_MODS[String(e.id).split(":").pop() as string] : undefined;
      for (const f of e.features ?? []) {
        const mods = byFeature?.[f.name];
        if (mods && !has(f, "modifiers")) f.modifiers = mods.map((m) => ({ ...m }));
        const g = grant(e.name, f.name, f.description ?? "");
        const spoken = f.languages ? undefined : languagesFromText(f.description ?? "");
        if (spoken) f.languages = spoken;
        const mastered = f.masteries ? undefined : masteriesFromText(f.description ?? "");
        if (mastered) f.masteries = mastered;
        if (g && !f.proficiencies) f.proficiencies = { armor: g.armor, weapons: g.weapons, tools: [] };
        if (e.kind === "class" && String(e.id).split(":").pop() === "barbarian" && f.name === "Rage" && !f.toggle) {
          f.toggle = true;
          if (!has(f, "modifiers")) f.modifiers = RAGE_MODS.map((m) => ({ ...m }));
        }
        if (e.kind === "class" && f.name === "Bardic Inspiration" && f.resource) {
          if (!f.resource.shortFromLevel) f.resource.shortFromLevel = 5;
          if (!f.resource.die) f.resource.die = Array.from({ length: 20 }, (_, i) => (i < 4 ? 6 : i < 9 ? 8 : i < 14 ? 10 : 12));
        }
        if (e.kind === "class" && /^Lay [Oo]n Hands$/.test(f.name) && !f.resource) {
          f.resource = { name: "Lay on Hands", max: Array.from({ length: 20 }, (_, i) => 5 * (i + 1)), recharge: "long" };
        }
        if (e.kind === "class" && f.name === "Arcane Recovery" && !f.resource) f.resource = { name: "Arcane Recovery", max: 1, recharge: "long" };
      }
    }
    if (e.kind === "species") {
      const traits: Raw[] = [...(e.traits ?? []), ...(e.variants ?? []).flatMap((v: Raw) => v.traits ?? [])];
      for (const t of traits) {
        const g = grant(e.name, t.name, t.description ?? "");
        const spoken = t.languages ? undefined : languagesFromText(t.description ?? "");
        if (spoken) t.languages = spoken;
        if (g && !t.proficiencies) t.proficiencies = { armor: g.armor, weapons: g.weapons, tools: [] };
      }
    }
  }
  return entities;
}

/**
 * Corrections to SRD core data where the upstream database (5e-bits) disagrees with the SRD 5.2 / 5.1 text.
 * Checked against the the community data format class tables; the build runs this after conversion.
 */
export function applyCoreFixes<T extends object>(entities: T[], edition: "2014" | "2024"): T[] {
  const byName = (kind: string, name: string) => (entities as Raw[]).find((e) => e.kind === kind && e.name === name);
  if (edition === "2024") {
    const druid = byName("class", "Druid");
    if (druid?.spellcasting) druid.spellcasting.cantrips = [2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4];
    const wizard = byName("class", "Wizard");
    if (wizard?.spellcasting) wizard.spellcasting.prepared = [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 18, 19, 21, 22, 23, 24, 25];
    const monk = byName("class", "Monk");
    if (monk) monk.proficiencies = { armor: [], weapons: ["Simple weapons", "Martial weapons that have the Light property"], tools: ["One type of Artisan's Tools or Musical Instrument"] };
    const rogue = byName("class", "Rogue");
    if (rogue) {
      rogue.proficiencies = { armor: ["Light armor"], weapons: ["Simple weapons", "Martial weapons that have the Finesse or Light property"], tools: ["Thieves' Tools"] };
      if (rogue.skillChoices) rogue.skillChoices.from = rogue.skillChoices.from.filter((s: string) => s !== "Performance");
    }
    const bard = byName("class", "Bard");
    if (bard?.proficiencies) bard.proficiencies.tools = ["Three Musical Instruments of your choice"];
    const wizardSkills = byName("class", "Wizard")?.skillChoices;
    if (wizardSkills?.from.length && !wizardSkills.from.includes("Nature")) wizardSkills.from = [...wizardSkills.from, "Nature"].sort();
    const fighterSkills = byName("class", "Fighter")?.skillChoices;
    if (fighterSkills?.from.length && !fighterSkills.from.includes("Persuasion")) fighterSkills.from = [...fighterSkills.from, "Persuasion"].sort();
    const human = byName("species", "Human");
    if (human) human.size = ["small", "medium"];
    const sage = byName("background", "Sage");
    if (sage && !sage.featNote) sage.featNote = "Wizard";
  }
  return entities;
}
