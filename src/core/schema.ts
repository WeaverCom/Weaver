/**
 * Content pack format (`manifest.schemaVersion`, see PACK_FORMAT and core/versions.ts).
 *
 * A pack is DATA ONLY: one `pack.json` (optionally zipped together with images).
 * Packs can never ship executable code. That is the main defense against
 * malicious community packs (see docs/ARCHITECTURE.md, "Pack security").
 *
 * References between entities use `packId:entityId`. A bare `entityId` means
 * "in the same pack".
 */
import { z } from "zod";
import { addRuleNumbers } from "./formats/ruleNumbers";
import { defineFormat, NEWER, upgrade } from "./versions";

/**
 * The pack format. Packs from older formats are brought up to date as they're read; a pack made for a newer
 * Weaver is refused (it may rely on what this version doesn't know).
 */
export const PACK_FORMAT = defineFormat({
  kind: "pack",
  field: "manifest.schemaVersion",
  current: 5,
  steps: [
    {
      to: 2,
      what: "Game systems: effects that multiply, set or limit; rolls that cost and change tracks; dice sizes from formulas; rests that give back a part; stats rolled with dice; conditions on what shows; features with a price and requirements. Languages: their own entries, and what gives them. Random tables, and numbers for how hard a fight is",
      up: (p) => p,
    },
    {
      to: 3,
      what: "Weapon masteries a feature or feat gives (masteries); the ammunition a weapon uses (weapon.ammo); the Strength armor needs and whether it spoils Stealth (armor.strength, armor.stealthDisadvantage); what a mastery property does (rules of category mastery)",
      up: (p) => p,
    },
    {
      to: 4,
      what: "Effects on ability scores and critical hits, worth a level or an ability's modifier; saving throws, weapon dice, half proficiency and dice from features; casts that spend no slot",
      up: (p) => (Array.isArray(p.content) ? { ...p, content: addRuleNumbers(structuredClone(p.content)) } : p),
    },
    // Nothing to change: no pack had one.
    {
      to: 5,
      what: "Adventures: whole campaigns to start from. Game systems: rolls against challenge dice (versus), ways to roll, choices after a roll and moves that follow it; goals with progress to mark; tracks that go below 0, start in the middle or spill into another; groups where every pick counts as one",
      up: (p) => p,
    },
  ],
});
export const SCHEMA_VERSION = PACK_FORMAT.current;

/** Lowercase slug: `college-of-lore`, `srd-5-2`. */
export const Slug = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9][a-z0-9-]*$/, "must be a lowercase slug (a-z, 0-9, -)");

/** `entity` or `pack:entity`. */
export const Ref = z.string().regex(/^([a-z0-9][a-z0-9-]*:)?[a-z0-9][a-z0-9-]*$/, "must be `id` or `pack:id`");

export const Ability = z.enum(["str", "dex", "con", "int", "wis", "cha"]);
export type Ability = z.infer<typeof Ability>;

/** Ruleset id ("5e-2024", "5e-2014", "5e-2026", "my-homebrew-rules"...). Behavior comes from src/core/rulesets.ts. */
export const Ruleset = z.string().regex(/^[a-z0-9][a-z0-9.-]{0,40}$/, "must be a lowercase id like 5e-2024, at most 41 characters");
export type Ruleset = z.infer<typeof Ruleset>;

/** Plain text / limited markdown. Rendered as text, never as raw HTML. */
const Text = z.string().max(20_000);

/**
 * A number some source adds to a derived value. Sources: class/subclass features, species traits,
 * feats, options, items (while equipped, and attuned if required), and the player's custom list.
 * Examples: Ring of Protection {ac +1}, {save +1}; Archery {attack +2 when ranged}; Alert {initiative +proficiency}.
 */
export const ModifierTarget = z.enum(["ac", "initiative", "speed", "save", "skill", "attack", "damage", "spell-dc", "spell-attack", "hp", "score", "critical"]);
export type ModifierTarget = z.infer<typeof ModifierTarget>;
export const Modifier = z.object({
  /** "score" changes an ability score (give `ability`). "critical" is how far below 20 a critical hit starts: 1 = 19-20. */
  target: ModifierTarget,
  /**
   * A number, "proficiency" for the proficiency bonus, "level" for the level (the class's, on its features), or an
   * ability's modifier (Aura of Protection: `{ ability: "cha", min: 1 }`).
   */
  value: z.union([
    z.number().int().min(-30).max(30),
    z.literal("proficiency"),
    z.literal("level"),
    z.object({ ability: z.enum(["str", "dex", "con", "int", "wis", "cha"]), min: z.number().int().min(-5).max(10).default(0) }),
  ]),
  /** For "score": "minimum" raises the score to the value (Amulet of Health). Unset: it's added. */
  op: z.enum(["add", "minimum"]).optional(),
  /** For "score": what adding can't take the score past ("to a maximum of 20"). */
  max: z.number().int().min(1).max(30).optional(),
  /** Conditions. Unset = always. */
  when: z
    .object({
      attack: z.enum(["melee", "ranged"]).optional(),
      armor: z.enum(["worn", "none", "not-heavy"]).optional(),
      /** For "attack" and "damage": only attacks made with this ability (Rage: Strength). */
      ability: z.enum(["str", "dex", "con", "int", "wis", "cha"]).optional(),
    })
    .optional(),
  /** For "save": only this ability's save. For "score": the ability. For "skill": only this skill. Unset = all. */
  ability: z.enum(["str", "dex", "con", "int", "wis", "cha"]).optional(),
  skill: z.string().max(60).optional(),
  note: z.string().max(200).optional(),
  /** Class level range (class/subclass features only): Unarmored Movement grows +10, +15, +20... with level. */
  minLevel: z.number().int().min(1).max(20).optional(),
  maxLevel: z.number().int().min(1).max(20).optional(),
});
export type Modifier = z.infer<typeof Modifier>;

/** Countable picks a feature or feat gives the player. */
export const Grants = z.object({
  /** Number of skill proficiencies that become Expertise. */
  expertise: z.number().int().min(1).max(18).optional(),
  /** Extra skill proficiencies to choose (empty `from` = any). */
  skills: z.object({ count: z.number().int().min(1).max(18), from: z.array(z.string().max(60)).default([]) }).optional(),
});
export type Grants = z.infer<typeof Grants>;

/** How many uses: a number, a 20-entry table by level, an ability modifier ({ability, min}), or "proficiency". */
const UseCount = z.union([
  z.number().int().min(0).max(100),
  z.array(z.number().int().min(0).max(100)).length(20),
  z.object({ ability: z.enum(["str", "dex", "con", "int", "wis", "cha"]), min: z.number().int().min(0).max(10).default(1) }),
  z.literal("proficiency"),
]);

/** Casts of each spell that spend no slot. */
const FreeCasts = z.object({ max: UseCount, recharge: z.enum(["short", "long"]) });

/**
 * Spells a source gives without using the normal picks: always-prepared domain/oath spells,
 * lineage spells. `level` is the class level (class/subclass) or character level (species/feat).
 */
export const GrantedSpells = z.object({
  level: z.number().int().min(1).max(20),
  spells: z.array(z.string().max(120)).min(1),
  kind: z.enum(["prepared", "known", "innate"]),
  /** Species only: the lineage/variant id this applies to. */
  variant: z.string().max(120).optional(),
  uses: FreeCasts.optional(),
});
export type GrantedSpells = z.infer<typeof GrantedSpells>;

/** Picks a class/subclass gives at a class level, outside the normal spell limits (Mystic Arcanum: one level-6 spell at 11). */
export const SpellChoice = z.object({
  level: z.number().int().min(1).max(20),
  count: z.number().int().min(1).max(10),
  spellLevel: z.number().int().min(0).max(9),
  /** Class whose list is used; default = the class itself. */
  listRef: z.string().max(120).optional(),
  /** Feature name, for display ("Mystic Arcanum"). */
  source: z.string().max(200),
  uses: FreeCasts.optional(),
});
export type SpellChoice = z.infer<typeof SpellChoice>;

/** Grants (expertise, skills) a class/subclass gives at a class level. */
export const LevelGrant = z.object({
  level: z.number().int().min(1).max(20),
  grants: Grants,
  source: z.string().max(200),
});

/**
 * A limited-use resource (Rage, Bardic Inspiration, Breath Weapon uses...).
 */
export const Resource = z.object({
  name: z.string().min(1).max(200),
  max: UseCount,
  recharge: z.enum(["short", "long", "none"]),
  /** Some resources come back partly on a Short Rest (2024 Rage: one use). */
  shortRestRegain: z.number().int().min(1).max(100).optional(),
  /** From this level on the resource recharges on a Short Rest (Bardic Inspiration with Font of Inspiration, level 5). */
  shortFromLevel: z.number().int().min(1).max(20).optional(),
  /** Die size by class level, for counters that are dice (Bardic Inspiration: d6, d8 at 5, d10 at 10, d12 at 15). */
  die: z.array(z.number().int().min(2).max(20)).length(20).optional(),
});
export type Resource = z.infer<typeof Resource>;

/** Armor Class formula a feature grants while unarmored, e.g. Unarmored Defense: 10 + DEX + CON. */
export const AcFormula = z.object({
  base: z.number().int().min(0).max(30),
  abilities: z.array(z.enum(["str", "dex", "con", "int", "wis", "cha"])).max(3),
  /** Whether a shield still adds its bonus. */
  allowsShield: z.boolean().default(true),
});
export type AcFormula = z.infer<typeof AcFormula>;

/**
 * A way of fighting that changes some weapons (Martial Arts): a die that can take the place of their damage, and an
 * ability that can take the place of Strength. It counts while no armor and no shield are worn.
 */
export const WeaponStyle = z.object({
  /** The die's size by class level. */
  die: z.array(z.number().int().min(2).max(20)).length(20),
  ability: Ability,
  unarmed: z.boolean().default(true),
  /** The weapons it's for: any that fits one of these. */
  weapons: z
    .array(
      z.object({
        name: z.string().max(100).optional(),
        category: z.enum(["simple", "martial"]).optional(),
        kind: z.enum(["melee", "ranged"]).optional(),
        /** Properties it must have, and mustn't. */
        with: z.array(z.string().max(60)).max(10).default([]),
        without: z.array(z.string().max(60)).max(10).default([]),
      }),
    )
    .max(20)
    .default([]),
});
export type WeaponStyle = z.infer<typeof WeaponStyle>;

/** Half the proficiency bonus on checks that don't use it (Jack of All Trades). */
export const HalfProficiency = z.object({
  /** Only checks with these abilities. Empty: all. */
  abilities: z.array(Ability).max(6).default([]),
  roundUp: z.boolean().default(false),
  /** Initiative counts as one of those checks. */
  initiative: z.boolean().default(false),
});
export type HalfProficiency = z.infer<typeof HalfProficiency>;

/** Armor, weapon and tool proficiencies a feature, trait or feat gives (Bonus Proficiencies, Moderately Armored...). */
export const ProficiencyGrant = z.object({
  armor: z.array(z.string().max(100)).default([]),
  weapons: z.array(z.string().max(100)).default([]),
  tools: z.array(z.string().max(100)).default([]),
  /** Saving throws. */
  saves: z.array(Ability).max(6).optional(),
});
export type ProficiencyGrant = z.infer<typeof ProficiencyGrant>;

/** Languages to choose: any of `from`, else any in `fromCategories`, else any that isn't secret. */
export const LanguageChoice = z.object({
  count: z.number().int().min(1).max(20),
  from: z.array(z.string().min(1).max(100)).max(100).default([]),
  fromCategories: z.array(z.string().min(1).max(40)).max(10).default([]),
});
export type LanguageChoice = z.infer<typeof LanguageChoice>;

/** Languages something gives, by name: `fixed` ones, and some to choose. */
export const LanguageGrant = z.object({
  fixed: z.array(z.string().min(1).max(100)).max(50).default([]),
  choose: LanguageChoice.optional(),
});
export type LanguageGrant = z.infer<typeof LanguageGrant>;

/** Kinds of weapon to choose, whose mastery property can be used: a number, or one for each class level. */
export const MasteryGrant = z.object({
  count: z.union([z.number().int().min(1).max(20), z.array(z.number().int().min(0).max(20)).length(20)]),
  /** Only melee or only ranged weapons. */
  kind: z.enum(["melee", "ranged"]).optional(),
});
export type MasteryGrant = z.infer<typeof MasteryGrant>;

export const Feature = z.object({
  level: z.number().int().min(1).max(20),
  name: z.string().min(1).max(200),
  description: Text,
  acFormula: AcFormula.optional(),
  modifiers: z.array(Modifier).default([]),
  resource: Resource.optional(),
  proficiencies: ProficiencyGrant.optional(),
  languages: LanguageGrant.optional(),
  masteries: MasteryGrant.optional(),
  weaponStyle: WeaponStyle.optional(),
  halfProficiency: HalfProficiency.optional(),
  /** Dice it rolls, by class level ("1d6", "2d6"…: Sneak Attack). Play gets a button for them. */
  dice: z
    .array(
      z
        .string()
        .max(20)
        .regex(/^(?:\d{1,3}d\d{1,3})?$/, "must be dice like 2d6, or empty"),
    )
    .length(20)
    .optional(),
  /** A state the player switches on and off in Play (Rage): its modifiers apply only while it's on. */
  toggle: z.boolean().optional(),
});
export type Feature = z.infer<typeof Feature>;

/** Species / lineage trait. `level` = character level the trait unlocks (default 1). */
export const Trait = z.object({
  name: z.string().min(1).max(200),
  description: Text,
  level: z.number().int().min(1).max(20).optional(),
  modifiers: z.array(Modifier).default([]),
  resource: Resource.optional(),
  proficiencies: ProficiencyGrant.optional(),
  languages: LanguageGrant.optional(),
});

/** Rules text that opens with the level a trait unlocks at: "Starting at 3rd level", "When you reach character level 5". */
const UNLOCKS_AT = /^\s*(?:starting at|beginning at|once you reach|when you reach|after you reach|at)\s+(?:character\s+)?(?:level\s+(\d+)|(\d+)(?:st|nd|rd|th)\s+level)/i;

/**
 * The character level a trait unlocks at: its own `level`, else what its text says it starts at (packs
 * converted from other formats often only say it in words), else 1.
 */
export function traitLevel(t: { level?: number; description: string }): number {
  if (t.level) return t.level;
  const m = UNLOCKS_AT.exec(t.description);
  const n = m ? Number(m[1] ?? m[2]) : 1;
  return n >= 1 && n <= 20 ? n : 1;
}

/**
 * Optional hints that help the assistant recommend options.
 * Pack authors are encouraged to fill these in.
 */
export const Playstyle = z.object({
  roles: z.array(z.enum(["support", "control", "damage", "tank", "utility", "face", "explorer"])).default([]),
  complexity: z.number().int().min(1).max(3).optional(),
  themes: z.array(z.string().max(60)).default([]),
});

/**
 * How many options of some types a class/subclass lets you know, by class level.
 * `known[0]` = level 1 ... `known[19]` = level 20 (totals, not increments).
 */
export const OptionalFeatureProgression = z.object({
  name: z.string().min(1).max(200),
  featureTypes: z.array(z.string().min(1).max(20)).min(1),
  known: z.array(z.number().int().min(0).max(50)).length(20),
});
export type OptionalFeatureProgression = z.infer<typeof OptionalFeatureProgression>;

/** The 18 skills (2024) and their abilities. */
export const SKILLS = {
  Acrobatics: "dex",
  "Animal Handling": "wis",
  Arcana: "int",
  Athletics: "str",
  Deception: "cha",
  History: "int",
  Insight: "wis",
  Intimidation: "cha",
  Investigation: "int",
  Medicine: "wis",
  Nature: "int",
  Perception: "wis",
  Performance: "cha",
  Persuasion: "cha",
  Religion: "int",
  "Sleight of Hand": "dex",
  Stealth: "dex",
  Survival: "wis",
} as const satisfies Record<string, Ability>;
export type Skill = keyof typeof SKILLS;
export const SKILL_NAMES = Object.keys(SKILLS) as Skill[];

/** "Choose N skills from this list" (empty `from` = any skill). */
export const SkillChoice = z.object({
  count: z.number().int().min(1).max(18),
  from: z.array(z.string().max(60)).default([]),
});
export type SkillChoice = z.infer<typeof SkillChoice>;

/**
 * How a class or subclass casts spells. Slots come from the caster type:
 * full, half (Paladin/Ranger, rounded up), third (some fighter and rogue subclasses), pact (Warlock).
 */
export const Spellcasting = z.object({
  ability: Ability,
  /** half = 2024 (rounded up, slots from level 1); half-floor = 2014 (rounded down, slots from level 2). */
  progression: z.enum(["full", "half", "half-floor", "third", "pact"]),
  /** Cantrips known at class level 1..20. */
  cantrips: z.array(z.number().int().min(0).max(20)).length(20),
  /** Prepared (2024) or known (2014 known casters) spells at class level 1..20. */
  prepared: z.array(z.number().int().min(0).max(40)).length(20),
  /** 2014 prepared casters: ability modifier + class level / levelDivisor (min 1). Overrides `prepared`. */
  preparedFormula: z.object({ levelDivisor: z.number().int().min(1).max(3) }).optional(),
  /** Class whose spell list is used (defaults to the class itself) (a fighter subclass that casts from the wizard's). */
  spellListRef: Ref.optional(),
});
export type Spellcasting = z.infer<typeof Spellcasting>;

/** 2014-style ability score increases from species/subrace: fixed bonuses plus an optional choice. */
export const AbilityBonuses = z.object({
  fixed: z.partialRecord(Ability, z.number().int().min(-4).max(4)).default({}),
  choose: z.object({ count: z.number().int().min(1).max(6), amount: z.number().int().min(1).max(2).default(1), from: z.array(Ability).min(1) }).optional(),
});
export type AbilityBonuses = z.infer<typeof AbilityBonuses>;

/** One thing in a starting-equipment option. Matched to an item entry by name when taken. */
export const EquipmentItem = z.object({
  name: z.string().min(1).max(300),
  quantity: z.number().int().min(1).max(1000).default(1),
  /** The player picks the actual item, e.g. "a martial weapon of your choice". */
  choice: z.boolean().optional(),
  /** What kind of item the choice is: a weapon category, "musical instrument", "arcane focus"... (the community data format equipment type). */
  choiceOf: z.string().max(60).optional(),
});
/** One option ("A", "B"...) of a starting-equipment group: items plus coins (in copper pieces). */
export const EquipmentOption = z.object({
  label: z.string().max(10),
  items: z.array(EquipmentItem).default([]),
  coins: z.number().int().min(0).max(100_000_000).default(0),
});
/** Starting equipment: groups, each with one or more options the player picks between. */
export const StartingEquipment = z.array(z.object({ options: z.array(EquipmentOption).min(1).max(8) })).max(20);
export type StartingEquipment = z.infer<typeof StartingEquipment>;

const EntityBase = z.object({
  id: Slug,
  name: z.string().min(1).max(300),
  /** One plain sentence for newcomers: what this is and who it suits. Shown first when choosing. */
  summary: z.string().max(400).optional(),
  description: Text.default(""),
  tags: z.array(z.string().max(60)).default([]),
});

export const ClassDef = EntityBase.extend({
  kind: z.literal("class"),
  hitDie: z.union([z.literal(6), z.literal(8), z.literal(10), z.literal(12)]),
  primaryAbilities: z.array(Ability).min(1),
  savingThrows: z.array(Ability).length(2),
  subclassLevel: z.number().int().min(1).max(20),
  spellcastingAbility: Ability.optional(),
  /** Minimum scores needed to multiclass into or out of this class. */
  multiclassMinimum: z.partialRecord(Ability, z.number().int().min(1).max(30)).optional(),
  /** true: meeting ANY one minimum is enough (e.g. Fighter: STR or DEX 13). Default: all. */
  multiclassMinimumAny: z.boolean().optional(),
  skillChoices: SkillChoice.optional(),
  features: z.array(Feature).default([]),
  optionalFeatureProgression: z.array(OptionalFeatureProgression).default([]),
  spellcasting: Spellcasting.optional(),
  grantedSpells: z.array(GrantedSpells).default([]),
  levelGrants: z.array(LevelGrant).default([]),
  spellChoices: z.array(SpellChoice).default([]),
  /**
   * Spells on this class's list, by name, wherever they're defined. For classes from one book whose
   * list includes spells from other packs (the core, other books), which can't name this class.
   */
  spellList: z.array(z.string().max(200)).optional(),
  /** What a character who starts in this class begins with. */
  startingEquipment: StartingEquipment.optional(),
  /** Rolled starting gold, taken instead of the class and background equipment (2014 rules): dice x multiplier, in GP. */
  startingGold: z.object({ count: z.number().int().min(1).max(20), die: z.number().int().min(2).max(20), multiplier: z.number().int().min(1).max(100) }).optional(),
  /** Counters indexed by class level (Rage uses, Focus Points...). */
  resources: z.array(Resource).default([]),
  /** Starting proficiencies (taken at character level 1). */
  proficiencies: z
    .object({
      armor: z.array(z.string().max(100)).default([]),
      weapons: z.array(z.string().max(100)).default([]),
      tools: z.array(z.string().max(100)).default([]),
    })
    .default({ armor: [], weapons: [], tools: [] }),
  /** Class levels that grant a feat: Ability Score Improvement ("general") and Epic Boon ("epic-boon"). */
  featSlots: z.array(z.object({ level: z.number().int().min(1).max(20), type: z.enum(["general", "epic-boon"]) })).default([]),
});

export const SubclassDef = EntityBase.extend({
  kind: z.literal("subclass"),
  classRef: Ref,
  features: z.array(Feature).default([]),
  playstyle: Playstyle.optional(),
  optionalFeatureProgression: z.array(OptionalFeatureProgression).default([]),
  /** Subclasses that add casting to a non-casting class. */
  spellcasting: Spellcasting.optional(),
  /** Always-prepared spells (domain, oath, circle spells...). */
  grantedSpells: z.array(GrantedSpells).default([]),
  levelGrants: z.array(LevelGrant).default([]),
  spellChoices: z.array(SpellChoice).default([]),
});

export const SpeciesDef = EntityBase.extend({
  kind: z.literal("species"),
  size: z.array(z.enum(["tiny", "small", "medium", "large"])).min(1),
  speed: z.number().int().min(0).max(120),
  traits: z.array(Trait).default([]),
  skillProficiencies: z.array(z.string().max(60)).default([]),
  skillChoices: SkillChoice.optional(),
  /** Extra max HP per character level (e.g. Dwarven Toughness: 1). */
  hpBonusPerLevel: z.number().int().min(0).max(10).optional(),
  grantedSpells: z.array(GrantedSpells).default([]),
  /** 2014 rules: ability increases come from species/subrace instead of background. */
  abilityBonuses: AbilityBonuses.optional(),
  /** Lineages / ancestries the player picks one of (e.g. Elven Lineage: Drow). */
  variants: z
    .array(
      z.object({
        id: Slug,
        name: z.string().min(1).max(200),
        traits: z.array(Trait).default([]),
        /** Base trait names this variant replaces or removes (e.g. the generic "Elven Lineage" table). */
        replaces: z.array(z.string().max(200)).default([]),
        abilityBonuses: AbilityBonuses.optional(),
      }),
    )
    .default([]),
});

export const BackgroundDef = EntityBase.extend({
  kind: z.literal("background"),
  abilityOptions: z.array(Ability).default([]),
  skillProficiencies: z.array(z.string().max(60)).default([]),
  toolProficiencies: z.array(z.string().max(100)).default([]),
  languages: LanguageGrant.optional(),
  /** 2014 backgrounds' special feature (the Acolyte's Shelter of the Faithful). */
  features: z.array(z.object({ name: z.string().min(1).max(200), description: Text })).default([]),
  featRef: Ref.optional(),
  /** Extra detail for the feat, e.g. "Cleric" for Magic Initiate. */
  featNote: z.string().max(200).optional(),
  startingEquipment: StartingEquipment.optional(),
});

/**
 * Something a character does with a feature in a game system (a ritual, a power, a move): it costs some of a
 * track (effort, mana, stress…) and may roll. `costs[].amount` is a formula; `roll` names one of the system's
 * rolls (or "skill_<id>"); `dc` is a formula for the difficulty to beat.
 */
export const SystemUse = z.object({
  costs: z
    .array(z.object({ track: z.string().regex(/^[a-z][a-z0-9_]*$/), amount: z.string().min(1).max(200), label: z.string().max(60).optional() }))
    .max(5)
    .default([]),
  roll: z
    .string()
    .regex(/^[a-z][a-z0-9_]*$/)
    .optional(),
  dc: z.string().max(200).optional(),
  note: z.string().max(300).default(""),
});
export type SystemUse = z.infer<typeof SystemUse>;

/**
 * What something adds in a game system: a feature a character took, an item they carry, a condition on them.
 * `target` names what changes ("stat:might", "derived:defense", "track:health" for its maximum,
 * "roll:attack" for a roll's bonus, "rank:climb" for a skill, "pick:spells" for picks in a feature group); `value` is
 * a formula, and `op` says what it does (adds, unless said otherwise); `when` is a formula too
 * and the effect applies only while it isn't zero ("@health <= 2").
 */
export const SystemEffect = z.object({
  target: z.string().regex(/^(stat|derived|track|roll|rank|pick):[a-z][a-z0-9_]*$/, "must look like stat:might, derived:defense, track:health, roll:attack, rank:climb or pick:spells"),
  /** Adds the value (the default), multiplies by it, replaces the number, or keeps it at least or at most that. In that order. */
  op: z.enum(["add", "multiply", "set", "minimum", "atMost"]).optional(),
  value: z.string().min(1).max(200),
  when: z.string().max(200).optional(),
  note: z.string().max(200).optional(),
});
export type SystemEffect = z.infer<typeof SystemEffect>;

export const FeatDef = EntityBase.extend({
  kind: z.literal("feat"),
  /** origin, general, fighting-style, fighting-style:paladin (class-restricted), epic-boon... */
  category: z.string().max(60).optional(),
  prerequisite: z.string().max(500).optional(),
  /** Extra max HP per character level (e.g. Tough: 2). */
  hpBonusPerLevel: z.number().int().min(0).max(10).optional(),
  /** Minimum character level. */
  minLevel: z.number().int().min(1).max(20).optional(),
  /** Minimum ability scores; with `abilityMinimumAny`, meeting one is enough (Grappler: STR or DEX 13). */
  abilityMinimum: z.partialRecord(Ability, z.number().int().min(1).max(30)).optional(),
  abilityMinimumAny: z.boolean().optional(),
  /** Needs a class feature with this name, e.g. "Fighting Style". */
  requiresFeature: z.string().max(100).optional(),
  requiresSpellcasting: z.boolean().optional(),
  /** Ability Score Increase the feat grants: `points` spread over `from`, at most `maxPerAbility` each, up to `cap`. */
  abilityIncrease: z
    .object({
      from: z.array(Ability).min(1),
      points: z.number().int().min(1).max(4),
      maxPerAbility: z.number().int().min(1).max(4),
      cap: z.number().int().min(1).max(30).default(20),
    })
    .optional(),
  repeatable: z.boolean().default(false),
  modifiers: z.array(Modifier).default([]),
  proficiencies: ProficiencyGrant.optional(),
  languages: LanguageGrant.optional(),
  masteries: MasteryGrant.optional(),
  grants: Grants.optional(),
  grantedSpells: z.array(GrantedSpells).default([]),
  /** What it adds in a homebrew game system (see SystemEffect). */
  systemEffects: z.array(SystemEffect).max(30).default([]),
  /** What using it costs and rolls in a homebrew game system (see SystemUse). */
  systemUse: SystemUse.optional(),
  /** Game systems: a formula that must not be zero to take it ("@level >= 3 && @has_mage"). */
  systemRequires: z.string().max(200).optional(),
  /** Game systems: how much of its group's picks it takes (1 unless said; below 0 gives picks back, like a flaw). */
  systemCost: z.number().int().min(-100).max(100).optional(),
});

export const SpellDef = EntityBase.extend({
  kind: z.literal("spell"),
  level: z.number().int().min(0).max(9),
  school: z.string().max(40),
  classRefs: z.array(Ref).default([]),
  castingTime: z.string().max(200).optional(),
  range: z.string().max(200).optional(),
  components: z.array(z.enum(["V", "S", "M"])).default([]),
  material: z.string().max(500).optional(),
  duration: z.string().max(200).optional(),
  concentration: z.boolean().default(false),
  ritual: z.boolean().default(false),
  higherLevel: Text.optional(),
});

export const ItemDef = EntityBase.extend({
  kind: z.literal("item"),
  /** Readable type, e.g. "Martial melee weapon", "Wondrous item", "Potion". */
  itemType: z.string().max(100),
  rarity: z.enum(["none", "common", "uncommon", "rare", "very rare", "legendary", "artifact", "varies", "unknown"]).default("none"),
  magic: z.boolean().default(false),
  /** false, true, or a requirement such as "by a wizard". */
  attunement: z.union([z.boolean(), z.string().max(200)]).default(false),
  weight: z.number().min(0).optional(),
  /** Cost in copper pieces. */
  costCp: z.number().int().min(0).optional(),
  damage: z.string().max(100).optional(),
  armorClass: z.string().max(100).optional(),
  properties: z.array(z.string().max(60)).default([]),
  mastery: z.string().max(60).optional(),
  /** Structured weapon data for attacks. */
  weapon: z
    .object({
      category: z.enum(["simple", "martial", "other"]),
      kind: z.enum(["melee", "ranged"]),
      damage: z.string().max(40),
      damageType: z.string().max(40),
      versatile: z.string().max(40).optional(),
      range: z.string().max(40).optional(),
      /** Name of what it shoots ("Arrow"): Play counts what's carried. */
      ammo: z.string().max(100).optional(),
    })
    .optional(),
  /** Applied while equipped (and attuned, if the item requires attunement). Attack/damage ones apply to this item only. */
  modifiers: z.array(Modifier).default([]),
  /** Charges the item holds (a wand's 7 charges, back at dawn: recharge "long"). Shown as uses in Play. */
  charges: Resource.optional(),
  /** Used up when used (a potion, a scroll, ammunition): Play offers to use one, lowering the quantity. */
  consumable: z.boolean().optional(),
  /** Spellcasting focus kind, when the item is one. */
  focus: z.enum(["arcane", "druidic", "holy"]).optional(),
  /** What it adds in a homebrew game system while it's equipped (see SystemEffect). */
  systemEffects: z.array(SystemEffect).max(30).default([]),
  /** Structured armor data for AC: light (base + DEX), medium (base + DEX max 2), heavy (base), shield (+base). */
  armor: z
    .object({
      type: z.enum(["light", "medium", "heavy", "shield"]),
      base: z.number().int().min(0).max(30),
      /** Extra AC from magic (e.g. +1 armor). */
      bonus: z.number().int().min(0).max(5).default(0),
      /** Strength it needs: with less, its wearer is 10 feet slower. */
      strength: z.number().int().min(1).max(30).optional(),
      stealthDisadvantage: z.boolean().optional(),
    })
    .optional(),
});

/** Pick-from-a-list options: Eldritch Invocations, Metamagic, Maneuvers, Infusions... */
export const OptionalFeatureDef = EntityBase.extend({
  kind: z.literal("optional-feature"),
  /** Type codes matched against progressions, e.g. "EI", "MM", "MV:B". */
  featureTypes: z.array(z.string().min(1).max(20)).min(1),
  /** Minimum class level, when the prerequisite has one. */
  minLevel: z.number().int().min(1).max(20).optional(),
  /** Class whose level `minLevel` refers to (lowercase name), if stated. */
  minLevelClass: z.string().max(100).optional(),
  /** Other prerequisites as text (e.g. "Pact of the Blade"). Shown, not enforced. */
  prerequisite: z.string().max(500).optional(),
  repeatable: z.boolean().default(false),
  modifiers: z.array(Modifier).default([]),
});

/** A language characters and creatures speak. Traits, features, backgrounds and feats give it by its name. */
export const LanguageDef = EntityBase.extend({
  kind: z.literal("language"),
  /** "standard", "rare", "exotic", or any group of your own. A "secret" one is never part of "any language". */
  category: z.string().min(1).max(40).default("standard"),
  script: z.string().max(100).optional(),
  /** Who usually speaks it, in words. */
  speakers: z.string().max(300).optional(),
});

/** A creature stat block (familiars, Wild Shape forms, summons, companions, foes). */
const NamedText = z.object({ name: z.string().max(300), description: Text });
export const CreatureDef = EntityBase.extend({
  kind: z.literal("creature"),
  size: z.array(z.enum(["tiny", "small", "medium", "large", "huge", "gargantuan"])).min(1),
  creatureType: z.string().max(100),
  alignment: z.string().max(100).default(""),
  ac: z.number().int().min(0).max(40),
  acNote: z.string().max(200).optional(),
  hp: z.object({ average: z.number().int().min(0).max(10_000), formula: z.string().max(60).default("") }),
  /** walk, fly, swim, climb, burrow -> feet. */
  speed: z.record(z.string(), z.number().int().min(0).max(1000)).default({}),
  abilities: z.record(Ability, z.number().int().min(1).max(30)),
  saves: z.record(z.string(), z.string().max(20)).default({}),
  skills: z.record(z.string(), z.string().max(20)).default({}),
  senses: z.array(z.string().max(100)).default([]),
  passivePerception: z.number().int().min(0).max(40).optional(),
  languages: z.array(z.string().max(100)).default([]),
  /** Challenge rating as text ("1/4", "5"). */
  cr: z.string().max(10),
  defenses: z
    .object({
      immune: z.array(z.string().max(100)).default([]),
      resist: z.array(z.string().max(100)).default([]),
      vulnerable: z.array(z.string().max(100)).default([]),
      conditionImmune: z.array(z.string().max(100)).default([]),
    })
    .default({ immune: [], resist: [], vulnerable: [], conditionImmune: [] }),
  traits: z.array(NamedText).default([]),
  actions: z.array(NamedText).default([]),
  bonusActions: z.array(NamedText).default([]),
  reactions: z.array(NamedText).default([]),
  legendaryActions: z.array(NamedText).default([]),
});

export const ConditionDef = EntityBase.extend({
  kind: z.literal("condition"),
  /** What it changes in a homebrew game system while it's on a character. */
  systemEffects: z.array(SystemEffect).max(30).default([]),
});

/** Dice, or a plain number: "2d6", "1d4+1", "3". */
const DiceText = z.string().max(40);
/**
 * One result of a random table. `from`-`to` are its numbers on the table's dice; on a table without dice, `weight`
 * says how likely it is beside the others. In the text, dice in braces are rolled: "{2d6} rats".
 */
export const TableRow = z.object({
  from: z.number().int().min(0).max(100_000).optional(),
  to: z.number().int().min(0).max(100_000).optional(),
  weight: z.number().int().min(1).max(10_000).default(1),
  text: z.string().max(2_000).default(""),
  /** The entry it stands for (an item, a creature), and how many. */
  ref: Ref.optional(),
  quantity: DiceText.optional(),
  /** Gold that comes with it. */
  gp: DiceText.optional(),
  /** Another table to roll on as well, and how many times. */
  table: Ref.optional(),
  times: DiceText.optional(),
});
export type TableRow = z.infer<typeof TableRow>;

/** A random table: loot, encounters, names, weather, or anything a GM rolls for. */
export const TableDef = EntityBase.extend({
  kind: z.literal("table"),
  /** "loot", "encounter", "name", "weather", "event", or any group of your own. */
  category: z.string().min(1).max(40).default("other"),
  /** What to roll ("1d100"). Unset: a row is picked by its weight. */
  dice: DiceText.optional(),
  rows: z.array(TableRow).max(1_000).default([]),
});

/**
 * How hard a fight is, for a ruleset that measures it: what each creature is worth by its challenge rating, and
 * what a party can take. The hardest level whose budget (added up over the party) the foes reach is the answer.
 */
export const FightGuide = z.object({
  /** The word for the points ("XP"). */
  unit: z.string().min(1).max(20).default("XP"),
  /** Challenge rating, as written on the creature, to its worth. */
  worth: z.record(z.string().max(10), z.number().min(0).max(10_000_000)),
  /** From easiest to hardest: the points each character adds, by character level (the first is level 1). */
  levels: z
    .array(z.object({ name: z.string().min(1).max(40), perCharacter: z.array(z.number().min(0).max(10_000_000)).min(1).max(100) }))
    .max(10)
    .default([]),
});
export type FightGuide = z.infer<typeof FightGuide>;

/**
 * Rules text that isn't a character option: the basic actions (Dash, Dodge...), skills, senses and the
 * rules glossary. The interface reads these to explain things instead of hard-coding rules text.
 */
export const RuleDef = EntityBase.extend({
  kind: z.literal("rule"),
  category: z.enum(["action", "skill", "sense", "glossary", "mastery"]),
  /** Actions: when you can take it, e.g. "Action", "Bonus Action", "Reaction". */
  time: z.string().max(100).optional(),
  /** Skills: the ability the skill uses. */
  ability: Ability.optional(),
  /** The rule for how hard a fight is, as numbers: prepared fights show it. */
  fightGuide: FightGuide.optional(),
});

/** An id that can appear in a formula: letters, digits and underscores, starting with a letter ("might", "max_hp"). */
export const FormulaId = z.string().regex(/^[a-z][a-z0-9_]{0,30}$/, "must be lowercase letters, digits and _ (starting with a letter)");

export const SystemStat = z.object({
  id: FormulaId,
  name: z.string().min(1).max(60),
  abbr: z.string().max(8).optional(),
  description: z.string().max(500).default(""),
  min: z.number().int().min(-50).max(500).default(0),
  max: z.number().int().min(-50).max(500).default(10),
  /** Where it starts, and what "free" stats are set to. */
  default: z.number().int().min(-50).max(500).default(0),
});
export const SystemDerived = z.object({
  id: FormulaId,
  name: z.string().min(1).max(60),
  /** A formula over stats and other derived values: "10 + @agility", "floor(@might / 2)". */
  formula: z.string().min(1).max(200),
  description: z.string().max(500).default(""),
});
export const SystemTrack = z.object({
  id: FormulaId,
  name: z.string().min(1).max(60),
  /** Formula for its maximum: "6 + @grit * 2". */
  max: z.string().min(1).max(200),
  start: z.enum(["full", "empty"]).default("full"),
  /** The rest (by id) that refills it. Unset = only by hand. */
  recharge: FormulaId.optional(),
  /** The lowest it goes, when that isn't 0: a formula ("-6"). */
  min: z.string().max(200).optional(),
  /** Where it starts, when that's neither full nor empty: a formula ("2"). */
  startAt: z.string().max(200).optional(),
  /** Another track that loses what this one can't (hurt at 0 health costs momentum instead). */
  spill: FormulaId.optional(),
  /** Drawn as a row of pips (small maximums) or as a number. */
  style: z.enum(["pips", "number", "bar", "clock"]).default("number"),
  description: z.string().max(500).default(""),
});
/**
 * A change to a track: a formula, below 0 to lower it. `on_` and a condition's id ("on_wounded") gives the condition
 * instead, or takes it away below 0. After a roll it can read `@total` (the result) and `@success` (1 or 0).
 */
export const TrackChange = z.object({ track: FormulaId, amount: z.string().min(1).max(200) });
export type TrackChange = z.infer<typeof TrackChange>;
/** `restores`: tracks it changes by an amount, besides the ones it refills whole. */
export const SystemRest = z.object({ id: FormulaId, name: z.string().min(1).max(60), description: z.string().max(500).default(""), restores: z.array(TrackChange).max(20).optional() });
/** One thing to pick after a roll: "You lose time: −1 momentum". */
export const RollOption = z.object({
  label: z.string().min(1).max(120),
  description: z.string().max(300).default(""),
  changes: z.array(TrackChange).max(10).optional(),
  /** Offered only while this formula isn't zero, as things stand once the dice are thrown. */
  when: z.string().max(200).optional(),
  next: z.array(FormulaId).max(6).optional(),
  ends: z.string().min(1).max(40).optional(),
});
/** One way to make a roll: "With strength", which adds a stat, or "A bad fall", which hurts before the dice are thrown. */
export const RollWay = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(300).default(""),
  /** Added to the dice, besides the roll's own bonus. */
  bonus: z.string().max(200).optional(),
  /** Done to tracks before rolling; the bonus sees what's left. */
  changes: z.array(TrackChange).max(10).optional(),
  /** Offered only while this formula isn't zero. */
  when: z.string().max(200).optional(),
});
/** A result band for a roll: "10 or more: Success", "7 to 9: Success with a cost". */
export const RollOutcome = z.object({
  min: z.number().int().min(-1000).max(1000).optional(),
  max: z.number().int().min(-1000).max(1000).optional(),
  label: z.string().min(1).max(80),
  description: z.string().max(300).default(""),
  /** What this result does to the character's tracks. */
  changes: z.array(TrackChange).max(10).optional(),
  /** Things the player picks from after this result, and how many of them (1 unless it says so). */
  options: z.array(RollOption).max(12).optional(),
  choose: z.number().int().min(1).max(12).optional(),
  /** Rolls offered next, by id ("Pay the price"). */
  next: z.array(FormulaId).max(6).optional(),
  /** On a goal (see SystemGoal): it's over, and this is how ("Kept"). */
  ends: z.string().min(1).max(40).optional(),
});

const rollBody = {
  /**
   * sum: roll the dice and add the bonus. pool: roll a number of dice and count the ones that reach a target.
   * under: roll the dice and succeed on a result at or below a target. action: no dice, only what it costs and changes.
   * versus: roll the dice, add the bonus, and beat as many as you can of the challenge dice rolled against you.
   */
  mode: z.enum(["sum", "pool", "under", "best", "action", "versus"]).default("sum"),
  /**
   * Dice, as written on the table: "2d6", "1d20", "4d6k3" (keep the highest 3; kl3 the lowest). Formulas in braces
   * work out a number: "1d{4 + @might * 2}", "{@skill}d10k{@might}". (sum, under and versus; versus can do without)
   */
  dice: z.string().max(120).default("2d6"),
  /** Formula added to the dice: "@might", "@might + @rank_climb". (sum) */
  bonus: z.string().max(200).optional(),
  /** Pool: how many dice (a formula), their faces, and the lowest face that counts as a success. */
  pool: z
    .object({
      count: z.string().min(1).max(200),
      die: z.number().int().min(2).max(100).default(6),
      successAt: z.number().int().min(1).max(100).default(5),
      /** Each 1 takes a success away. */ onesCancel: z.boolean().optional(),
    })
    .optional(),
  /** Under: the number to roll at or below (a formula). */
  target: z.string().max(200).optional(),
  /**
   * Best: roll several dice and keep the highest (or lowest) one, then add the bonus. `count` is a formula; with
   * `zeroRule`, a count of 0 or less rolls two dice and keeps the lowest.
   */
  best: z
    .object({ count: z.string().min(1).max(200), die: z.number().int().min(2).max(100).default(20), keep: z.enum(["highest", "lowest"]).default("highest"), zeroRule: z.boolean().default(true) })
    .optional(),
  /** Versus: the dice to beat, each on its own (a tie doesn't beat it). The result is how many were beaten. */
  versus: z
    .object({
      count: z.number().int().min(1).max(5).default(2),
      die: z.number().int().min(2).max(100).default(10),
      /** The score never counts for more than this. */
      cap: z.number().int().min(1).max(1000).optional(),
      /** A formula: when your die shows this number, it's worth nothing. */
      void: z.string().max(200).optional(),
      /** After rolling, a track can be spent to cancel every challenge die lower than it; it's then set to `reset`. */
      burn: z.object({ track: FormulaId, reset: z.string().min(1).max(200).default("0") }).optional(),
    })
    .optional(),
  /** Different ways to make it; the player picks one. */
  ways: z.array(RollWay).max(12).optional(),
  /** The player can add a number of their own ("+1 for a friend's help"). */
  adds: z.boolean().optional(),
  /** Made on a goal of this kind (see SystemGoal), from the goal itself. */
  on: FormulaId.optional(),
  /** Ask for a difficulty number each time; the roll then says whether it met it. */
  askTarget: z.boolean().default(false),
  /** Roll the highest face again and add it (sum and pool dice). */
  explode: z.boolean().default(false),
  /** Roll twice and keep the better (advantage) or the worse (disadvantage) of the total. */
  advantage: z.enum(["none", "choose"]).default("none"),
  /** What the result means: bands over the total (sum), the successes (pool) or the margin (under). */
  outcomes: z.array(RollOutcome).max(100).default([]),
  /** What it costs: paid before rolling, and it can't be used when a track is short. */
  costs: z.array(TrackChange).max(10).optional(),
  /** What it does to tracks afterwards, whatever the result. */
  changes: z.array(TrackChange).max(10).optional(),
  /** Shown only while this formula isn't zero. */
  when: z.string().max(200).optional(),
  description: z.string().max(500).default(""),
};
export const SystemRollTemplate = z.object(rollBody);
export const SystemRoll = z.object({ id: FormulaId, name: z.string().min(1).max(60), ...rollBody });

/**
 * Something a character works towards, bit by bit: a vow, a journey, a fight, a project. The player starts one,
 * gives it a name and a rank, and marks its boxes; rolls made on it (`on`) can read and change it: `@goal_boxes`
 * (full boxes), `@goal_ticks`, `@goal_rank` (1 for the first), `@goal_flag`, and `@goal_is_<id>` for its kind; and the changes `goal` (so many marks,
 * each worth what the rank says), `goal_ticks`, `goal_rank` and `goal_flag`.
 */
export const SystemGoal = z.object({
  id: FormulaId,
  name: z.string().min(1).max(60),
  /** More than one of them ("Vows"). */
  plural: z.string().max(60).optional(),
  description: z.string().max(500).default(""),
  boxes: z.number().int().min(1).max(20).default(10),
  /** How many ticks fill a box. */
  ticks: z.number().int().min(1).max(8).default(4),
  /** From easiest to hardest; `ticks` is what one mark is worth. */
  ranks: z
    .array(z.object({ name: z.string().min(1).max(40), ticks: z.number().int().min(1).max(160), description: z.string().max(200).default("") }))
    .min(1)
    .max(10),
  /** Something that's either so or not while it lasts: who has the upper hand. */
  flag: z.object({ yes: z.string().min(1).max(60), no: z.string().min(1).max(60), start: z.boolean().default(false) }).optional(),
  /** The roll that begins one, by id: it opens as soon as the player starts it. */
  first: FormulaId.optional(),
  /** Ready ones to start from. `rank`: 1 for the first. */
  examples: z
    .array(z.object({ name: z.string().min(1).max(80), rank: z.number().int().min(1).max(10).default(1), note: z.string().max(500).default("") }))
    .max(60)
    .default([]),
});
/** Names a change can use besides tracks, on a roll made on a goal. */
export const GOAL_CHANGES = ["goal", "goal_ticks", "goal_rank", "goal_flag"] as const;

export const SystemGroup = z.object({
  id: FormulaId,
  name: z.string().min(1).max(60),
  /** Feat categories this group draws from. Empty = every feat of the system. */
  categories: z.array(z.string().max(60)).default([]),
  /** How many you take: a formula ("2", "1 + @level"). */
  count: z.string().min(1).max(200).default("1"),
  /** Every pick counts as one here, whatever its price. */
  flat: z.boolean().optional(),
  description: z.string().max(500).default(""),
  /** Offered only while this formula isn't zero. */
  when: z.string().max(200).optional(),
});
/** A field the player fills in on the sheet: a number, a counter, text, a choice or a tick box. */
export const SystemField = z.object({
  id: FormulaId,
  name: z.string().min(1).max(60),
  type: z.enum(["text", "longtext", "choice", "checkbox", "number", "counter"]).default("text"),
  /** Choice: the options. */
  options: z.array(z.string().min(1).max(80)).max(40).default([]),
  /** Number and counter: limits. Counters are drawn with + and −. */
  min: z.number().int().min(-1000).max(100_000).default(0),
  max: z.number().int().min(-1000).max(100_000).default(10),
  /** Starting value (text and choice: the text; checkbox: true or false; numbers: the number). */
  default: z.union([z.string().max(2000), z.number().int(), z.boolean()]).optional(),
  description: z.string().max(500).default(""),
});

/** What a part of a system's sheet shows. */
export const SystemWidgetKind = z.enum(["stats", "derived", "tracks", "rolls", "rests", "skills", "features", "fields", "items", "conditions", "companions", "story", "appearance", "text", "goals"]);

/** One block of a system's sheet. `ids` limit which stats, tracks, rolls, fields… it shows (empty = all). */
export const SystemWidget = z.object({
  id: FormulaId,
  kind: SystemWidgetKind,
  title: z.string().max(80).optional(),
  ids: z.array(FormulaId).max(60).default([]),
  /** A "text" widget: fixed words on the sheet (house rules, reminders). */
  text: z.string().max(5000).default(""),
  /** Shown only while this formula isn't zero ("@has_mage"). */
  when: z.string().max(200).optional(),
});

/** A page (tab) of the sheet, made of widgets. */
export const SystemSection = z.object({ id: FormulaId, name: z.string().min(1).max(60), widgets: z.array(SystemWidget).max(30).default([]), when: z.string().max(200).optional() });

/** One step of making a character, in order. */
export const SystemStep = z.object({
  id: FormulaId,
  name: z.string().min(1).max(60),
  description: z.string().max(1000).default(""),
  /** What the step asks for: the stats, the skill ranks, the picks of a feature group, some fields, or the level. */
  kind: z.enum(["stats", "skills", "group", "fields", "level"]),
  /** The group's id, or the fields' ids (empty = all fields). */
  ids: z.array(FormulaId).max(60).default([]),
});

/** What a level gives, on top of the system's base budgets. */
export const SystemLevelGain = z.object({
  level: z.number().int().min(2).max(100),
  statPoints: z.number().int().min(0).max(100).default(0),
  skillRanks: z.number().int().min(0).max(100).default(0),
  /** Extra picks in feature groups, by group id. */
  picks: z.record(FormulaId, z.number().int().min(0).max(50)).default({}),
  note: z.string().max(300).default(""),
});

export const SystemSkill = z.object({ id: FormulaId, name: z.string().min(1).max(60), stat: FormulaId.optional(), description: z.string().max(500).default("") });

/**
 * A whole game system as data, for homebrew that isn't 5e: its stats, derived numbers, tracks (health,
 * stress, luck...), rests, rolls, skills and the groups of features a character picks. Where a rules
 * edition would use classes and spell slots, a system uses only what it declares. It can still borrow the
 * rest of Weaver: items, conditions, story, appearance, companions, campaigns and the dice tray.
 * Everything is data: formulas are read by a small safe calculator, never run as code.
 */
export const SystemDef = EntityBase.extend({
  kind: z.literal("system"),
  /** How stats are set: freely, by assigning a fixed array of values, by spending a pool of points, or by rolling `statDice`. */
  statMethod: z.enum(["free", "array", "pool", "roll"]).default("pool"),
  statDice: z.string().max(40).optional(),
  statArray: z.array(z.number().int().min(-50).max(500)).max(20).default([]),
  /** Pool: points to spend above each stat's minimum. */
  statBudget: z.number().int().min(0).max(500).default(0),
  /** When the points to spend depend on something (the class, the level): a formula instead of `statBudget`. */
  statBudgetFormula: z.string().max(200).optional(),
  stats: z.array(SystemStat).max(40).default([]),
  derived: z.array(SystemDerived).max(120).default([]),
  tracks: z.array(SystemTrack).max(60).default([]),
  rests: z.array(SystemRest).max(10).default([]),
  rolls: z.array(SystemRoll).max(80).default([]),
  skills: z.array(SystemSkill).max(80).default([]),
  /** Skill ranks: at most `max` each; `budget` points to spend in total (0 = no limit), or `budgetFormula` when it depends on other things. */
  skillRanks: z
    .object({ max: z.number().int().min(1).max(50).default(3), budget: z.number().int().min(0).max(500).default(0), budgetFormula: z.string().max(200).optional() })
    .default({ max: 3, budget: 0 }),
  /** A roll every skill gets. In its formulas `@stat` is the skill's stat and `@rank` its ranks. */
  skillRoll: SystemRollTemplate.optional(),
  groups: z.array(SystemGroup).max(40).default([]),
  /** What characters work towards, bit by bit: vows, journeys, fights. */
  goals: z.array(SystemGoal).max(10).default([]),
  /** Whether characters have a level, and how high it goes (formulas can use `@level`). `xp`: points needed for level 2, 3, … */
  levels: z
    .object({
      max: z.number().int().min(1).max(100).default(10),
      /** Show the level as level × step plus a unit (NEX 5%, 10%…). */ display: z.object({ step: z.number().int().min(1).max(1000).default(1), unit: z.string().max(8).default("") }).optional(),
      xp: z.array(z.number().int().min(0)).max(100).default([]),
      gains: z.array(SystemLevelGain).max(100).default([]),
    })
    .optional(),
  fields: z.array(SystemField).max(80).default([]),
  /** The pages of the sheet. Empty: Weaver lays out everything the system declares. */
  sections: z.array(SystemSection).max(20).default([]),
  /** The steps of making a character. Empty: stats, skills, then each group. */
  steps: z.array(SystemStep).max(20).default([]),
  /** The words the screens use. Any key left out keeps Weaver's own word. */
  labels: z.partialRecord(z.enum(["sheet", "build", "stats", "derived", "tracks", "rolls", "rests", "skills", "features", "items", "story", "level"]), z.string().min(1).max(40)).default({}),
  /** What the table needs from a system character: hit-point-like track, defense-like number, initiative. */
  combat: z
    .object({
      health: FormulaId.optional(),
      defense: FormulaId.optional(),
      initiative: z.string().max(200).optional(),
      /** A roll of the system used for initiative instead of the formula. */ initiativeRoll: FormulaId.optional(),
    })
    .default({}),
  /** Numbers (stat, derived or track ids) shown for each character in the GM's party table. */
  tableSummary: z.array(FormulaId).max(6).default([]),
  /** Parts of Weaver the system also uses. */
  uses: z.array(z.enum(["inventory", "conditions", "story", "appearance", "companions"])).default(["inventory", "story"]),
});

/**
 * Descriptive text (lore) for an entry in another pack, e.g. a book's description of a species the
 * core pack defines with rules only. Shown alongside that entry; it changes no rules.
 */
export const LoreDef = EntityBase.extend({
  kind: z.literal("lore"),
  /** The entry this describes, as a full ref ("srd-5-2:goliath"). */
  target: Ref,
});

const Range = (max: number) => z.object({ min: z.number().int().min(1).max(max), max: z.number().int().min(1).max(max) }).refine((r) => r.min <= r.max, "min can't be above max");

/**
 * An adventure: a campaign prepared by one GM for others to start from (core/adventure.ts makes and reads them).
 * Its campaign is kept as it was saved, with a format number of its own, so an older adventure is brought up to
 * date by the same steps as any campaign.
 */
/** A language as browsers name it: "en", "pt-BR". */
export const LanguageTag = z
  .string()
  .max(35)
  .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/);

export const AdventureDef = EntityBase.extend({
  kind: z.literal("adventure"),
  /** The character levels and the number of players it was written for. */
  levels: Range(20).optional(),
  players: Range(20).optional(),
  /** About how many sessions it takes. */
  sessions: z.number().int().min(1).max(200).optional(),
  /** The language it's written in ("en", "pt-BR"). */
  language: LanguageTag.optional(),
  campaign: z.record(z.string(), z.unknown()),
});

export const Entity = z.discriminatedUnion("kind", [
  ClassDef,
  SubclassDef,
  SpeciesDef,
  BackgroundDef,
  FeatDef,
  SpellDef,
  ItemDef,
  ConditionDef,
  OptionalFeatureDef,
  LanguageDef,
  CreatureDef,
  RuleDef,
  TableDef,
  LoreDef,
  SystemDef,
  AdventureDef,
]);
export type Entity = z.infer<typeof Entity>;
/** What converters produce: schema defaults (empty lists, flags) may be omitted and are filled on validation. */
export type EntityInput = z.input<typeof Entity>;
export type EntityKind = Entity["kind"];
export const ENTITY_KINDS = [
  "class",
  "subclass",
  "species",
  "background",
  "feat",
  "optional-feature",
  "system",
  "spell",
  "item",
  "condition",
  "language",
  "creature",
  "rule",
  "table",
  "lore",
  "adventure",
] as const satisfies readonly EntityKind[];
export type ClassDef = z.infer<typeof ClassDef>;
export type SubclassDef = z.infer<typeof SubclassDef>;

export const PackManifest = z.object({
  /** The pack format (PACK_FORMAT). */
  schemaVersion: z.number().int().min(1).max(SCHEMA_VERSION, NEWER),
  id: Slug,
  name: z.string().min(1).max(200),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, "must be semver x.y.z"),
  description: Text.default(""),
  authors: z.array(z.string().max(200)).default([]),
  /** SPDX id or free text. Required so users know what they may redistribute. */
  license: z.string().min(1).max(200),
  /** Attribution text the license requires (e.g. CC-BY for the SRD). */
  attribution: z.string().max(2000).optional(),
  ruleset: Ruleset,
  /** Other rulesets this pack also works with (e.g. homebrew written for both 2014 and 2024 rules). */
  compatibleWith: z.array(Ruleset).default([]),
  /** packId -> minimum version (x.y.z). */
  dependencies: z.record(Slug, z.string().regex(/^\d+\.\d+\.\d+$/)).default({}),
  homepage: z.url({ protocol: /^https$/ }).optional(),
  /**
   * How to expand this pack's ruleset: the kinds of entry an expansion may hold and the steps to write one.
   * Declare it in the pack that defines the ruleset (the one whose id is the ruleset id); the Workshop shows
   * it to anyone writing an expansion and checks their entries against it.
   */
  authoring: z
    .object({
      kinds: z.array(z.enum(ENTITY_KINDS)).min(1).optional(),
      steps: z.array(z.string().min(1).max(500)).max(12).default([]),
    })
    .optional(),
  /**
   * The ruleset this pack defines (declare it in the pack whose id is the ruleset id): its name, the ruleset it
   * builds on (every pack for that one works in this one too, so a variant only adds or replaces), and where
   * creation-time ability increases come from, and the languages everyone starts with.
   */
  rulesetInfo: z
    .object({
      name: z.string().min(1).max(120).optional(),
      basedOn: Ruleset.optional(),
      abilityIncreases: z.enum(["background", "species"]).optional(),
      /** Languages every character knows, and how many they choose. */
      languages: LanguageGrant.optional(),
    })
    .optional(),
});
export type PackManifest = z.infer<typeof PackManifest>;

export const Pack = z.preprocess(
  (raw) => upgrade(PACK_FORMAT, raw),
  z.object({
    manifest: PackManifest,
    content: z.array(Entity).max(10_000),
  }),
);
export type Pack = z.infer<typeof Pack>;

/** Readable names for optional feature type codes. */
export const OPTIONAL_FEATURE_TYPES: Record<string, string> = {
  EI: "Eldritch Invocation",
  MM: "Metamagic",
  "MV:B": "Maneuver",
  AI: "Artificer Infusion",
  AS: "Arcane Shot",
  ED: "Elemental Discipline",
  PB: "Pact Boon",
  RN: "Rune",
  RP: "Rune",
  "FS:F": "Fighting Style",
  "FS:R": "Fighting Style",
  "FS:P": "Fighting Style",
  "FS:B": "Fighting Style",
};

/** Normalizes community-style progressions ({"3": 3, "7": 5} or a 20-item array) to 20 totals. */
export function knownByLevel(progression: Record<string, number> | number[]): number[] {
  if (Array.isArray(progression)) return Array.from({ length: 20 }, (_, i) => progression[i] ?? progression.at(-1) ?? 0);
  const steps = Object.entries(progression)
    .map(([l, n]) => [Number(l), n] as const)
    .sort((a, b) => a[0] - b[0]);
  return Array.from({ length: 20 }, (_, i) => steps.filter(([l]) => l <= i + 1).at(-1)?.[1] ?? 0);
}
