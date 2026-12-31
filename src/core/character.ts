/**
 * Character model + pure rules helpers. No I/O here, so it is easy to test
 * and can be reused by the assistant tools.
 */
import { PollReply } from "./schedule";
import { z } from "zod";
import { isSafeImageUrl } from "./packSecurity";
import { Ability, Modifier, Ref, Resource, Ruleset } from "./schema";
import { ActivityEvent } from "./activity";
import { CharacterBattle } from "./battleRecords";
import { Band, weave } from "./tapestry";
import { defineFormat, NEWER, upgrade } from "./versions";
import { DEFAULT_RULESET } from "./rulesets";
import type { ContentRegistry } from "./registry";
import { ABILITY_NAMES, AbilityGen, DEFAULT_GEN, finalScores, fixedSpeciesBonus, scoresWithFeats } from "./abilities";
import { list, t } from "../i18n";
import { txName } from "../i18n/content";

export const ClassLevel = z.object({
  classRef: Ref,
  level: z.number().int().min(1).max(20),
  subclassRef: Ref.optional(),
});

/** One thing the character carries: an item from a pack (`ref`) or a fully custom one (`name` only). */
export const InventoryEntry = z.object({
  id: z.string().min(1),
  ref: Ref.optional(),
  /** Display name; for pack items it overrides the item's name when set (e.g. "Grandpa's Longsword"). */
  name: z.string().max(200).default(""),
  quantity: z.number().int().min(0).max(100_000).default(1),
  equipped: z.boolean().default(false),
  attuned: z.boolean().default(false),
  /** Written by the player in a starting-equipment choice instead of picking a listed item. In a campaign the GM approves or declines it. */
  homebrew: z.boolean().optional(),
  notes: z.string().max(5_000).default(""),
  /** Where it's carried when not on the character: another entry's id (a backpack) or a companion's id (a mount). */
  inside: z.string().max(100).optional(),
  /** Charges the player gives this item (one the pack doesn't count, or a different number); back on a Long Rest. */
  charges: z.number().int().min(1).max(100).optional(),
  /** Extra modifiers on this entry, e.g. +1 attack/damage for a "+1 Longsword". */
  modifiers: z.array(Modifier).default([]),
});
export type InventoryEntry = z.infer<typeof InventoryEntry>;

/** A custom attack the player defines (homebrew weapons, unusual attacks). */
/** How later levels add hit points: the die's average, a roll, or the full die (a house rule). */
export const HpMethod = z.enum(["average", "rolled", "max"]);
export type HpMethod = z.infer<typeof HpMethod>;

export const CustomAttack = z.object({
  name: z.string().min(1).max(200),
  attackBonus: z.number().int().min(-30).max(30).default(0),
  damage: z.string().max(100).default(""),
  notes: z.string().max(500).default(""),
});

/** A goal of a game system (SystemGoal in schema.ts): its kind, how hard it is (1 for the first rank), how far along. */
export const CharacterGoal = z.object({
  id: z.string().max(100),
  kind: z.string().max(40),
  name: z.string().max(200),
  rank: z.number().int().min(1).max(10).default(1),
  ticks: z.number().int().min(0).max(1000).default(0),
  /** The kind's `flag`: who has the upper hand. */
  flag: z.boolean().default(false),
  note: z.string().max(2000).default(""),
  /** How it ended ("Kept"). Unset while it goes on. */
  ended: z.string().max(40).optional(),
});
export type CharacterGoal = z.infer<typeof CharacterGoal>;

// biome-ignore lint/suspicious/noExplicitAny: older saved shapes, read field by field
type Old = Record<string, any>;

/**
 * The character's saved format (core/versions.ts). Steps 2 and 3 predate format numbers, so they check what
 * they change: an unnumbered record may already be in a later shape.
 */
export const CHARACTER_RECORD = defineFormat({
  kind: "character",
  field: "v",
  oldest: "readableFrom",
  current: 17,
  steps: [
    {
      to: 2,
      what: "Worn armor and shield (equipment.armorRef/shieldRef) became equipped inventory entries",
      up: (c: Old) => {
        const eq = c.equipment;
        if (!eq || !(eq.armorRef || eq.shieldRef)) return c;
        const inv = [...(c.inventory ?? [])];
        for (const [key, ref] of [
          ["armor", eq.armorRef],
          ["shield", eq.shieldRef],
        ] as const) {
          if (ref && !inv.some((e: { ref?: string }) => e.ref === ref)) inv.push({ id: `migrated-${key}`, ref, equipped: true });
        }
        return { ...c, inventory: inv, equipment: { ...(eq.acFormula ? { acFormula: eq.acFormula } : {}) } };
      },
    },
    {
      to: 3,
      what: "Custom bonuses (custom.bonuses: ac, initiative, speed, saves) became custom modifiers",
      up: (c: Old) => {
        const b = c.custom?.bonuses;
        if (!b) return c;
        const mods = [...(c.custom.modifiers ?? [])];
        for (const [k, target] of [
          ["ac", "ac"],
          ["initiative", "initiative"],
          ["speed", "speed"],
          ["saves", "save"],
        ] as const) {
          if (b[k]) mods.push({ target, value: b[k], note: "Custom bonus" });
        }
        const { bonuses: _b, ...rest } = c.custom;
        void _b;
        return { ...c, custom: { ...rest, modifiers: mods } };
      },
    },
    {
      to: 4,
      what: "Notebook pages can be the Story page, a campaign's pages (campaignId) or the Previous campaigns section (holds); the story can have sections of the player's own (story.sections)",
      // Nothing to change in older records: the Story page is added when the notebook is next opened.
      up: (c: Old) => c,
    },
    {
      to: 5,
      what: "A nickname, and what the character keeps about its party (party: nicknames, relationships, offers sent, offers answered); notebook pages can be a Party page",
      // Nothing to change: the new fields start empty.
      up: (c: Old) => c,
    },
    {
      to: 6,
      what: "The player's answers to the GM's polls on when to play (replies)",
      // Nothing to change: none yet.
      up: (c: Old) => c,
    },
    {
      to: 7,
      what: "Languages chosen from the packs (languages)",
      // A character already in play isn't sent back to building: its choices wait, unasked, until it next levels up.
      up: (c: Old) => (c.languages ? c : { ...c, languages: { picks: [], optional: (c.classes ?? []).length > 0 } }),
    },
    {
      to: 8,
      what: "What it bought in the campaign's shops (purchases), and the limits its player told the GM (limits)",
      // Nothing to change: none yet.
      up: (c: Old) => c,
    },
    {
      to: 9,
      what: "What it does in the free days the GM gives (downtime)",
      // Nothing to change: none yet.
      up: (c: Old) => c,
    },
    {
      to: 10,
      what: "The language of the place where it spent its background (story.backgroundPlace.language)",
      // Nothing to change: it's filled in from the campaign's world.
      up: (c: Old) => c,
    },
    {
      to: 11,
      what: "Its player's answers to what the GM asked (asked)",
      // Nothing to change: none yet.
      up: (c: Old) => c,
    },
    {
      to: 12,
      what: "Weapons chosen for weapon mastery (masteries)",
      // As with languages: a character already in play isn't sent back to building until it next levels up.
      up: (c: Old) => (c.masteries ? c : { ...c, masteries: { picks: [], optional: (c.classes ?? []).length > 0 } }),
    },
    // Nothing to change: what's saved means the same.
    { to: 13, what: "Effects on ability scores and critical hits, worth a level or an ability's modifier", up: (c: Old) => c },
    // Nothing to change: none noted yet.
    { to: 14, what: "What it sold, and for how much (sales)", up: (c: Old) => c, older: true },
    // Nothing to change: no step is being worked on.
    { to: 15, what: "Steps a locked character is still working on (unfinished)", up: (c: Old) => c, older: true },
    // The sessions still in its log are sewn already.
    { to: 16, what: "Its tapestry: what each session left on it (tapestry)", up: (c: Old) => (c.tapestry || !Array.isArray(c.log) ? c : { ...c, tapestry: weave([], c.log, 0) }), older: true },
    // Nothing to change: nothing done on a battle map yet.
    {
      to: 17,
      what: "What its player does on the battle map: a move, a spell's area, damage sent to the GM (battle). What it works towards in a game system (sys.goals). Whether it may be shared with the campaign (lent)",
      up: (c: Old) => c,
      older: true,
    },
  ],
});

/**
 * Who sees something a character keeps about a party member: only its player and the GM (never leaves the
 * GM's device), the party member too, or the whole party.
 */
export const PartyShare = z.enum(["gm", "them", "party"]);
export type PartyShare = z.infer<typeof PartyShare>;

/** What a character calls a party member, and how it feels about them, each shared as its player chooses. */
export const Bond = z.object({
  characterId: z.string().max(100),
  nickname: z.string().max(80).default(""),
  nicknameShare: PartyShare.default("gm"),
  /** The player's own words: "trusts", "owes me 20 gp", "rival". */
  label: z.string().max(80).default(""),
  note: z.string().max(2000).default(""),
  share: PartyShare.default("gm"),
});
export type Bond = z.infer<typeof Bond>;

/**
 * Something a character sends a party member: a note, an item or gold (held here, out of the inventory, until
 * it's answered), healing, Heroic Inspiration, or the Help action. It reaches them through the GM's device.
 */
export const Offer = z.object({
  id: z.string().max(100),
  to: z.string().max(100),
  at: z.string().max(40),
  kind: z.enum(["note", "item", "gold", "heal", "inspiration", "help"]),
  text: z.string().max(5000).default(""),
  item: InventoryEntry.optional(),
  gp: z.number().int().min(0).max(10_000_000).optional(),
  amount: z.number().int().min(0).max(10_000).optional(),
});
export type Offer = z.infer<typeof Offer>;

/** Something a player doesn't want in the game at all (a line), or only off screen (a veil). */
export const Limit = z.object({ id: z.string().max(100), text: z.string().min(1).max(500), kind: z.enum(["line", "veil"]).default("line") });
export type Limit = z.infer<typeof Limit>;

/** Something bought in one of the campaign's shops (Campaign.shops). */
export const Purchase = z.object({
  id: z.string().max(100),
  shopId: z.string().max(100),
  /** The shelf's item id. */
  item: z.string().max(100),
  name: z.string().max(200),
  quantity: z.number().int().min(1).max(1_000_000),
  paidCp: z.number().int().min(0),
  at: z.string().max(40),
});
export type Purchase = z.infer<typeof Purchase>;

/** Something sold, to one of the campaign's shops or to anyone else. */
export const Sale = z.object({
  id: z.string().max(100),
  /** Unset: not to a shop. */
  shopId: z.string().max(100).optional(),
  ref: z.string().max(300).optional(),
  name: z.string().max(200).default(""),
  quantity: z.number().int().min(1).max(1_000_000),
  gotCp: z.number().int().min(0),
  at: z.string().max(40),
});
export type Sale = z.infer<typeof Sale>;

/** A familiar, mount, summon or wild-shape form the character brings along. */
export const Companion = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  /** The stat block it came from, when picked from a pack. */
  creatureRef: Ref.optional(),
  hpMax: z.number().int().min(0).max(10_000).default(1),
  hpCurrent: z.number().int().min(0).max(10_000).default(1),
  ac: z.number().int().min(0).max(40).optional(),
  speed: z.string().max(100).optional(),
  notes: z.string().max(5_000).default(""),
});
export type Companion = z.infer<typeof Companion>;

/** A temporary effect the player added in Play (Haste, Bless, a potion): its modifiers apply until it's removed. */
export const PlayEffect = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  /** What it does, in the player's words (shown on the Active tab). */
  description: z.string().max(2_000).default(""),
  modifiers: z.array(Modifier).default([]),
  /** Rounds left (a round is 6 seconds); it ends by itself when they run out. Unset = until the player ends it. */
  rounds: z.number().int().min(0).max(100_000).optional(),
  /** The spell that made it, when it came from casting. */
  spell: Ref.optional(),
});
export type PlayEffect = z.infer<typeof PlayEffect>;

/**
 * A notebook page. "now" holds where the character is and what they're doing (from Story's `now`) above its
 * text; "log" is dated entries, newest first; "text" is free text (headings, "- [ ]" checklists, references);
 * "section" holds other pages and sections; "story" shows the character's story (backstory, personality,
 * goals), and can't be removed.
 */
export const NotePage = z.object({
  id: z.string().max(100),
  title: z.string().max(120),
  kind: z.enum(["now", "text", "log", "section", "story", "party"]).default("text"),
  /**
   * The campaign this page belongs to: its section and the pages made with it (quests, people, places,
   * session log, notes). They can't be removed while the character is in that campaign; when it leaves,
   * they move to Previous campaigns.
   */
  campaignId: z.string().max(100).optional(),
  /** The Previous campaigns section, where pages of campaigns the character left are kept. */
  holds: z.enum(["previous"]).optional(),
  /** The section it sits in (sections hold pages and other sections). */
  parentId: z.string().max(100).optional(),
  /** Filled in from the campaign above the player's own text: its quests, the people or the places met. */
  auto: z.enum(["quests", "people", "places"]).optional(),
  text: z.string().max(50_000).default(""),
  entries: z
    .array(z.object({ id: z.string().max(100), date: z.string().max(40), text: z.string().max(20_000) }))
    .max(2000)
    .default([]),
});
export type NotePage = z.infer<typeof NotePage>;

export const Character = z.preprocess(
  (raw) => upgrade(CHARACTER_RECORD, raw),
  z.object({
    /** The saved format (CHARACTER_RECORD); a newer one is refused, so it's never read as if it were current. */
    v: z.number().int().max(CHARACTER_RECORD.current, NEWER).default(CHARACTER_RECORD.current),
    /** The oldest format that can read it (core/versions.ts). */
    readableFrom: z.number().int().optional(),
    id: z.string().min(1),
    name: z.string().min(1).max(200),
    ruleset: Ruleset,
    /** The campaign this character plays in: its rules limit the packs and choices while building. */
    campaignId: z.string().optional(),
    /** This character's values for the campaign's player-set roles (hometown, faction…), by role id. */
    campaignRoles: z.record(z.string(), z.string().max(200)).default({}),
    speciesRef: Ref.optional(),
    /** Chosen lineage/ancestry id from the species' `variants`. */
    speciesVariantId: z.string().optional(),
    backgroundRef: Ref.optional(),
    /** Final scores (base + bonuses). Kept in sync with `abilityGen` by setAbilityGen(). */
    abilityScores: z.record(Ability, z.number().int().min(1).max(30)),
    abilityGen: AbilityGen.optional(),
    /** Optional carrying rules: off, standard (just the limit) or variant (encumbered and heavily encumbered slow you down). */
    encumbrance: z.enum(["off", "standard", "variant"]).default("off"),
    /** Active, retired from play, or dead. Retired and dead characters are kept but frozen. */
    status: z.enum(["active", "retired", "dead"]).default("active"),
    /** Experience points, for tables that level by XP. */
    xp: z.number().int().min(0).max(10_000_000).default(0),
    /** Level the player asked their GM to approve (campaigns that approve level-ups). */
    levelRequest: z.number().int().min(2).max(20).optional(),
    /** Ids of gifts from the GM already taken into the inventory (Campaign.gifts). */
    claimedGifts: z.array(z.string()).default([]),
    /** What the party calls this character, shown beside the name. */
    nickname: z.string().max(80).default(""),
    /** What this character keeps about its party (core/party.ts). */
    party: z
      .object({
        bonds: z.array(Bond).max(50).default([]),
        outbox: z.array(Offer).max(200).default([]),
        /** Offers from party members this character took or turned down, by id (newest last). */
        answered: z
          .array(z.object({ id: z.string().max(100), accepted: z.boolean() }))
          .max(1000)
          .default([]),
      })
      .default({ bonds: [], outbox: [], answered: [] }),
    /** The player's answers when the GM asks when everyone can play (core/schedule.ts). */
    replies: z.array(PollReply).max(50).default([]),
    /** Its player's answer when the GM asked to share it along with the campaign (core/lending.ts): to what, and under which terms. */
    lent: z
      .object({
        campaignId: z.string().max(100),
        ask: z.string().max(100),
        yes: z.boolean(),
        of: z.string().max(40),
        license: z.string().max(200),
        at: z.string().max(40),
      })
      .optional(),
    /** What its player answered to the GM's asks (Campaign.asks), newest last: the roll's total, or 1 taken / 0 turned down. */
    asked: z
      .array(z.object({ id: z.string().max(100), result: z.number().int() }))
      .max(200)
      .default([]),
    /** What its player does on the battle map (core/battle.ts). */
    battle: CharacterBattle.default({ hits: [] }),
    /** Bought in the campaign's shops, so their shelves empty for everyone. */
    purchases: z.array(Purchase).max(2_000).default([]),
    /** What it sold, newest last, for the GM's ledger (core/ledger.ts). */
    sales: z.array(Sale).max(500).default([]),
    /** In a campaign that locks characters: steps with every choice made that the player hasn't said they're done with (Next). They stay open until then. */
    unfinished: z.array(z.string().max(40)).max(20).default([]),
    /** Session zero: limits its player told the GM about in private. Only the GM's device gets them. */
    limits: z.array(Limit).max(50).default([]),
    /** What it does in the campaign's free days, by downtime id (core/downtime.ts), newest last. */
    downtime: z
      .array(z.object({ id: z.string().max(100), activity: z.string().max(100), note: z.string().max(500).default("") }))
      .max(20)
      .default([]),
    /** Data for characters of a homebrew game system (core/system.ts); unused by 5e rulesets. */
    sys: z
      .object({
        /** Stat values by stat id. Unset stats sit at their default. */
        stats: z.record(z.string(), z.number().int().min(-500).max(1000)).default({}),
        /** The player's answers to the system's own fields (text, choices, ticks, numbers), by field id. */
        values: z.record(z.string(), z.union([z.string().max(20_000), z.number(), z.boolean()])).default({}),
        /** Skill ranks by skill id. */
        ranks: z.record(z.string(), z.number().int().min(0).max(500)).default({}),
        /** Features taken from the system's groups. */
        picks: z.array(z.object({ group: z.string(), ref: Ref })).default([]),
        /** Current value of each track by id. Unset = at its start. */
        tracks: z.record(z.string(), z.number().int().min(-100_000).max(100_000)).default({}),
        level: z.number().int().min(1).max(100).default(1),
        /** What it works towards: vows, journeys, fights (the system's `goals`), newest last. */
        goals: z.array(CharacterGoal).max(500).default([]),
      })
      .default({ stats: {}, values: {}, ranks: {}, picks: [], tracks: {}, level: 1, goals: [] }),
    /** Familiars, mounts, summons and wild-shape forms. */
    companions: z.array(Companion).default([]),
    /** Class taken at each level, in order (for comparing earlier levels). Older characters fall back to class order. */
    levelLog: z.array(Ref).default([]),
    classes: z.array(ClassLevel).default([]),
    hp: z
      .object({
        /** "max": every level adds the full hit die (a common house rule). */
        method: HpMethod.default("average"),
        /** Rolled hit die results per class, in the order levels were gained (level-1 max HP not included). */
        rolls: z.record(z.string(), z.array(z.number().int().min(1).max(12))).default({}),
        /** Manual adjustment for anything Weaver doesn't track (magic items, GM rulings). */
        adjust: z.number().int().min(-500).max(500).default(0),
      })
      .default({ method: "average", rolls: {}, adjust: 0 }),
    skills: z
      .object({
        /** Picked skills and which choice they fill. Background/species fixed skills aren't stored. */
        /** `source`: "class", "species", "other", or "grant:<slot id>" for picks a feature/feat grants. */
        picks: z.array(z.object({ skill: z.string(), source: z.string() })).default([]),
        expertise: z.array(z.string()).default([]),
      })
      .default({ picks: [], expertise: [] }),
    languages: z
      .object({
        /** Languages chosen, by name, and which choice each fills (core/languages.ts). Given ones aren't stored. */
        picks: z
          .array(z.object({ language: z.string().min(1).max(100), source: z.string().max(400) }))
          .max(200)
          .default([]),
        /** Made before Weaver asked for languages: open choices don't hold it back until its next level. */
        optional: z.boolean().default(false),
      })
      .default({ picks: [], optional: false }),
    masteries: z
      .object({
        /** Weapons chosen, by name, and which choice each fills (core/masteries.ts). */
        picks: z
          .array(z.object({ weapon: z.string().min(1).max(300), source: z.string().max(400) }))
          .max(200)
          .default([]),
        /** Made before Weaver asked for them: open choices don't hold it back until its next level. */
        optional: z.boolean().default(false),
      })
      .default({ picks: [], optional: false }),
    /** Feats taken at Ability Score Improvement / Epic Boon levels (`slot` = "classRef@level"). */
    feats: z.array(z.object({ ref: Ref, slot: z.string(), increases: z.partialRecord(Ability, z.number().int().min(1).max(4)).default({}) })).default([]),
    /** Known cantrips and prepared spells, per casting source (class or subclass ref). */
    spells: z
      .array(
        z.object({
          ref: Ref,
          source: z.string(),
          kind: z.enum(["cantrip", "prepared", "choice"]),
          /** For "choice": which spell choice slot ("<sourceRef>@<level>"). */
          choiceId: z.string().optional(),
        }),
      )
      .default([]),
    /** Chosen options (invocations, metamagic, maneuvers...). */
    optionalFeatures: z.array(z.object({ ref: Ref, grantedBy: Ref, group: z.string() })).default([]),
    /** What the character wears; AC is derived from it (or from an unarmored formula). */
    equipment: z
      .object({
        /** Chosen unarmored AC formula: "<sourceRef>#<feature name>"; empty = best available. */
        acFormula: z.string().optional(),
      })
      .default({}),
    /** Everything carried. Equipped armor/shields set AC; equipped weapons become attacks. */
    inventory: z.array(InventoryEntry).default([]),
    /**
     * The player's own additions, for anything no pack covers: homebrew traits, GM grants,
     * magic item bonuses. Everything here flows into the derived sheet.
     */
    custom: z
      .object({
        features: z.array(z.object({ name: z.string().min(1).max(200), description: z.string().max(20_000).default(""), source: z.string().max(100).default("Custom") })).default([]),
        proficiencies: z
          .object({
            armor: z.array(z.string().max(100)).default([]),
            weapons: z.array(z.string().max(100)).default([]),
            tools: z.array(z.string().max(100)).default([]),
            languages: z.array(z.string().max(100)).default([]),
            saves: z.array(Ability).default([]),
          })
          .default({ armor: [], weapons: [], tools: [], languages: [], saves: [] }),
        /** The player's own modifiers (GM blessings, homebrew), same format packs use. */
        modifiers: z.array(Modifier).default([]),
        attacks: z.array(CustomAttack).default([]),
        /** The player's own limited uses (a homebrew feature's charges, a GM boon usable once per day). Same format packs use. */
        resources: z.array(Resource).max(50).default([]),
        notes: z.string().max(50_000).default(""),
      })
      .default({
        features: [],
        proficiencies: { armor: [], weapons: [], tools: [], languages: [], saves: [] },
        modifiers: [],
        attacks: [],
        resources: [],
        notes: "",
      }),
    /** At-the-table state: what's used up right now. Rests restore it. */
    /** Coins carried, by denomination. */
    coins: z
      .object({
        pp: z.number().int().min(0).max(10_000_000).default(0),
        gp: z.number().int().min(0).max(10_000_000).default(0),
        ep: z.number().int().min(0).max(10_000_000).default(0),
        sp: z.number().int().min(0).max(10_000_000).default(0),
        cp: z.number().int().min(0).max(10_000_000).default(0),
      })
      .default({ pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 }),
    /** Starting equipment already taken, by class or background ref: the options picked and what was added (for undo). */
    startingEquipment: z.record(z.string(), z.object({ picks: z.array(z.string()), itemIds: z.array(z.string()), coins: z.number().int().min(0) })).default({}),
    play: z
      .object({
        /** Unset = at max HP. */
        hpCurrent: z.number().int().min(0).max(10_000).optional(),
        hpTemp: z.number().int().min(0).max(10_000).default(0),
        deathSaves: z.object({ success: z.number().int().min(0).max(3).default(0), fail: z.number().int().min(0).max(3).default(0) }).default({ success: 0, fail: 0 }),
        /** Spell slots used, by spell level 1-9 (index 0 = level 1). */
        // A gap (a higher slot spent before any lower one, in older versions) reads as none used.
        slotsUsed: z.array(z.number().int().min(0).max(20).catch(0)).default([]),
        pactSlotsUsed: z.number().int().min(0).max(10).default(0),
        /** Uses spent per resource id ("<source ref>#<name>"). */
        resourcesUsed: z.record(z.string(), z.number().int().min(0).max(100)).default({}),
        /** Hit dice spent per class ref. */
        hitDiceUsed: z.record(z.string(), z.number().int().min(0).max(20)).default({}),
        /** Condition refs (from packs) currently affecting the character. */
        conditions: z.array(z.string()).default([]),
        exhaustion: z.number().int().min(0).max(6).default(0),
        heroicInspiration: z.boolean().default(false),
        /** Features switched on right now (Rage...), by "<source ref>#<feature name>". */
        toggles: z.record(z.string(), z.boolean()).default({}),
        /** Temporary effects the player added. */
        effects: z.array(PlayEffect).default([]),
        /** At 0 HP with three death save successes: stable, unconscious, no more saves. */
        stable: z.boolean().default(false),
        /** DC of the Constitution save waiting after damage while concentrating. */
        concentrationCheck: z.number().int().min(10).max(1000).optional(),
        /** Table round the character is in (0 = not counting). */
        round: z.number().int().min(0).max(10_000).default(0),
        /** Track the duration of spells that last a while: casting adds a timed effect. */
        trackDurations: z.boolean().default(false),
        /** Ref of the spell the character is concentrating on, if any. */
        concentration: z.string().max(300).optional(),
      })
      .default({
        hpTemp: 0,
        deathSaves: { success: 0, fail: 0 },
        slotsUsed: [],
        pactSlotsUsed: 0,
        resourcesUsed: {},
        hitDiceUsed: {},
        conditions: [],
        exhaustion: 0,
        heroicInspiration: false,
        toggles: {},
        effects: [],
        stable: false,
        round: 0,
        trackDurations: false,
      }),
    /** How the character looks: a portrait and the player's own fields (age, eyes, scars…). Shown to the GM too. */
    appearance: z
      .object({
        portrait: z.string().max(1_500_000).refine(isSafeImageUrl, "must be a picture (PNG, JPEG, WebP or GIF) embedded as a data URL").optional(),
        /**
         * The portrait's cut for round tokens and frames: the point kept in view (0–100 % of the picture
         * from the left / top) and how far it's zoomed in. Missing = the middle, not zoomed.
         */
        crop: z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100), zoom: z.number().min(1).max(4) }).optional(),
        /** The frame around the portrait (ui/Portrait.tsx FRAMES); "" = the plain one. */
        frame: z.string().max(40).default(""),
        /** The frame's colour: "#rrggbb", or "" for the frame's own colours. */
        frameColor: z.union([z.literal(""), z.string().regex(/^#[0-9a-f]{6}$/i)]).default(""),
        fields: z.array(z.object({ id: z.string(), label: z.string().max(80), value: z.string().max(500) })).default([]),
        description: z.string().max(20000).default(""),
      })
      .default({ fields: [], description: "", frame: "", frameColor: "" }),
    /** What happened in Play, newest last (core/activity.ts). Travels with the character to a connected GM. */
    log: z.array(ActivityEvent).max(500).default([]),
    /** What each session left on its tapestry, oldest first (core/tapestry.ts). */
    tapestry: z.array(Band).max(2_000).default([]),
    /** Accent colour for this character's screens: an ACCENTS id, a "#rrggbb" colour, or "" for the look's own. */
    accent: z.string().max(20).default(""),
    /** Things pinned to the top of Play: keys of actions, spells and features (see core/turn.ts). */
    pins: z.array(z.string().max(300)).max(40).default([]),
    /** How the player arranged each screen: order, what's hidden, what's compact. Applies whatever pack or system the character uses. */
    layout: z
      .record(
        z.string(),
        z.object({
          order: z.array(z.string()).default([]),
          hidden: z.array(z.string()).default([]),
          compact: z.array(z.string()).default([]),
          /** The player's own names for parts, by part id. */
          labels: z.record(z.string(), z.string().max(60)).default({}),
        }),
      )
      .default({}),
    /** How this character's sheet is laid out (section ids in order; hidden ones listed separately). */
    sheet: z
      .object({
        order: z.array(z.string()).default([]),
        hidden: z.array(z.string()).default([]),
        /** What printing shows of each feature: its full text, or only its name (a shorter sheet). */
        featureText: z.enum(["full", "names"]).default("full"),
      })
      .default({ order: [], hidden: [], featureText: "full" }),
    /** Free text the assistant uses for story-aware recommendations. */
    story: z
      .object({
        backstory: z.string().default(""),
        personality: z.string().default(""),
        goals: z.string().default(""),
        /** Sections the player adds to the Story page, after backstory, personality and goals. */
        sections: z
          .array(z.object({ id: z.string().max(100), title: z.string().max(120), text: z.string().max(20_000).default("") }))
          .max(50)
          .default([]),
        campaignNotes: z.string().default(""),
        /** One of ALIGNMENTS, or empty when not chosen. */
        alignment: z.string().max(40).default(""),
        /**
         * In a campaign: where they spent their background, a place of the campaign's world (its entry, and
         * its name and language, so the sheet can say them without the world at hand). The character speaks
         * the place's language (core/languages.ts).
         */
        backgroundPlace: z.object({ entryId: z.string().max(100).optional(), name: z.string().max(200), language: z.string().min(1).max(100).optional() }).optional(),
        /** In a campaign: where they are now, what they're doing, and a short note. */
        now: z
          .object({
            entryId: z.string().max(100).optional(),
            place: z.string().max(200).default(""),
            doing: z.string().max(500).default(""),
            note: z.string().max(2000).default(""),
          })
          .optional(),
      })
      .default({ backstory: "", personality: "", goals: "", sections: [], campaignNotes: "", alignment: "" }),
    /** The player's notebook: pages they shape themselves (core/notebook.ts). Absent until first opened. */
    notebook: z.object({ pages: z.array(NotePage).max(200) }).optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
  }),
);
export type Character = z.infer<typeof Character>;
export type ClassLevel = z.infer<typeof ClassLevel>;

/** A blank character. Every other field comes from the schema defaults, so new fields never need edits here. */
export function newCharacter(name: string, ruleset: Character["ruleset"] = DEFAULT_RULESET): Character {
  const now = new Date().toISOString();
  return Character.parse({
    id: crypto.randomUUID(),
    name,
    ruleset,
    abilityGen: structuredClone(DEFAULT_GEN),
    abilityScores: finalScores(DEFAULT_GEN),
    createdAt: now,
    updatedAt: now,
  });
}

/** The nine alignments and "Unaligned", in the order they're usually listed. */
export const ALIGNMENTS = ["Lawful Good", "Neutral Good", "Chaotic Good", "Lawful Neutral", "True Neutral", "Chaotic Neutral", "Lawful Evil", "Neutral Evil", "Chaotic Evil", "Unaligned"] as const;

export const abilityModifier = (score: number) => Math.floor((score - 10) / 2);

export const totalLevel = (c: Character) => c.classes.reduce((n, cl) => n + cl.level, 0);

export const proficiencyBonus = (level: number) => 2 + Math.floor((Math.max(level, 1) - 1) / 4);

export interface OptionalFeatureSlot {
  /** Class or subclass ref that grants the options. */
  grantedBy: string;
  grantedByName: string;
  /** Progression name, e.g. "Eldritch Invocations". */
  group: string;
  featureTypes: string[];
  allowed: number;
  chosen: string[];
  /** Refs the character can pick now (meets level prerequisites, not already chosen unless repeatable). */
  options: string[];
}

const isFightingStyleType = (t: string) => t === "FS" || t.startsWith("FS:");

/** Every option slot from the character's classes and subclasses, filled or not. */
export function optionalFeatureSlots(c: Character, reg: ContentRegistry): OptionalFeatureSlot[] {
  const slots: OptionalFeatureSlot[] = [];
  const classLevelByName = new Map<string, number>();
  for (const cl of c.classes) {
    const def = reg.getKind(cl.classRef, "class");
    if (def) classLevelByName.set(def.name.toLowerCase(), cl.level);
  }
  const all = reg.all("optional-feature");
  const styleFeats = reg.all("feat").filter((f) => f.category?.startsWith("fighting-style"));
  const taken = new Set(c.optionalFeatures.map((o) => o.ref));
  for (const cl of c.classes) {
    const classDef = reg.getKind(cl.classRef, "class");
    const className = classDef?.name.toLowerCase() ?? "";
    const sources = [classDef, cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined];
    for (const src of sources) {
      if (!src) continue;
      for (const prog of src.optionalFeatureProgression) {
        const allowed = prog.known[cl.level - 1] ?? 0;
        if (allowed === 0) continue;
        const chosen = c.optionalFeatures.filter((o) => o.grantedBy === src.ref && o.group === prog.name).map((o) => o.ref);
        const optionRefs = all
          .filter((o) => o.featureTypes.some((t) => prog.featureTypes.includes(t)))
          .filter((o) => !o.minLevel || (o.minLevelClass ? (classLevelByName.get(o.minLevelClass) ?? 0) : cl.level) >= o.minLevel)
          .filter((o) => o.repeatable || !taken.has(o.ref))
          .map((o) => o.ref);
        // 2024: Fighting Styles are feats. "fighting-style:paladin" style feats only for that class.
        if (prog.featureTypes.some(isFightingStyleType)) {
          for (const f of styleFeats) {
            const restricted = f.category!.split(":")[1];
            if ((!restricted || restricted === className) && !taken.has(f.ref)) optionRefs.push(f.ref);
          }
        }
        const options = [...new Set(optionRefs)];
        slots.push({ grantedBy: src.ref, grantedByName: src.name, group: prog.name, featureTypes: prog.featureTypes, allowed, chosen, options });
      }
    }
  }
  return slots;
}

export function chooseOptionalFeature(c: Character, slot: OptionalFeatureSlot, ref: string): Character {
  if (slot.chosen.length >= slot.allowed) throw new Error(`No ${slot.group} left to choose at this level.`);
  if (!slot.options.includes(ref)) throw new Error("That option isn't available to this character.");
  return {
    ...c,
    optionalFeatures: [...c.optionalFeatures, { ref, grantedBy: slot.grantedBy, group: slot.group }],
    updatedAt: new Date().toISOString(),
  };
}

export function removeOptionalFeature(c: Character, slot: OptionalFeatureSlot, ref: string): Character {
  const i = c.optionalFeatures.findIndex((o) => o.ref === ref && o.grantedBy === slot.grantedBy && o.group === slot.group);
  if (i < 0) return c;
  return { ...c, optionalFeatures: c.optionalFeatures.filter((_, j) => j !== i), updatedAt: new Date().toISOString() };
}

export type PendingChoice =
  | { type: "subclass"; classRef: string; className: string; options: string[] }
  | { type: "optional-feature"; grantedBy: string; grantedByName: string; group: string; remaining: number; options: string[] }
  | { type: "species" }
  | { type: "background" }
  | { type: "class" };

/** What the player still has to decide. Drives the UI and the assistant. */
export function pendingChoices(c: Character, reg: ContentRegistry): PendingChoice[] {
  const out: PendingChoice[] = [];
  if (!c.speciesRef) out.push({ type: "species" });
  if (!c.backgroundRef) out.push({ type: "background" });
  if (c.classes.length === 0) out.push({ type: "class" });
  for (const cl of c.classes) {
    const def = reg.getKind(cl.classRef, "class");
    if (def && !cl.subclassRef && cl.level >= def.subclassLevel) {
      out.push({
        type: "subclass",
        classRef: cl.classRef,
        className: def.name,
        options: reg.subclassesOf(cl.classRef).map((s) => s.ref),
      });
    }
  }
  for (const slot of optionalFeatureSlots(c, reg)) {
    if (slot.chosen.length < slot.allowed) {
      const { grantedBy, grantedByName, group, options } = slot;
      out.push({ type: "optional-feature", grantedBy, grantedByName, group, remaining: slot.allowed - slot.chosen.length, options });
    }
  }
  return out;
}

/** Ability generation state; characters saved before it existed become "manual". */
export function abilityGenOf(c: Character): AbilityGen {
  return c.abilityGen ?? { method: "manual", base: { ...c.abilityScores }, backgroundBonus: {}, speciesBonus: {} };
}

/** Species + lineage increases data (2014 rules; empty for 2024 species). */
export function speciesBonusSources(c: Pick<Character, "speciesRef" | "speciesVariantId">, reg: ContentRegistry) {
  const species = c.speciesRef ? reg.getKind(c.speciesRef, "species") : undefined;
  const variant = species?.variants.find((v) => v.id === c.speciesVariantId);
  return [species?.abilityBonuses, variant?.abilityBonuses];
}

/** Changes species/lineage and re-applies their fixed ability increases (chosen ones reset). */
export function setSpecies(c: Character, speciesRef: string | undefined, variantId: string | undefined, reg: ContentRegistry): Character {
  const next = { ...c, speciesRef, speciesVariantId: variantId };
  const gen = { ...abilityGenOf(c), speciesBonus: fixedSpeciesBonus(speciesBonusSources(next, reg)) };
  return setAbilityGen(next, gen);
}

export function setAbilityGen(c: Character, gen: AbilityGen): Character {
  return { ...c, abilityGen: gen, abilityScores: scoresWithFeats(gen, c.feats), updatedAt: new Date().toISOString() };
}

/** Recomputes final scores after feats change. */
export function withFeats(c: Character, feats: Character["feats"]): Character {
  return { ...c, feats, abilityScores: scoresWithFeats(abilityGenOf(c), feats), updatedAt: new Date().toISOString() };
}

/**
 * A background that gives nothing to play with: no feature, skill, tool, ability increase or feat (only its
 * story, maybe some gear). Some books' backgrounds come out like that; the player and the author are told.
 */
export function backgroundGivesNothing(bg: { features?: unknown[]; skillProficiencies?: unknown[]; toolProficiencies?: unknown[]; abilityOptions?: unknown[]; featRef?: string }): boolean {
  return !bg.features?.length && !bg.skillProficiencies?.length && !bg.toolProficiencies?.length && !bg.abilityOptions?.length && !bg.featRef;
}

/** Changing background resets its ability bonuses (they depend on the background). */
export function setBackground(c: Character, backgroundRef: string | undefined): Character {
  const gen = c.abilityGen ? { ...c.abilityGen, backgroundBonus: {} } : undefined;
  return { ...(gen ? setAbilityGen(c, gen) : c), backgroundRef, updatedAt: new Date().toISOString() };
}

/** Problems that block multiclassing into `classRef` (2024: must meet the minimums of ALL your classes). */
export function multiclassProblems(c: Character, classRef: string, reg: ContentRegistry): string[] {
  if (c.classes.length === 0 || c.classes.some((cl) => cl.classRef === classRef)) return [];
  const problems: string[] = [];
  for (const ref of [...c.classes.map((cl) => cl.classRef), classRef]) {
    const def = reg.getKind(ref, "class");
    const mins = Object.entries(def?.multiclassMinimum ?? {}) as [Ability, number][];
    if (!def || mins.length === 0) continue;
    const ok = ([a, m]: [Ability, number]) => c.abilityScores[a] >= m;
    const met = def.multiclassMinimumAny ? mins.some(ok) : mins.every(ok);
    if (!met) {
      const need = list(
        mins.map(([a, m]) => `${t(ABILITY_NAMES[a])} ${m}`),
        def.multiclassMinimumAny ? "disjunction" : "conjunction",
      );
      problems.push(t("{class} needs {scores} to multiclass.", { class: txName(def), scores: need }));
    }
  }
  return problems;
}

/** Adds one level in `classRef` (multiclass if new). Returns a new object. */
/** The class taken at each level, level 1 first. Uses the log when it matches the classes, else class by class. */
export function levelOrder(c: Character): string[] {
  const counts = new Map<string, number>();
  for (const r of c.levelLog ?? []) counts.set(r, (counts.get(r) ?? 0) + 1);
  const matches = c.classes.every((cl) => counts.get(cl.classRef) === cl.level) && (c.levelLog?.length ?? 0) === totalLevel(c);
  return matches ? c.levelLog : c.classes.flatMap((cl) => Array.from({ length: cl.level }, () => cl.classRef));
}

export function levelUp(c: Character, classRef: string, reg?: ContentRegistry): Character {
  if (totalLevel(c) >= 20) throw new Error("character is already level 20");
  if (reg) {
    const problems = multiclassProblems(c, classRef, reg);
    if (problems.length) throw new Error(problems.join(" "));
  }
  const existing = c.classes.find((cl) => cl.classRef === classRef);
  const classes = existing ? c.classes.map((cl) => (cl === existing ? { ...cl, level: cl.level + 1 } : cl)) : [...c.classes, { classRef, level: 1 }];
  return { ...c, classes, levelLog: [...levelOrder(c), classRef], languages: { ...c.languages, optional: false }, masteries: { ...c.masteries, optional: false }, updatedAt: new Date().toISOString() };
}

export function chooseSubclass(c: Character, classRef: string, subclassRef: string, reg: ContentRegistry): Character {
  const sub = reg.getKind(subclassRef, "subclass");
  if (!sub) throw new Error(`unknown subclass ${subclassRef}`);
  if (!reg.subclassesOf(classRef).some((s) => s.ref === subclassRef)) throw new Error(`${subclassRef} is not a subclass of ${classRef}`);
  return {
    ...c,
    classes: c.classes.map((cl) => (cl.classRef === classRef ? { ...cl, subclassRef } : cl)),
    updatedAt: new Date().toISOString(),
  };
}
