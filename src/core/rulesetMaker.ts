/**
 * Making a new ruleset in the Workshop. A ruleset is a pack whose id is the ruleset id, saying what it is
 * (`rulesetInfo`). Two ways to start:
 * - a variant of a ruleset that exists (5e with house rules): it builds on that one, so all its packs work
 *   in the variant, which adds its own content and can change where ability increases come from;
 * - a game system of your own: one `system` entry holding everything a character has (stats, formulas,
 *   tracks, rests, rolls, skills, feature groups, levels, build steps, sheet pages, words), starting from
 *   one of the shapes below. Every part stays editable afterwards; these are only starting points.
 */
import { t, msg } from "../i18n";
import { newManifest } from "./authoring";
import { addBlock, SYSTEM_BLOCKS } from "./systemBlocks";
import { Entity, Pack, Ruleset, Slug, type EntityInput, type PackManifest } from "./schema";

export interface SystemPreset {
  id: string;
  name: string;
  description: string;
  make: () => EntityInput;
  /** Pieces added on top (systemBlocks.ts), in order. */
  blocks?: string[];
}

const base = (name: string) => ({ id: "system", name, description: "", tags: [], kind: "system" as const });
const check = (id: string, name: string) => ({ id: `${id}_check`, name: t("{name} check", { name }), dice: "1d20", bonus: `@${id}_mod`, description: "" });

/** The shapes a new game system can start from. */
export const SYSTEM_PRESETS: SystemPreset[] = [
  {
    id: "simple",
    name: msg("Simple start"),
    description: msg("Two stats, health and one roll: the smallest system to grow from."),
    make: () => ({
      ...base(t("My system")),
      statMethod: "pool",
      statBudget: 6,
      stats: [
        { id: "might", name: t("Might"), description: "", min: 0, max: 5, default: 0 },
        { id: "wits", name: t("Wits"), description: "", min: 0, max: 5, default: 0 },
      ],
      tracks: [{ id: "health", name: t("Health"), max: "6 + @might", start: "full", style: "number", recharge: "rest", description: "" }],
      rests: [{ id: "rest", name: t("Rest"), description: "" }],
      rolls: [
        { id: "might_check", name: t("Might check"), dice: "2d6", bonus: "@might", description: "" },
        { id: "wits_check", name: t("Wits check"), dice: "2d6", bonus: "@wits", description: "" },
      ],
      combat: { health: "health", initiative: "@wits" },
      uses: ["inventory", "conditions", "story"],
    }),
  },
  {
    id: "d20",
    name: msg("Six stats and a d20"),
    description: msg("Scores from 1 to 20 with modifiers, a d20 check per stat, levels 1 to 20, health and defense."),
    make: () => {
      const stats = [
        ["strength", t("Strength")],
        ["agility", t("Agility")],
        ["endurance", t("Endurance")],
        ["intellect", t("Intellect")],
        ["insight", t("Insight")],
        ["presence", t("Presence")],
      ] as const;
      return {
        ...base(t("My system")),
        statMethod: "array",
        statArray: [15, 14, 13, 12, 10, 8],
        stats: stats.map(([id, name]) => ({ id, name, abbr: name.slice(0, 3).toUpperCase(), description: "", min: 1, max: 20, default: 10 })),
        derived: [
          ...stats.map(([id, name]) => ({ id: `${id}_mod`, name: t("{name} modifier", { name }), formula: `mod(@${id})`, description: "" })),
          { id: "defense", name: t("Defense"), formula: "10 + @agility_mod", description: "" },
          { id: "proficiency", name: t("Proficiency"), formula: "2 + floor((@level - 1) / 4)", description: "" },
        ],
        tracks: [{ id: "health", name: t("Health"), max: "8 + @endurance_mod + (@level - 1) * (5 + @endurance_mod)", start: "full", style: "number", recharge: "long_rest", description: "" }],
        rests: [
          { id: "short_rest", name: t("Short rest"), description: "" },
          { id: "long_rest", name: t("Long rest"), description: "" },
        ],
        rolls: stats.map(([id, name]) => ({ ...check(id, name), advantage: "choose", askTarget: true })),
        levels: { max: 20, xp: [], gains: [] },
        combat: { health: "health", defense: "defense", initiative: "@agility_mod" },
        tableSummary: ["health", "defense"],
        uses: ["inventory", "conditions", "story", "appearance", "companions"],
      };
    },
  },
  {
    id: "2d6",
    name: msg("2d6 and outcomes"),
    description: msg("Four small stats from -1 to +3; rolls of 2d6 that read as a full success, a success at a cost, or a miss."),
    make: () => {
      const stats = [
        ["might", t("Might")],
        ["grace", t("Grace")],
        ["wits", t("Wits")],
        ["heart", t("Heart")],
      ] as const;
      const outcomes = [
        { min: 10, label: t("Full success"), description: "" },
        { min: 7, max: 9, label: t("Success at a cost"), description: "" },
        { max: 6, label: t("Miss: the GM makes a move"), description: "" },
      ];
      return {
        ...base(t("My system")),
        statMethod: "array",
        statArray: [2, 1, 0, -1],
        stats: stats.map(([id, name]) => ({ id, name, description: "", min: -1, max: 3, default: 0 })),
        tracks: [
          { id: "harm", name: t("Harm"), max: "6", start: "empty", style: "pips", description: "" },
          { id: "xp", name: t("Experience"), max: "5", start: "empty", style: "pips", description: "" },
        ],
        rolls: stats.map(([id, name]) => ({ id: `${id}_roll`, name: t("Roll with {name}", { name }), dice: "2d6", bonus: `@${id}`, outcomes, description: "" })),
        groups: [{ id: "moves", name: t("Moves"), categories: [], count: "2", description: "" }],
        combat: { initiative: "@grace" },
        uses: ["inventory", "story", "appearance"],
      };
    },
  },
  {
    id: "percentile",
    name: msg("Percentile skills"),
    description: msg("Three stats and skills with ranks; roll d100 at or under the skill's chance."),
    make: () => ({
      ...base(t("My system")),
      statMethod: "pool",
      statBudget: 15,
      stats: [
        { id: "body", name: t("Body"), description: "", min: 1, max: 10, default: 1 },
        { id: "mind", name: t("Mind"), description: "", min: 1, max: 10, default: 1 },
        { id: "spirit", name: t("Spirit"), description: "", min: 1, max: 10, default: 1 },
      ],
      skills: [
        { id: "athletics", name: t("Athletics"), stat: "body", description: "" },
        { id: "stealth", name: t("Stealth"), stat: "body", description: "" },
        { id: "lore", name: t("Lore"), stat: "mind", description: "" },
        { id: "notice", name: t("Notice"), stat: "mind", description: "" },
        { id: "persuade", name: t("Persuade"), stat: "spirit", description: "" },
        { id: "willpower", name: t("Willpower"), stat: "spirit", description: "" },
      ],
      skillRanks: { max: 5, budget: 10 },
      skillRoll: { mode: "under", dice: "1d100", target: "@stat * 5 + @rank * 10", description: "" },
      tracks: [
        { id: "health", name: t("Health"), max: "10 + @body * 2", start: "full", style: "number", description: "" },
        { id: "sanity", name: t("Sanity"), max: "@spirit * 5", start: "full", style: "number", description: "" },
      ],
      combat: { health: "health", initiative: "@mind" },
      tableSummary: ["health", "sanity"],
      uses: ["inventory", "conditions", "story"],
    }),
  },
  {
    id: "pool",
    name: msg("Dice pool"),
    description: msg("Stats from 1 to 5 give that many d10; each 8 or more is a success."),
    make: () => {
      const stats = [
        ["strength", t("Strength")],
        ["dexterity", t("Dexterity")],
        ["wits", t("Wits")],
        ["charisma", t("Charisma")],
      ] as const;
      return {
        ...base(t("My system")),
        statMethod: "pool",
        statBudget: 6,
        stats: stats.map(([id, name]) => ({ id, name, description: "", min: 1, max: 5, default: 1 })),
        tracks: [{ id: "health", name: t("Health"), max: "5 + @strength", start: "full", style: "pips", description: "" }],
        rolls: stats.map(([id, name]) => ({
          id: `${id}_pool`,
          name: t("Roll {name}", { name }),
          mode: "pool",
          pool: { count: `@${id}`, die: 10, successAt: 8 },
          outcomes: [
            { max: 0, label: t("Failure"), description: "" },
            { min: 1, max: 2, label: t("Success"), description: "" },
            { min: 3, label: t("Great success"), description: "" },
          ],
          description: "",
        })),
        combat: { health: "health", initiative: "@dexterity" },
        uses: ["inventory", "conditions", "story"],
      };
    },
  },
  {
    id: "oldschool",
    name: msg("Old-school adventure"),
    description: msg("Six stats rolled with 3d6, classes, levels, health, attacks and coins."),
    blocks: ["levels", "health", "fight", "classes", "money"],
    make: () => {
      const stats = [
        ["strength", t("Strength")],
        ["agility", t("Agility")],
        ["endurance", t("Endurance")],
        ["intellect", t("Intellect")],
        ["insight", t("Insight")],
        ["presence", t("Presence")],
      ] as const;
      return {
        ...base(t("My system")),
        statMethod: "roll",
        statDice: "3d6",
        stats: stats.map(([id, name]) => ({ id, name, abbr: name.slice(0, 3).toUpperCase(), description: "", min: 1, max: 20, default: 10 })),
        derived: stats.map(([id, name]) => ({ id: `${id}_mod`, name: t("{name} modifier", { name }), formula: `mod(@${id})`, description: "" })),
        rolls: stats.map(([id, name]) => ({ ...check(id, name), askTarget: true })),
        uses: ["inventory", "conditions", "story"],
      };
    },
  },
  {
    id: "step",
    name: msg("Bigger dice"),
    description: msg("A better stat rolls a bigger die: d4, d6, d8, d10, d12. The highest face rolls again."),
    blocks: ["luck"],
    make: () => {
      const stats = [
        ["vigor", t("Vigor")],
        ["agility", t("Agility")],
        ["smarts", t("Smarts")],
        ["spirit", t("Spirit")],
      ] as const;
      return {
        ...base(t("My system")),
        statMethod: "pool",
        statBudget: 5,
        stats: stats.map(([id, name]) => ({ id, name, description: "", min: 1, max: 5, default: 1 })),
        tracks: [{ id: "wounds", name: t("Wounds"), max: "3", start: "empty", style: "pips", description: "" }],
        rolls: stats.map(([id, name]) => ({
          id: `${id}_roll`,
          name: t("Roll {name}", { name }),
          dice: `1d{2 + @${id} * 2}`,
          explode: true,
          outcomes: [
            { max: 3, label: t("Failure"), description: "" },
            { min: 4, max: 7, label: t("Success"), description: "" },
            { min: 8, label: t("Great success"), description: "" },
          ],
          description: "",
        })),
        combat: { initiative: "@agility" },
        uses: ["inventory", "conditions", "story"],
      };
    },
  },
  {
    id: "story",
    name: msg("Story first"),
    description: msg("No stats: words about your character, stress, a danger clock, and one roll for when it could go either way."),
    blocks: ["stress", "clock"],
    make: () => ({
      ...base(t("My system")),
      statMethod: "free",
      fields: [
        { id: "want", name: t("What do you want?"), type: "text", description: "" },
        { id: "fear", name: t("What are you afraid of?"), type: "text", description: "" },
        { id: "bond", name: t("Who do you trust?"), type: "longtext", description: "" },
      ],
      rolls: [
        {
          id: "fate",
          name: t("Ask fate"),
          dice: "1d6",
          description: "",
          outcomes: [
            { max: 2, label: t("No, and it gets worse"), description: "" },
            { min: 3, max: 4, label: t("Yes, but at a cost"), description: "" },
            { min: 5, label: t("Yes"), description: "" },
          ],
        },
      ],
      uses: ["story", "appearance"],
    }),
  },
  {
    id: "blank",
    name: msg("Blank"),
    description: msg("Nothing yet: build every part yourself."),
    make: () => ({ ...base(t("My system")), statMethod: "free", uses: ["inventory", "story"] }),
  },
];

export type RulesetStart = { kind: "variant"; basedOn: string; abilityIncreases?: "background" | "species" } | { kind: "system"; preset: string };

/** The longest id a ruleset can have. */
const MAX_ID = 41;

/** An id for a name, always a valid one that isn't taken ("Grim 5e" → grim-5e, then grim-5e-2). */
export function idFor(name: string, taken: readonly string[], fallback = "my-rules"): string {
  const slug =
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+/, "")
      .slice(0, MAX_ID - 4)
      .replace(/-+$/, "") || fallback;
  let id = slug;
  for (let n = 2; taken.includes(id); n++) id = `${slug}-${n}`;
  return id;
}

/** Why a ruleset can't have this id, in words; undefined when it can. */
export function idProblem(id: string, taken: readonly string[]): string | undefined {
  if (!id) return t("Give it an id.");
  if (id.length > MAX_ID) return t("At most {n} characters.", { n: MAX_ID });
  if (!Slug.safeParse(id).success || !Ruleset.safeParse(id).success) return t("Only lowercase letters, digits and dashes, starting with a letter or digit.");
  return taken.includes(id) ? t("That id is taken.") : undefined;
}

/** The pack that defines a new ruleset. */
export function newRulesetPack(id: string, fullName: string, start: RulesetStart): Pack {
  const name = fullName.slice(0, 120);
  if (start.kind === "variant") {
    // Built on the base's core rules, like an expansion of it, but under its own ruleset id.
    const m = newManifest(id, name, start.basedOn);
    const manifest: PackManifest = { ...m, ruleset: id, rulesetInfo: { name, basedOn: start.basedOn, ...(start.abilityIncreases ? { abilityIncreases: start.abilityIncreases } : {}) } };
    return Pack.parse({ manifest, content: [] });
  }
  const preset = SYSTEM_PRESETS.find((p) => p.id === start.preset) ?? SYSTEM_PRESETS[0];
  const manifest: PackManifest = { ...newManifest(id, name, id), dependencies: {}, rulesetInfo: { name } };
  const system = Entity.parse({ ...preset.make(), name });
  let content: { system: typeof system; entries: Entity[] } = { system, entries: [] };
  for (const id of preset.blocks ?? []) {
    const block = SYSTEM_BLOCKS.find((b) => b.id === id);
    if (!block || content.system.kind !== "system") continue;
    const next = addBlock(content.system, content.entries, block);
    content = { system: next.system, entries: [...content.entries, ...next.entries] };
  }
  return Pack.parse({ manifest, content: [content.system, ...content.entries] });
}
