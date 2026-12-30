/**
 * Ready-made pieces for a game system: health, magic, classes, a clock, random tables… One click adds a piece
 * with everything it needs (tracks, rolls, a group and a few sample features), fitted to the stats the system
 * already has. A piece is only a starting point: all of it can be changed or removed afterwards.
 */
import { t, msg } from "../i18n";
import { Entity, type EntityInput } from "./schema";
import { sectionsOf, type SystemEntry } from "./system";

export type System = Extract<Entity, { kind: "system" }>;
type SystemInput = Extract<EntityInput, { kind: "system" }>;
type Lists = "stats" | "derived" | "tracks" | "rests" | "rolls" | "skills" | "groups" | "fields" | "goals" | "sections";

/** What a piece adds: entries of the system's lists, a few settings it didn't have, and entries of the pack. */
interface Piece extends Partial<Pick<SystemInput, Lists | "levels" | "skillRanks" | "skillRoll" | "combat" | "uses" | "tableSummary">> {
  entries?: EntityInput[];
}

export interface SystemBlock {
  id: string;
  name: string;
  description: string;
  make: (sys: System) => Piece;
}

const feat = (id: string, category: string, name: string, description: string, more: Partial<Extract<EntityInput, { kind: "feat" }>> = {}): EntityInput => ({
  kind: "feat",
  id,
  name,
  description,
  tags: [],
  category,
  ...more,
});
const action = (id: string, name: string, more: Partial<NonNullable<SystemInput["rolls"]>[number]>) => ({ id, name, mode: "action" as const, description: "", ...more });

/** The system's first and second stats, to build on; a plain number when it has none. */
const main = (sys: System) => (sys.stats[0] ? `@${sys.stats[0].id}` : "2");
const second = (sys: System) => (sys.stats[1] ? `@${sys.stats[1].id}` : main(sys));
/** A bonus that suits the system: the stat's modifier where stats are scores up to 20. */
const bonusOf = (sys: System, stat: string) => (stat.startsWith("@") && sys.derived.some((d) => `@${d.id}` === `${stat}_mod`) ? `${stat}_mod` : stat);
const restOf = (sys: System) => sys.rests[0]?.id ?? "rest";
const rests = (sys: System) => (sys.rests.length ? [] : [{ id: "rest", name: t("Rest"), description: "" }]);
/** The dice the system's rolls use, so new ones feel the same. */
const diceOf = (sys: System) => sys.rolls.find((r) => r.mode === "sum" && !r.dice.includes("{"))?.dice ?? "2d6";
const statBonus = (sys: System, i: number) => (sys.stats[i] ? [{ target: `stat:${sys.stats[i].id}`, value: "1" }] : []);

export const SYSTEM_BLOCKS: SystemBlock[] = [
  {
    id: "health",
    name: msg("Health"),
    description: msg("How much harm someone can take, refilled by a rest."),
    make: (sys) => ({
      tracks: [{ id: "health", name: t("Health"), max: `10 + ${bonusOf(sys, main(sys))}`, start: "full", style: "bar", recharge: restOf(sys), description: "" }],
      rests: rests(sys),
      combat: { health: "health" },
      tableSummary: ["health"],
    }),
  },
  {
    id: "fight",
    name: msg("Attack and defense"),
    description: msg("A defense number, and an attack roll against someone else's."),
    make: (sys) => ({
      derived: [{ id: "defense", name: t("Defense"), formula: `10 + ${bonusOf(sys, second(sys))}`, description: "" }],
      rolls: [
        { id: "attack", name: t("Attack"), dice: diceOf(sys), bonus: bonusOf(sys, main(sys)), askTarget: true, description: "" },
        { id: "damage", name: t("Damage"), dice: "1d6", bonus: bonusOf(sys, main(sys)), description: "" },
      ],
      combat: { defense: "defense", initiative: bonusOf(sys, second(sys)) },
      tableSummary: ["defense"],
    }),
  },
  {
    id: "classes",
    name: msg("Classes and talents"),
    description: msg("One class each, with talents only that class can take."),
    make: (sys) => ({
      groups: [
        { id: "class", name: t("Class"), categories: ["class"], count: "1", description: "" },
        { id: "talents", name: t("Talents"), categories: ["talent"], count: sys.levels ? "1 + floor(@level / 2)" : "1", description: "", when: "@has_warrior || @has_mage || @has_rogue" },
      ],
      entries: [
        feat("warrior", "class", t("Warrior"), t("Stands in front."), { systemEffects: sys.tracks.some((x) => x.id === "health") ? [{ target: "track:health", value: "4" }] : statBonus(sys, 0) }),
        feat("mage", "class", t("Mage"), t("Bends the rules of the world."), { systemEffects: statBonus(sys, 1) }),
        feat("rogue", "class", t("Rogue"), t("Gets in, gets out."), { systemEffects: statBonus(sys, sys.stats.length > 2 ? 2 : 0) }),
        feat("shield-wall", "talent", t("Shield wall"), t("You can protect someone beside you."), { systemRequires: "@has_warrior", prerequisite: t("Warrior") }),
        feat("second-sight", "talent", t("Second sight"), t("You notice magic nearby."), { systemRequires: "@has_mage", prerequisite: t("Mage") }),
        feat("light-fingers", "talent", t("Light fingers"), t("Nobody sees you take small things."), { systemRequires: "@has_rogue", prerequisite: t("Rogue") }),
      ],
    }),
  },
  {
    id: "ancestry",
    name: msg("Ancestries"),
    description: msg("Where someone comes from, with a bonus."),
    make: (sys) => ({
      groups: [{ id: "ancestry", name: t("Ancestry"), categories: ["ancestry"], count: "1", description: "" }],
      entries: [
        feat("mountain-folk", "ancestry", t("Mountain folk"), t("Sturdy and patient."), { systemEffects: statBonus(sys, 0) }),
        feat("river-folk", "ancestry", t("River folk"), t("Quick with words and boats."), { systemEffects: statBonus(sys, 1) }),
        feat("star-born", "ancestry", t("Star-born"), t("Not from here, and it shows."), { systemEffects: statBonus(sys, Math.min(2, Math.max(0, sys.stats.length - 1))) }),
      ],
    }),
  },
  {
    id: "magic",
    name: msg("Magic and mana"),
    description: msg("Spells to pick, each paid with mana."),
    make: (sys) => ({
      tracks: [{ id: "mana", name: t("Mana"), max: `max(3, 5 + ${bonusOf(sys, second(sys))})`, start: "full", style: "number", recharge: restOf(sys), description: "" }],
      rests: rests(sys),
      rolls: [{ id: "cast", name: t("Cast a spell"), dice: diceOf(sys), bonus: bonusOf(sys, second(sys)), askTarget: true, description: "" }],
      groups: [{ id: "spells", name: t("Spells"), categories: ["spell"], count: "2", description: "" }],
      entries: [
        feat("spark", "spell", t("Spark"), t("A bolt of fire at something you see."), { systemUse: { costs: [{ track: "mana", amount: "1" }], roll: "cast" } }),
        feat("mend", "spell", t("Mend"), t("Closes a wound or fixes a small object."), { systemUse: { costs: [{ track: "mana", amount: "2" }], roll: "cast" } }),
        feat("veil", "spell", t("Veil"), t("You fade from sight while you stand still."), { systemUse: { costs: [{ track: "mana", amount: "3" }] } }),
      ],
    }),
  },
  {
    id: "skills",
    name: msg("Skills"),
    description: msg("Six skills with ranks, and a roll for each."),
    make: (sys) => {
      const stat = (i: number) => (sys.stats.length ? { stat: sys.stats[i % sys.stats.length].id } : {});
      return {
        skills: [
          { id: "climb", name: t("Climb"), ...stat(0), description: "" },
          { id: "sneak", name: t("Sneak"), ...stat(1), description: "" },
          { id: "spot", name: t("Spot"), ...stat(2), description: "" },
          { id: "tinker", name: t("Tinker"), ...stat(3), description: "" },
          { id: "lore", name: t("Lore"), ...stat(4), description: "" },
          { id: "charm", name: t("Charm"), ...stat(5), description: "" },
        ],
        skillRanks: { max: 3, budget: 6 },
        skillRoll: { dice: diceOf(sys), bonus: sys.derived.some((d) => d.id === `${sys.stats[0]?.id}_mod`) ? "mod(@stat) + @rank" : "@stat + @rank", askTarget: true, description: "" },
      };
    },
  },
  {
    id: "levels",
    name: msg("Levels"),
    description: msg("Ten levels from experience; every second one gives a stat point."),
    make: (sys) => ({
      levels: {
        max: 10,
        xp: [10, 25, 45, 70, 100, 135, 175, 220, 270],
        gains: sys.statMethod === "pool" ? [2, 4, 6, 8, 10].map((level) => ({ level, statPoints: 1, note: "" })) : [],
      },
    }),
  },
  {
    id: "traits",
    name: msg("Merits and flaws"),
    description: msg("Traits with a price: flaws give points back."),
    make: () => ({
      groups: [{ id: "traits", name: t("Merits and flaws"), categories: ["trait"], count: "3", description: "" }],
      entries: [
        feat("well-known", "trait", t("Well known"), t("People have heard of you, mostly good things."), { systemCost: 1 }),
        feat("rich", "trait", t("Rich"), t("Money is rarely the problem."), { systemCost: 3 }),
        feat("bad-temper", "trait", t("Bad temper"), t("You say it out loud."), { systemCost: -1 }),
        feat("hunted", "trait", t("Hunted"), t("Someone is looking for you, and they're good at it."), { systemCost: -2 }),
      ],
    }),
  },
  {
    id: "luck",
    name: msg("Luck"),
    description: msg("Three points to spend when it matters."),
    make: (sys) => ({
      tracks: [{ id: "luck", name: t("Luck"), max: "3", start: "full", style: "pips", recharge: restOf(sys), description: "" }],
      rests: rests(sys),
      rolls: [action("spend_luck", t("Spend luck"), { costs: [{ track: "luck", amount: "1" }], description: t("Roll again, or avoid something bad.") })],
    }),
  },
  {
    id: "stress",
    name: msg("Stress"),
    description: msg("It builds up under pressure; relaxing rolls it down."),
    make: () => ({
      tracks: [{ id: "stress", name: t("Stress"), max: "9", start: "empty", style: "pips", description: "" }],
      rolls: [
        action("push", t("Push yourself"), { changes: [{ track: "stress", amount: "2" }] }),
        { id: "relax", name: t("Relax"), dice: "1d6", changes: [{ track: "stress", amount: "-@total" }], description: "" },
      ],
    }),
  },
  {
    id: "quests",
    name: msg("Something to work towards"),
    description: msg("A quest with ten boxes to fill, and a roll that says how it ends."),
    make: () => ({
      goals: [
        {
          id: "quest",
          name: t("Quest"),
          plural: t("Quests"),
          ranks: [
            { name: t("Easy"), ticks: 12 },
            { name: t("Hard"), ticks: 8 },
            { name: t("Epic"), ticks: 4 },
          ],
        },
      ],
      rolls: [
        action("quest_step", t("A step closer"), { on: "quest", changes: [{ track: "goal", amount: "1" }] }),
        {
          id: "quest_end",
          name: t("See it through"),
          on: "quest",
          mode: "versus",
          dice: "",
          bonus: "@goal_boxes",
          versus: { count: 2, die: 10 },
          description: t("Every full box counts."),
          outcomes: [
            { min: 2, label: t("Done"), description: t("It ends as you hoped."), ends: t("Done") },
            { min: 1, label: t("Done, at a price"), description: t("It ends, and something is left to put right."), ends: t("Done") },
            { max: 0, label: t("Not yet"), description: t("There's more to it than you thought."), changes: [{ track: "goal", amount: "-1" }] },
          ],
        },
      ],
    }),
  },
  {
    id: "wounds",
    name: msg("Conditions that hurt"),
    description: msg("Wounded and exhausted, each making rolls worse."),
    make: (sys) => {
      const worse = sys.rolls
        .filter((r) => r.mode !== "action")
        .slice(0, 30)
        .map((r) => ({ target: `roll:${r.id}`, value: "-1" }));
      return {
        uses: ["conditions"],
        entries: [
          { kind: "condition", id: "wounded", name: t("Wounded"), description: t("Everything is harder until you're treated."), tags: [], systemEffects: worse },
          { kind: "condition", id: "exhausted", name: t("Exhausted"), description: t("You need sleep."), tags: [], systemEffects: worse },
        ],
      };
    },
  },
  {
    id: "clock",
    name: msg("Danger clock"),
    description: msg("A clock that fills up until something happens."),
    make: () => ({
      tracks: [{ id: "danger", name: t("Danger"), max: "6", start: "empty", style: "clock", description: "" }],
      rolls: [action("tick", t("Danger grows"), { changes: [{ track: "danger", amount: "1" }] })],
    }),
  },
  {
    id: "table",
    name: msg("Random table"),
    description: msg("Roll a die and read what happens."),
    make: () => ({
      rolls: [
        {
          id: "complication",
          name: t("Complication"),
          dice: "1d6",
          description: "",
          outcomes: [t("Something breaks."), t("Someone saw you."), t("The way back is closed."), t("You lost something."), t("An old rival is here."), t("It was a trap.")].map((label, i) => ({
            min: i + 1,
            max: i + 1,
            label,
            description: "",
          })),
        },
      ],
    }),
  },
  {
    id: "money",
    name: msg("Money and load"),
    description: msg("Coins, and a limit to what someone carries."),
    make: (sys) => ({
      fields: [{ id: "coins", name: t("Coins"), type: "number", min: 0, max: 100_000, default: 10, description: "" }],
      derived: [
        { id: "load", name: t("Load"), formula: "@items_weight", description: "" },
        { id: "load_limit", name: t("Load limit"), formula: `20 + ${bonusOf(sys, main(sys))} * 5`, description: "" },
      ],
      uses: ["inventory"],
    }),
  },
  {
    id: "ship",
    name: msg("A ship or a base"),
    description: msg("A page of its own, with a name, hull and supplies."),
    make: () => ({
      fields: [
        { id: "ship_name", name: t("Ship name"), type: "text", description: "" },
        { id: "ship_notes", name: t("About the ship"), type: "longtext", description: "" },
      ],
      tracks: [
        { id: "hull", name: t("Hull"), max: "20", start: "full", style: "bar", description: "" },
        { id: "supplies", name: t("Supplies"), max: "6", start: "full", style: "pips", description: "" },
      ],
      sections: [
        {
          id: "ship",
          name: t("Ship"),
          widgets: [
            { id: "ship_fields", kind: "fields", ids: ["ship_name", "ship_notes"], title: t("Ship") },
            { id: "ship_tracks", kind: "tracks", ids: ["hull", "supplies"] },
          ],
        },
      ],
    }),
  },
];

const LISTS: Lists[] = ["stats", "derived", "tracks", "rests", "rolls", "skills", "groups", "fields", "goals", "sections"];
/** The part of a sheet's page that shows each list. */
const WIDGET = { stats: "stats", derived: "derived", tracks: "tracks", rolls: "rolls", skills: "skills", groups: "features", fields: "fields", rests: "rests", goals: "goals" } as const;

/** Does the system have the piece already (all the parts it brings)? */
export function hasBlock(sys: System, entries: readonly Entity[], block: SystemBlock): boolean {
  const p = block.make(sys);
  return (
    LISTS.every((k) => (p[k] ?? []).every((x) => (sys[k] as { id: string }[]).some((y) => y.id === x.id))) &&
    (p.entries ?? []).every((e) => entries.some((x) => x.id === e.id)) &&
    (!p.levels || !!sys.levels)
  );
}

/** Adds a piece to a system. What the system has already stays as it is. Returns the new system and the entries the pack gains. */
export function addBlock(sys: System, entries: readonly Entity[], block: SystemBlock): { system: System; entries: Entity[] } {
  const p = block.make(sys);
  const next: Record<string, unknown> = { ...sys };
  // A page of its own only works beside the other pages: write out the ones Weaver was laying out by itself.
  if (p.sections && !sys.sections.length) next.sections = structuredClone(sectionsOf(sys as SystemEntry));
  const added: Partial<Record<Lists, string[]>> = {};
  for (const k of LISTS) {
    const have = next[k] as { id: string }[];
    const fresh = ((p[k] ?? []) as { id: string }[]).filter((x) => !have.some((y) => y.id === x.id));
    next[k] = [...have, ...fresh];
    added[k] = fresh.map((x) => x.id);
  }
  // A system with its own pages shows the new parts on the first one, unless some page has them already.
  const pages = next.sections as { widgets: { id: string; kind: string; ids?: string[] }[] }[];
  if (sys.sections.length || p.sections) {
    for (const [list, kind] of Object.entries(WIDGET)) {
      const ids = added[list as Lists] ?? [];
      const all = pages.flatMap((s) => s.widgets).filter((w) => w.kind === kind);
      const missing = ids.filter((id) => !all.some((w) => !w.ids?.length || w.ids.includes(id)));
      if (missing.length && pages[0]) next.sections = [{ ...pages[0], widgets: [...pages[0].widgets, { id: `${kind}_${block.id}`, kind, ids: missing }] }, ...pages.slice(1)];
    }
  }
  if (sys.steps.length) {
    const steps: unknown[] = [];
    for (const g of p.groups ?? []) if (added.groups?.includes(g.id)) steps.push({ id: `pick_${g.id}`.slice(0, 31), name: g.name, kind: "group", ids: [g.id] });
    if (added.skills?.length && !sys.steps.some((s) => s.kind === "skills")) steps.push({ id: "skills", name: t("Skills"), kind: "skills" });
    if (p.levels && !sys.steps.some((s) => s.kind === "level")) steps.unshift({ id: "level", name: t("Level"), kind: "level" });
    next.steps = [...sys.steps, ...steps];
  }
  if (p.levels && !sys.levels) next.levels = p.levels;
  if (p.skillRoll && !sys.skillRoll) next.skillRoll = p.skillRoll;
  if (p.skillRanks && !sys.skills.length) next.skillRanks = p.skillRanks;
  next.combat = { ...p.combat, ...sys.combat };
  next.uses = [...new Set([...sys.uses, ...(p.uses ?? [])])];
  next.tableSummary = [...new Set([...sys.tableSummary, ...(p.tableSummary ?? [])])].slice(0, 6);
  return {
    system: Entity.parse(next) as System,
    entries: (p.entries ?? []).filter((e) => !entries.some((x) => x.id === e.id)).map((e) => Entity.parse(e)),
  };
}
