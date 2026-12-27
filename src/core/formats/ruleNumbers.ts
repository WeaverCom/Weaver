/**
 * Numbers a feature, trait or item always changes, read from its words or, for the SRD's own class features, by
 * name: speed, ability scores, critical hits, saving throws, Martial Arts, casts without a slot. Run on converted
 * content, and on packs saved before the pack format could say these things (PACK_FORMAT, step 4), so it imports
 * nothing.
 */
// biome-ignore lint/suspicious/noExplicitAny: shapes of outside files, checked field by field
type Raw = Record<string, any>;

const ABILITY: Record<string, string> = { strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha" };
const ABILITY_WORD = "(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)";

/** Saving throws a feature gives proficiency in: "You gain proficiency in Wisdom and Charisma saving throws". */
export function savesFromText(text: string): string[] | undefined {
  if (/\b(?:grants?|gain) (?:you )?proficiency in all saving throws\b/i.test(text)) return Object.values(ABILITY);
  const m = new RegExp(`\\byou gain proficiency in ${ABILITY_WORD}(?: and ${ABILITY_WORD})? saving throws\\b`, "i").exec(text);
  return m ? [m[1], m[2]].filter(Boolean).map((a) => ABILITY[a.toLowerCase()]) : undefined;
}

/**
 * Numbers a feature always changes, read from its words: ability scores that go up, a wider critical hit, hit points
 * for every level. What depends on a target, a choice or a moment stays with the player.
 */
export function featureModsFromText(text: string, level: number): Mod[] {
  const out: Mod[] = [];
  const up = new RegExp(
    `\\bYour ${ABILITY_WORD}(?: and ${ABILITY_WORD})? scores? increases? by (\\d+)(?:, to a maximum of (\\d+)|\\. Your maximum for (?:those scores|that score) is now (\\d+))`,
    "i",
  ).exec(text);
  if (up) for (const a of [up[1], up[2]].filter(Boolean)) out.push({ target: "score", ability: ABILITY[a.toLowerCase()], value: Number(up[3]), max: Number(up[4] ?? up[5]) });
  const crit = /\byour (?:weapon attacks|attack rolls with weapons and unarmed strikes)(?: can)?(?: now)? score a critical hit on a roll of (\d+)/i.exec(text);
  if (crit) out.push({ target: "critical", value: 20 - Number(crit[1]) });
  // "increases by 3, and it increases by 1 whenever you gain another Sorcerer level", learned at level 3: 1 a level.
  const hp = /\byour hit point maximum increases by (\d+)(?:,| and)(?: and)?(?: it)? increases by 1 (?:again )?whenever you gain (?:a|another) (?:\w+ )?level\b/i.exec(text);
  if (hp && Number(hp[1]) === level) out.push({ target: "hp", value: "level" });
  return out;
}

/** What wearing an item does to an ability score. Books studied once and potions are left to the player. */
export function itemScoresFromText(text: string): Mod[] {
  const out: Mod[] = [];
  const is = new RegExp(`\\byour ${ABILITY_WORD}(?: score)? (?:is|changes to) (\\d+)(?: while you wear\\b| unless your\\b|\\. The item has no effect)`, "i").exec(text);
  if (is) out.push({ target: "score", ability: ABILITY[is[1].toLowerCase()], value: Number(is[2]), op: "minimum" });
  const up = new RegExp(`\\bYour ${ABILITY_WORD}(?: score)? increases by (\\d+), to a maximum of (\\d+)`, "i").exec(text);
  if (up && !/\bstudying the book\b/i.test(text)) out.push({ target: "score", ability: ABILITY[up[1].toLowerCase()], value: Number(up[2]), max: Number(up[3]) });
  return out;
}

type Mod = Raw;
export const SPEED10: Mod = { target: "speed", value: 10 };
const monkSpeed = (min: number, max: number, v: number): Mod => ({ target: "speed", value: v, when: { armor: "none" }, minLevel: min, maxLevel: max, note: "Unarmored Movement" });

/** Per class: feature name -> modifiers. */
const CLASS_FEATURE_MODS: Record<string, Record<string, Mod[]>> = {
  barbarian: { "Fast Movement": [{ ...SPEED10, when: { armor: "not-heavy" }, note: "Fast Movement" }] },
  monk: {
    "Unarmored Movement": [monkSpeed(2, 5, 10), monkSpeed(6, 9, 15), monkSpeed(10, 13, 20), monkSpeed(14, 17, 25), monkSpeed(18, 20, 30)],
  },
  ranger: { Roving: [{ ...SPEED10, when: { armor: "not-heavy" }, note: "Roving" }] },
  paladin: { "Aura of Protection": [{ target: "save", value: { ability: "cha", min: 1 }, note: "Aura of Protection" }] },
};

/** Rage's damage bonus by level, on Strength attacks (only melee ones in 2014); on only while the player switches Rage on. */
const rageMods = (text: string): Mod[] => {
  const when = { ...(/\bmelee weapon attack using Strength\b/i.test(text) ? { attack: "melee" } : {}), ability: "str" };
  return [
    { target: "damage", value: 2, when, minLevel: 1, maxLevel: 8, note: "Rage" },
    { target: "damage", value: 3, when, minLevel: 9, maxLevel: 15, note: "Rage" },
    { target: "damage", value: 4, when, minLevel: 16, maxLevel: 20, note: "Rage" },
  ];
};

const byLevel = <T>(steps: [number, T][]): T[] => Array.from({ length: 20 }, (_, i) => steps.filter(([from]) => from <= i + 1).at(-1)![1]);

/** Martial Arts: the die, and which weapons are Monk weapons, by edition. */
const martialArts = (text: string) =>
  /\bshortswords and any simple melee weapons\b/i.test(text)
    ? {
        die: byLevel([
          [1, 4],
          [5, 6],
          [11, 8],
          [17, 10],
        ]),
        ability: "dex",
        unarmed: true,
        weapons: [
          { name: "Shortsword", with: [], without: [] },
          { category: "simple", kind: "melee", with: [], without: ["Two-Handed", "Heavy"] },
        ],
      }
    : {
        die: byLevel([
          [1, 6],
          [5, 8],
          [11, 10],
          [17, 12],
        ]),
        ability: "dex",
        unarmed: true,
        weapons: [
          { category: "simple", kind: "melee", with: [], without: [] },
          { category: "martial", kind: "melee", with: ["Light"], without: [] },
        ],
      };

/** Casts without a slot that a class's own granted spells come with, by class and feature. */
const FREE_CASTS: Record<string, Record<string, { spell: RegExp; max: number | number[] }>> = {
  ranger: {
    "Favored Enemy": {
      spell: /hunters-mark$/,
      max: byLevel([
        [1, 2],
        [5, 3],
        [9, 4],
        [13, 5],
        [17, 6],
      ]),
    },
  },
  paladin: { "Paladin's Smite": { spell: /divine-smite$/, max: 1 }, "Faithful Steed": { spell: /find-steed$/, max: 1 } },
};

export const has = (e: Raw, key: string) => Array.isArray(e[key]) && e[key].length > 0;

/** Adds these numbers to entries in place, where a pack doesn't say them itself. Safe to run twice. */
export function addRuleNumbers<T extends object>(entities: T[]): T[] {
  for (const e of entities as Raw[]) {
    if (e.kind === "class" || e.kind === "subclass") {
      const byFeature = e.kind === "class" ? CLASS_FEATURE_MODS[String(e.id).split(":").pop() as string] : undefined;
      for (const f of e.features ?? []) {
        const mods = byFeature?.[f.name];
        if (mods && (!has(f, "modifiers") || f.modifiers.every((m: Mod) => /\(not in heavy armor\)$/.test(m.note ?? "")))) f.modifiers = mods.map((m) => ({ ...m }));
        const words = f.description ?? "";
        if (!has(f, "modifiers")) {
          const read = featureModsFromText(words, f.level);
          if (read.length) f.modifiers = read;
        }
        const saves = f.proficiencies?.saves ? undefined : savesFromText(words);
        if (saves) f.proficiencies = { armor: [], weapons: [], tools: [], ...f.proficiencies, saves };
        const id = e.kind === "class" ? String(e.id).split(":").pop() : "";
        if (id === "barbarian" && f.name === "Rage") {
          f.toggle = true;
          // Packs made before attacks could say their ability had it on every melee attack.
          if (!has(f, "modifiers") || f.modifiers.every((m: Mod) => m.target === "damage" && !m.when?.ability)) f.modifiers = rageMods(words);
        }
        if (id === "monk" && f.name === "Martial Arts" && !f.weaponStyle) f.weaponStyle = martialArts(words);
        if (id === "rogue" && f.name === "Sneak Attack" && !f.dice) f.dice = Array.from({ length: 20 }, (_, i) => `${Math.ceil((i + 1) / 2)}d6`);
        // The 2014 words cover initiative, a check without proficiency; the 2024 ones speak of skills.
        if (f.name === "Jack of All Trades" && !f.halfProficiency) f.halfProficiency = { abilities: [], roundUp: false, initiative: !/\bskill proficiency you lack\b/i.test(words) };
        if (f.name === "Remarkable Athlete" && !f.halfProficiency && /\bhalf your proficiency bonus\b/i.test(words))
          f.halfProficiency = { abilities: ["str", "dex", "con"], roundUp: true, initiative: true };
        if (/\bcast your arcanum spell once without expending a spell slot\b/i.test(words))
          for (const ch of e.spellChoices ?? []) if (/^Mystic Arcanum\b/.test(ch.source)) ch.uses ??= { max: 1, recharge: "long" };
        const free = FREE_CASTS[id ?? ""]?.[f.name];
        for (const g of e.grantedSpells ?? []) if (free && !g.uses && g.spells.every((s: string) => free.spell.test(s))) g.uses = { max: free.max, recharge: "long" };
      }
    }
    if (e.kind === "species") {
      const traits: Raw[] = [...(e.traits ?? []), ...(e.variants ?? []).flatMap((v: Raw) => v.traits ?? [])];
      // "You can cast it once without a spell slot": innate spells come back on a long rest, unless a trait says more.
      const often = traits.find((t) => /\bwithout (?:expending )?a spell slot a number of times equal to your Proficiency Bonus\b/i.test(t.description ?? ""))?.description ?? "";
      for (const g of e.grantedSpells ?? []) {
        if (g.kind !== "innate" || g.uses) continue;
        const named = g.spells.every((s: string) => often.toLowerCase().includes(s.split(":").pop()!.replace(/-/g, " ")));
        g.uses = { max: often && named ? "proficiency" : 1, recharge: "long" };
      }
    }
    if (e.kind === "item" && e.itemType !== "potion" && !e.consumable) {
      const read = (e.modifiers ?? []).some((m: Mod) => m.target === "score") ? [] : itemScoresFromText(e.description ?? "");
      if (read.length) e.modifiers = [...(e.modifiers ?? []), ...read];
    }
  }
  return entities;
}
