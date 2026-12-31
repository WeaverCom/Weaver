/**
 * Campaigns: a group's shared rules, the party, and a session log.
 *
 * - The GM makes a campaign and sets its rules (which packs are allowed, starting level, how ability
 *   scores are made, house rules). "Share with players" saves a campaign file with the rules only.
 * - A player imports that file: the campaign appears on their device (role "player"), and characters
 *   they put in it only see the allowed packs and methods while building.
 * - The GM adds the players' character files to the party (stored here as copies, updated by importing
 *   a newer file of the same character) and keeps session notes.
 *
 * Campaign file (JSON): { format: "weaver.campaign", version, exportedAt, campaign }. Pack content is
 * never included, only pack ids and names, so players know what to install.
 */
import { z } from "zod";
import { blockMessage, scanValue } from "./packSecurity";
import { AbilityMethod, scoresWithFeats } from "./abilities";
import { Character, HpMethod, Limit, Offer, totalLevel } from "./character";
import { ContentRule } from "./contentRules";
import { Ruleset, TableRow } from "./schema";
import { Downtime, FightEvent, Journey, LedgerEntry, Prep, Rumour, Scene, Secret, Standing, Story } from "./gmRecords";
import { withChanges } from "./ledger";
import { shopForPlayers } from "./standing";
import { applyMoves, areasOf } from "./battle";
import { BattleArea } from "./battleRecords";
import { sharedCalendar, WorldCalendar, WorldDate } from "./worldCalendar";
import { partyRolls } from "./rollLog";
import { emptyLore, Lore, RoleDef, shareableLore } from "./lore";
import { msg } from "../i18n";
import { defineFormat, isNewer, NEWER, upgrade } from "./versions";
import { partyBoard } from "./party";
import { EMPTY_SCHEDULE, PollReply, Schedule } from "./schedule";

export const CAMPAIGN_FORMAT = "weaver.campaign";
/** The campaign file's own format (core/versions.ts): the envelope; the campaign inside carries CAMPAIGN_RECORD. */
export const CAMPAIGN_FILE = defineFormat({ kind: "campaign file", field: "version", current: 1, steps: [] });
export const CAMPAIGN_VERSION = CAMPAIGN_FILE.current;

export const CampaignRules = z.object({
  /** Pack ids players may use. Empty = every enabled pack. The ruleset's core pack is always allowed. */
  allowedPacks: z.array(z.string()).default([]),
  /** Names of those packs, so a player who lacks one knows what to look for. */
  packNames: z.record(z.string(), z.string()).default({}),
  /** Single entries players may not choose, or must (core/contentRules.ts), by ref. */
  entries: z.record(z.string().max(300), ContentRule).default({}),
  startingLevel: z.number().int().min(1).max(20).default(1),
  /** Ability score methods players may use. Empty = all. */
  abilityMethods: z.array(AbilityMethod).default([]),
  houseRules: z.string().max(20000).default(""),
  /**
   * Off by default. On: a finished character's decisions (species, background, abilities, class, feats,
   * skills, hit points, adjustments) can't be changed in the builder, so nobody rewrites their character
   * mid-campaign with what they just learned. Play (slots, hit points, rests, items) stays open.
   */
  lockCharacters: z.boolean().default(false),
  /** On: a character can only take a new level once the GM approved it (they ask from their sheet). Off by default. */
  approveLevelUps: z.boolean().default(false),
  /** How the table levels up. Players see XP bars only when this is "xp". */
  advancement: z.enum(["milestone", "xp"]).default("milestone"),
  /** How characters may add hit points at later levels. Empty = all. */
  hpMethods: z.array(HpMethod).default([]),
  /** Carrying rules every character uses. "" = each player chooses. */
  encumbrance: z.enum(["", "off", "standard", "variant"]).default(""),
  /** Kinds of language characters may also start with ("rare"), beyond those their ruleset offers. */
  startingLanguages: z.array(z.string().min(1).max(40)).max(20).default([]),
  /** Everyone in the party sees everyone's rolls (and the GM's, except the secret ones). Off by default. */
  shareRolls: z.boolean().default(false),
  /** Who lowers a shop's price: the players type what was agreed at the table, or only the GM gives discounts (Shop.deals). */
  haggling: z.enum(["players", "gm"]).default("players"),
  /** When players may move their own token on the battle map: in their turn, whenever they like, or never. */
  tokenMoves: z.enum(["turn", "free", "off"]).default("turn"),
});
export type CampaignRules = z.infer<typeof CampaignRules>;

export const SessionNote = z.object({
  id: z.string(),
  date: z.string(),
  title: z.string().max(200).default(""),
  notes: z.string().max(100000).default(""),
  /** When it happened in the world (core/worldCalendar.ts). */
  worldDate: WorldDate.optional(),
  /** "Last time on…", for the table display: a few lines (core/prepare.ts). */
  recap: z.string().max(5_000).optional(),
});
export type SessionNote = z.infer<typeof SessionNote>;

/**
 * How the party's devices exchange the campaign without files by hand. Travels in the campaign file:
 * - folder: a folder the GM shares with the players (Google Drive, Dropbox, OneDrive...). Each device
 *   points Weaver at its copy once. `name` helps players pick the right one.
 * - firebase: the GM's own Firebase project. Players need nothing: Weaver signs in anonymously. The web
 *   config (apiKey, projectId) isn't a secret; the project's security rules protect the data.
 */
const LinkSecurity = {
  /** Campaign key (base64 AES-256): records in the channel are encrypted with it. */
  key: z.string().max(100).optional(),
  /** The GM's public signing key (hex): players only accept rules signed with it. */
  dmKey: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
  /** Other GMs' public keys (hex) whose rules players also accept: a co-GM on another device. */
  coDmKeys: z.array(z.string().regex(/^[0-9a-f]{64}$/)).optional(),
};
export const CampaignLink = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("folder"), name: z.string().max(200), ...LinkSecurity }),
  // Nothing in between: the party's devices connect to each other at the table (core/tableHub.ts), and only then.
  z.object({ kind: z.literal("table"), ...LinkSecurity }),
  z.object({ kind: z.literal("firebase"), apiKey: z.string().min(10).max(100), projectId: z.string().regex(/^[a-z0-9-]{4,40}$/), ...LinkSecurity }),
]);
export type CampaignLink = z.infer<typeof CampaignLink>;
/** Does the party's connection reach further than the table, so that it's there between sessions too? */
export const linkedOnline = (link: CampaignLink | undefined): link is Exclude<CampaignLink, { kind: "table" }> => !!link && link.kind !== "table";

/** Something the GM holds for the party, or hands to one character. */
export const StashItem = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  quantity: z.number().int().min(1).max(100_000).default(1),
  notes: z.string().max(2_000).default(""),
  ref: z.string().max(300).optional(),
});
export type StashItem = z.infer<typeof StashItem>;

export const Gift = StashItem.extend({
  /** The character it goes to; they take it from their inventory page. */
  characterId: z.string().min(1),
  /** Coins that come with it, in gold pieces. */
  gp: z.number().int().min(0).max(100_000_000).default(0),
  at: z.string(),
});
export type Gift = z.infer<typeof Gift>;

/** A roll the party may see: a player's (from their character's log) or the GM's. */
export const SharedRoll = z.object({
  id: z.string().max(100),
  /** The character who rolled; unset for the GM. */
  by: z.string().max(100).optional(),
  at: z.string().max(40),
  label: z.string().max(200),
  total: z.number(),
  detail: z.string().max(300).default(""),
  /** GM only: rolled behind the screen. Never shared. */
  secret: z.boolean().default(false),
});
export type SharedRoll = z.infer<typeof SharedRoll>;

/** Who a shared party fact is for: the party member it's about, or everyone in the party. */
const Audience = z.enum(["them", "party"]);

/** What the party knows of each other (see Campaign.board). */
export const PartyBoard = z.object({
  members: z
    .array(z.object({ id: z.string().max(100), name: z.string().max(200), nickname: z.string().max(80).default("") }))
    .max(100)
    .default([]),
  /** What one character calls another, and how it feels about them, each only when shared. */
  bonds: z
    .array(
      z.object({
        from: z.string().max(100),
        to: z.string().max(100),
        nickname: z.object({ text: z.string().max(80), audience: Audience }).optional(),
        bond: z.object({ label: z.string().max(80), note: z.string().max(2000), audience: Audience }).optional(),
      }),
    )
    .max(2500)
    .default([]),
  /** Offers on their way, each for the character it's addressed to. */
  offers: z
    .array(Offer.extend({ from: z.string().max(100) }))
    .max(5000)
    .default([]),
  /** Offers their receivers answered, so the senders can settle them. */
  answered: z
    .array(z.object({ by: z.string().max(100), id: z.string().max(100), accepted: z.boolean() }))
    .max(20000)
    .default([]),
  /** The players' answers to the GM's polls on when to play, for everyone to see. */
  replies: z
    .array(PollReply.extend({ by: z.string().max(100) }))
    .max(2000)
    .default([]),
  /** What the party bought, so every device knows what's left on the shelves. */
  sold: z
    .array(z.object({ id: z.string().max(100), item: z.string().max(100), quantity: z.number().int().min(1) }))
    .max(50_000)
    .default([]),
  /** The party's latest rolls, while the GM lets everyone see them. */
  rolls: z.array(SharedRoll).max(100).default([]),
});
export type PartyBoard = z.infer<typeof PartyBoard>;

/** A note the GM shares with all players or chosen characters: a handout, an NPC, or a quest. */
export const Handout = z.object({
  id: z.string().min(1),
  kind: z.enum(["handout", "npc", "quest"]).default("handout"),
  title: z.string().min(1).max(200),
  body: z.string().max(50_000).default(""),
  /** Character ids who can read it. Empty = everyone in the campaign. */
  to: z.array(z.string()).default([]),
  /** Quests only. */
  status: z.enum(["open", "done", "failed"]).default("open"),
  /** A draft: only the GM sees it, and it isn't sent to players at all. */
  hidden: z.boolean().default(false),
  updatedAt: z.string(),
});
export type Handout = z.infer<typeof Handout>;

export const Combatant = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  /** Unset until someone rolls it or types it in. */
  initiative: z.number().int().min(-20).max(60).optional(),
  /** Party member, when it is one. */
  characterId: z.string().optional(),
  creatureRef: z.string().max(300).optional(),
  /** GM only: the world entry it came from (an NPC), for its notes in the fight. */
  entryId: z.string().optional(),
  hpMax: z.number().int().min(0).max(100_000).optional(),
  hp: z.number().int().min(0).max(100_000).optional(),
  ac: z.number().int().min(0).max(40).optional(),
  conditions: z.array(z.string().max(60)).default([]),
  /** Condition name -> the round it ends (it wears off when that round begins). Unset = until removed. */
  conditionEnds: z.record(z.string(), z.number().int().min(1)).default({}),
  /** GM only: a spell cast on it, an effect to remember... */
  notes: z.string().max(500).default(""),
  /** The round it joined, when it wasn't there from the start. */
  joined: z.number().int().min(0).optional(),
  /** Where its token stands on the battle map, in % of the picture. */
  pos: z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100) }).optional(),
  /** When its player's last move was dealt with (core/battle.ts). */
  moved: z.string().max(40).optional(),
  /** GM only: the players don't know it's there. */
  hidden: z.boolean().optional(),
  /** GM only: limited uses spent, by action name (core/foeUses.ts). */
  used: z.record(z.string().max(200), z.number().int().min(0).max(100)).optional(),
});
export type Combatant = z.infer<typeof Combatant>;

/** An encounter in progress: who acts in what order. Monsters' hit points never leave the GM's device. */
export const Combat = z.object({
  active: z.boolean().default(false),
  round: z.number().int().min(0).default(0),
  /** Index into the initiative order of whoever's turn it is. */
  turn: z.number().int().min(0).default(0),
  combatants: z.array(Combatant).default([]),
  /** The world map entry the fight happens on, when it has one: tokens show there. */
  mapId: z.string().optional(),
  /** What the GM said to the damage and areas players sent (core/battle.ts), newest last. */
  answers: z
    .array(z.object({ id: z.string().max(100), taken: z.boolean() }))
    .max(200)
    .optional(),
  /** Only in what players get: the areas everyone laid on the map. The GM's device reads them off the characters. */
  areas: z.array(BattleArea).max(100).optional(),
  /** GM only: what happens at which round, and who joins then (core/fightEvents.ts). */
  events: z.array(FightEvent).max(100).optional(),
  waves: z
    .array(z.object({ round: z.number().int().min(1), foes: z.array(Combatant).max(1_000) }))
    .max(100)
    .optional(),
});
export type Combat = z.infer<typeof Combat>;

/**
 * Something the GM asks of characters, for their players to answer in Play with one tap (core/asks.ts): make a
 * roll, take damage… Nothing happens to a character until its player says so.
 */
export const Ask = z.object({
  id: z.string().min(1).max(100),
  at: z.string().max(40),
  /** Character ids. */
  to: z.array(z.string().max(100)).max(100),
  kind: z.enum(["roll", "damage", "heal", "condition", "xp", "rest"]),
  /** What to roll ("save:dex", "check:str", "skill:Perception", "initiative"), the condition's name, or "short" / "long". */
  what: z.string().max(200).default(""),
  amount: z.number().int().min(0).max(10_000_000).optional(),
  /** GM only: what the roll has to reach. */
  dc: z.number().int().min(1).max(100).optional(),
});
export type Ask = z.infer<typeof Ask>;

/** One kind of foe in a prepared fight: a stat block, a world entry or just a name, times `count`. */
export const EncounterMember = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  count: z.number().int().min(1).max(50).default(1),
  creatureRef: z.string().max(300).optional(),
  /** The world entry it came from (an NPC). */
  entryId: z.string().optional(),
  hpMax: z.number().int().min(0).max(100_000).optional(),
  ac: z.number().int().min(0).max(40).optional(),
  notes: z.string().max(500).default(""),
  /** Reinforcements: the round they join. Unset: there from the start. */
  joins: z.number().int().min(2).max(1_000).optional(),
});
export type EncounterMember = z.infer<typeof EncounterMember>;

/** A fight the GM sets up ahead of time and loads into the tracker when it starts. Never shared. */
export const Encounter = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  notes: z.string().max(5000).default(""),
  members: z.array(EncounterMember).default([]),
  events: z.array(FightEvent).max(100).default([]),
  /** Bring the party in when it's loaded. */
  party: z.boolean().default(true),
});
export type Encounter = z.infer<typeof Encounter>;

/** The campaign's saved format (core/versions.ts). */
export const CAMPAIGN_RECORD = defineFormat({
  kind: "campaign",
  field: "v",
  oldest: "readableFrom",
  current: 13,
  steps: [
    // Nothing to change: both start empty.
    { to: 2, what: "Booked sessions and polls on when to play (schedule), and the players' answers on the board (board.replies)", up: (c) => c },
    // Nothing to change: all of them start empty.
    { to: 3, what: "The GM's own random tables, shops, the world's calendar, shared rolls, session zero, what the table display shows; an in-world date on sessions", up: (c) => c },
    // Nothing to change: both start empty.
    { to: 4, what: "Tactic cards for foes, and a world that moves on by itself: schemes, weather, what changed", up: (c) => c },
    // Nothing to change: all of them start empty.
    {
      to: 5,
      what: "Preparing sessions, rumours, standing with factions, secrets and clues, journeys, downtime, events in fights, and a recap on sessions",
      up: (c) => c,
    },
    // Nothing to change: no entry has a rule at first.
    { to: 6, what: "Single entries the GM forbids or requires (rules.entries)", up: (c) => c },
    // Nothing to change: no place has one at first.
    { to: 7, what: "The language of a place in the world (lore.entries.language)", up: (c) => c },
    // Nothing to change: all of them start empty.
    { to: 8, what: "What the GM asks of characters (asks); hidden foes and their spent uses (combat.combatants.hidden, .used); what a shop pays (shops.buys)", up: (c) => c },
    // Nothing to change: only the ruleset's own at first.
    { to: 9, what: "Kinds of language characters may also start with (rules.startingLanguages)", up: (c) => c },
    // Nothing to change: players type the price that was agreed, and no shop has discounts at first.
    { to: 10, what: "Who lowers prices in shops (rules.haggling), and the discounts the GM gives (shops.deals)", up: (c) => c },
    // Nothing to change: the GM's device writes it from now on. Players never get it.
    { to: 11, what: "The GM's ledger: deals and changes on the players' characters (ledger)", up: (c) => c, older: true },
    // Nothing to change: the display follows the game as before. Players never get it.
    { to: 12, what: "The party's characters, or a map in any fight, on the table display (display.scene)", up: (c) => c, older: true },
    // Nothing to change: it starts empty. Players never get it.
    {
      to: 13,
      what: "The story, scene by scene (scenes); players at tonight's table (link) and on the battle map (combat.answers, .areas, rules.tokenMoves); playing without a GM (story, schemes with secret steps); asking players whether their character may be shared (shareAsk, readyHeroes)",
      up: (c) => c,
      older: true,
    },
  ],
});

/** A table the GM wrote for this campaign (packs bring their own: schema.ts TableDef). */
export const CampaignTable = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  category: z.string().min(1).max(40).default("other"),
  dice: z.string().max(40).optional(),
  rows: z.array(TableRow).max(1_000).default([]),
});
export type CampaignTable = z.infer<typeof CampaignTable>;

/** Something on a shop's shelf. */
export const ShopItem = z.object({
  id: z.string().min(1),
  ref: z.string().max(300).optional(),
  name: z.string().min(1).max(200),
  notes: z.string().max(2_000).default(""),
  /** Price of one, in copper pieces. */
  priceCp: z.number().int().min(0).max(10_000_000_000).default(0),
  /** How many the shop had to start with. Unset: it never runs out. */
  stock: z.number().int().min(0).max(1_000_000).optional(),
});
export type ShopItem = z.infer<typeof ShopItem>;

/** A discount the GM gives one character in a shop, until the GM takes it back. */
export const ShopDeal = z.object({
  id: z.string().min(1).max(100),
  /** The character it's for. */
  to: z.string().min(1).max(100),
  /** The shelf's item id. Unset: everything in the shop. */
  item: z.string().max(100).optional(),
  /** How much comes off the price, in percent. */
  percent: z.number().int().min(1).max(100),
});
export type ShopDeal = z.infer<typeof ShopDeal>;
export const Shop = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  description: z.string().max(5_000).default(""),
  /** GM only: whose shop it is in the world. What they think of the party moves the prices (core/standing.ts). */
  entryId: z.string().max(100).optional(),
  /** Closed shops stay with the GM. */
  open: z.boolean().default(false),
  items: z.array(ShopItem).max(500).default([]),
  /** What it pays for things the party sells, in % of their price. 0: it doesn't buy. */
  buys: z.number().int().min(0).max(100).default(0),
  /** Discounts for single characters. They count only while the GM is the one who gives them (rules.haggling). */
  deals: z.array(ShopDeal).max(500).default([]),
});
export type Shop = z.infer<typeof Shop>;

/** What the table display shows, when it isn't left to follow the game. GM only. */
export const DisplayChoice = z.object({
  show: z.enum(["auto", "handout", "picture", "countdown", "rolls", "recap"]).default("auto"),
  /** The handout, world entry or session shown. */
  id: z.string().max(100).optional(),
  /** Countdown: when it ends, and what it's for. */
  until: z.string().max(40).optional(),
  label: z.string().max(120).default(""),
  /** While following the game ("auto"): always the party's characters, or the map the players are being shown, also in a fight elsewhere. */
  scene: z.enum(["party", "map"]).optional(),
});
export type DisplayChoice = z.infer<typeof DisplayChoice>;

/** What the table agreed on before playing. */
export const SessionZero = z.object({
  tone: z.string().max(10_000).default(""),
  expectations: z.string().max(10_000).default(""),
  limits: z.array(Limit).max(200).default([]),
});
export type SessionZero = z.infer<typeof SessionZero>;

/** How a foe fights, in three steps (core/tactics.ts). GM only. */
export const TacticCard = z.object({
  /** Whose card it is: a world entry, a stat block, or a plain name. */
  key: z.string().min(1).max(300),
  opening: z.string().max(500).default(""),
  next: z.string().max(500).default(""),
  hurt: z.string().max(500).default(""),
  /** The last step counts below this many percent of its hit points. */
  hurtAt: z.number().int().min(1).max(100).default(50),
});
export type TacticCard = z.infer<typeof TacticCard>;

/** Someone's plan, which moves on while days pass in the world (core/livingWorld.ts). */
export const Scheme = z.object({
  id: z.string().min(1).max(100),
  name: z.string().min(1).max(200),
  /** The world entry behind it: a faction, a villain. */
  entryId: z.string().max(100).optional(),
  /** What happens, in order, and how much of it already did. */
  steps: z.array(z.string().min(1).max(200)).max(50).default([]),
  done: z.number().int().min(0).max(50).default(0),
  /** It gets a turn every so many days, and this many times in a hundred the step works. */
  every: z.number().int().min(1).max(10_000).default(7),
  chance: z.number().int().min(1).max(100).default(75),
  paused: z.boolean().default(false),
  /** Its next steps aren't shown to anyone: nobody at the table is the GM (core/oracle.ts). */
  secret: z.boolean().optional(),
  /** What they think of the party makes its steps work more or less often (core/standing.ts). */
  swayed: z.boolean().default(false),
  /** The day of its last turn. */
  last: WorldDate,
});
export type Scheme = z.infer<typeof Scheme>;

export const LivingWorld = z.object({
  schemes: z.array(Scheme).max(200).default([]),
  setbacks: z
    .array(z.object({ schemeId: z.string().max(100), date: WorldDate }))
    .max(1_000)
    .default([]),
  /** The random table each day's weather comes from: a campaign table's id or a pack's entry. Unset: no weather. */
  weatherTable: z.string().max(300).optional(),
  weather: z
    .array(z.object({ date: WorldDate, text: z.string().max(300) }))
    .max(1_000)
    .default([]),
  /** What changed after this day is still unread. */
  since: WorldDate.optional(),
});
export type LivingWorld = z.infer<typeof LivingWorld>;
const STILL_WORLD: LivingWorld = { schemes: [], setbacks: [], weather: [] };
/** What only the GM keeps, empty: it's taken out of everything players get. */
const NOTHING_OF_THE_GM = {
  encounters: [],
  tables: [],
  tactics: [],
  living: STILL_WORLD,
  prep: { entryIds: [], todo: [] },
  rumours: [],
  standings: [],
  secrets: [],
  scenes: [],
  journey: undefined,
  ledger: [],
  readyHeroes: {},
  story: { on: false, tension: 1, lines: [] },
};

const CampaignShape = z.object({
  /** The saved format (CAMPAIGN_RECORD); a newer one is refused, so it's never read as if it were current. */
  v: z.number().int().max(CAMPAIGN_RECORD.current, NEWER).default(CAMPAIGN_RECORD.current),
  /** The oldest format that can read it (core/versions.ts). */
  readableFrom: z.number().int().optional(),
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  ruleset: Ruleset,
  /** "dm" on the device that made it; "player" when joined from a campaign file. */
  role: z.enum(["dm", "player"]).default("dm"),
  rules: CampaignRules.default({
    allowedPacks: [],
    packNames: {},
    entries: {},
    startingLevel: 1,
    abilityMethods: [],
    houseRules: "",
    lockCharacters: false,
    approveLevelUps: false,
    advancement: "milestone",
    hpMethods: [],
    encumbrance: "",
    startingLanguages: [],
    shareRolls: false,
    haggling: "players",
    tokenMoves: "turn",
  }),
  /** The GM's copies of the party's characters (from their character files). */
  party: z.array(Character).default([]),
  sessions: z.array(SessionNote).default([]),
  link: CampaignLink.optional(),
  /** GM only: the signing key each party character first arrived with, so another device can't replace it. */
  keys: z.record(z.string(), z.string()).default({}),
  /**
   * Proof that the previous GM passed the campaign to the GM whose key now signs it (`link.dmKey`):
   * the old key's signature over the campaign id and the new key. Players holding the old key accept the change.
   */
  handover: z.object({ from: z.string().regex(/^[0-9a-f]{64}$/), to: z.string().regex(/^[0-9a-f]{64}$/), sig: z.string().regex(/^[0-9a-f]+$/) }).optional(),
  /** GM only: loot and gold the party holds. Never shared. */
  stash: z.object({ items: z.array(StashItem).default([]), gp: z.number().int().min(0).default(0) }).default({ items: [], gp: 0 }),
  /** Items and gold the GM hands to characters; each player takes theirs. */
  gifts: z.array(Gift).default([]),
  /** What the GM asks of characters; their players answer in Play (core/asks.ts). */
  asks: z.array(Ask).max(200).default([]),
  /**
   * What the party knows of each other, written by the GM's device from the party's characters when it
   * shares the campaign (core/party.ts `partyBoard`). Only what their players chose to share: anything kept
   * "only me and the GM" never gets here. Empty on the GM's own copy, which works it out from the party.
   */
  board: PartyBoard.default({ members: [], bonds: [], offers: [], answered: [], replies: [], sold: [], rolls: [] }),
  handouts: z.array(Handout).default([]),
  combat: Combat.optional(),
  /** GM only: fights prepared ahead of time. Never shared. */
  encounters: z.array(Encounter).default([]),
  /** The map the GM is showing the players right now; their apps offer to open it. */
  showing: z.object({ entryId: z.string(), since: z.string() }).optional(),
  /** Hide the whole world and every handout from players for now (preparing between sessions). */
  veiled: z.boolean().default(false),
  /** GM only: compendium entries (conditions, rules) pinned above the combat tracker. */
  pinned: z.array(z.string().max(300)).max(24).default([]),
  /** GM only: per-character exceptions to "Lock finished characters" (unlocked for a respec, or locked alone). */
  lockOverrides: z.record(z.string(), z.enum(["locked", "unlocked"])).default({}),
  /** What the campaign is about, for the players. */
  description: z.string().max(50000).default(""),
  /** The world: entries, their types, story flags (core/lore.ts). */
  lore: Lore.default({ types: [], entries: [], flags: [] }),
  /** Campaign-only roles characters can have (hometown, faction…). */
  roles: z.array(RoleDef).default([]),
  /** Values of GM-set roles, by character id. */
  roleValues: z.record(z.string(), z.record(z.string(), z.string().max(200))).default({}),
  /** The GM's decisions on entries from other rules editions, by character id, then entry ref. */
  mixes: z.record(z.string(), z.record(z.string(), z.enum(["approved", "declined"]))).default({}),
  /** GM only: random tables written for this campaign. */
  tables: z.array(CampaignTable).max(500).default([]),
  shops: z.array(Shop).max(200).default([]),
  /** The world's own calendar, today's date in it and what happened when. */
  worldCalendar: WorldCalendar.optional(),
  /** The GM's rolls; the players' come from their characters. */
  rolls: z.array(SharedRoll).max(100).default([]),
  zero: SessionZero.default({ tone: "", expectations: "", limits: [] }),
  /** GM only: how foes fight, where the GM changed what their stat block suggests. */
  tactics: z.array(TacticCard).max(2_000).default([]),
  /** GM only: schemes and weather. */
  living: LivingWorld.default(STILL_WORLD),
  prep: Prep.default({ entryIds: [], todo: [] }),
  rumours: z.array(Rumour).max(500).default([]),
  standings: z.array(Standing).max(200).default([]),
  secrets: z.array(Secret).max(300).default([]),
  /** GM only: the story, in the order it's likely to happen. */
  scenes: z.array(Scene).max(200).default([]),
  journey: Journey.optional(),
  /** GM only: the story as it was played without a GM. */
  story: Story.default({ on: false, tension: 1, lines: [] }),
  /** GM only: what players bought, sold, gave and changed by hand (core/ledger.ts), newest last. */
  ledger: z.array(LedgerEntry).max(1_000).default([]),
  /** Free days for the characters (core/downtime.ts). Players get the results once they're over. */
  downtime: Downtime.optional(),
  /** GM only. */
  display: DisplayChoice.default({ show: "auto", label: "" }),
  /** Sessions held so far, shared so "from session N" reveals work on players' devices. */
  sessionsHeld: z.number().int().min(0).default(0),
  /** Booked sessions, and polls on when to play (core/schedule.ts). Shared. */
  schedule: Schedule.default(EMPTY_SCHEDULE),
  /** The GM asks these characters' players whether they may go along when the campaign is shared with others (core/lending.ts). */
  shareAsk: z.object({ id: z.string().max(100), at: z.string().max(40), to: z.array(z.string().max(100)).max(100), license: z.string().max(200) }).optional(),
  /** Heroes that came with the adventure this was started from: a mark of each as it came, by id. Only the GM's device has them. */
  readyHeroes: z.record(z.string(), z.string().max(40)).default({}),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export const Campaign = z.preprocess((raw) => upgrade(CAMPAIGN_RECORD, raw), CampaignShape);
export type Campaign = z.infer<typeof Campaign>;

export function newCampaign(name: string, ruleset: string): Campaign {
  const now = new Date().toISOString();
  return Campaign.parse({ id: crypto.randomUUID(), name, ruleset, createdAt: now, updatedAt: now });
}

export const touch = (c: Campaign): Campaign => ({ ...c, updatedAt: new Date().toISOString() });

/** Is this pack usable in the campaign? */
export function campaignAllowsPack(c: Pick<Campaign, "rules">, packId: string, corePackId: string): boolean {
  return packId === corePackId || c.rules.allowedPacks.length === 0 || c.rules.allowedPacks.includes(packId);
}

/** Ability methods a character in the campaign may use (all when the campaign doesn't limit them). */
export function campaignAbilityMethods(c: Pick<Campaign, "rules"> | undefined): AbilityMethod[] {
  return c?.rules.abilityMethods.length ? c.rules.abilityMethods : AbilityMethod.options;
}

/** Hit point methods a character in the campaign may use (all when the campaign doesn't limit them). */
export function campaignHpMethods(c: Pick<Campaign, "rules"> | undefined): HpMethod[] {
  return c?.rules.hpMethods.length ? c.rules.hpMethods : HpMethod.options;
}

/**
 * The character with the campaign's structured house rules applied (hit point method, carrying rules).
 * Returns the same object when nothing changes, so callers can compare by reference.
 */
export function applyCampaignRules(ch: Character, c: Pick<Campaign, "rules"> | undefined): Character {
  if (!c) return ch;
  const methods = campaignHpMethods(c);
  const method = methods.includes(ch.hp.method) ? ch.hp.method : methods[0];
  const encumbrance = c.rules.encumbrance || ch.encumbrance;
  if (method === ch.hp.method && encumbrance === ch.encumbrance) return ch;
  return { ...ch, hp: { ...ch.hp, method }, encumbrance, updatedAt: new Date().toISOString() };
}

/** A party member whose update changed decisions the GM locked: those were kept as the GM had them. */
export type LockKept = { id: string; name: string; sections: LockedSection[] };

/** Steps a new level brings choices to. */
const LEVEL_SECTIONS: readonly string[] = ["classes", "options", "feats", "skills", "languages", "hp"];

/** A player's device says which steps they're still working on. The GM's believes it only of steps that were open, or that a new level opened. */
const mayStayOpen = (section: string, now: Character, before: Character, locked: ReadonlySet<string>): boolean =>
  !locked.has(section) || (totalLevel(now) > totalLevel(before) && LEVEL_SECTIONS.includes(section));

/**
 * Add or update party members: a character already in the party is replaced by a newer copy only.
 * For a locked character, decisions the update changed against the lock are kept as they were
 * (`openSections` tells which steps still had a choice open, so those may change).
 */
export function mergeParty(
  c: Campaign,
  incoming: Character[],
  openSections?: (ch: Character) => Iterable<string>,
  /** Take the ones that haven't changed too: they were read without something this Weaver has learned since. */
  again = false,
): { campaign: Campaign; added: number; updated: number; skipped: number; kept: LockKept[] } {
  const party = [...c.party];
  let ledger = c.ledger;
  let added = 0;
  let updated = 0;
  let skipped = 0;
  const kept: LockKept[] = [];
  for (const ch of incoming) {
    const i = party.findIndex((p) => p.id === ch.id);
    let copy: Character = { ...ch, campaignId: c.id };
    if (i < 0) {
      party.push(copy);
      added++;
    } else if (ch.updatedAt > party[i].updatedAt || (again && ch.updatedAt === party[i].updatedAt)) {
      const old = party[i];
      const locked = lockedSections(c, old.id, totalLevel(old), [...old.unfinished, ...(openSections?.(old) ?? [])]);
      const broken = lockViolations(old, copy, locked, c);
      if (broken.length) {
        copy = keepLocked(old, copy, broken);
        kept.push({ id: ch.id, name: ch.name, sections: broken });
      }
      copy = { ...copy, unfinished: copy.unfinished.filter((s) => mayStayOpen(s, copy, old, locked)) };
      // The same copy read again only brings what this Weaver has learned to read: nothing changed on it.
      if (ch.updatedAt > old.updatedAt) ledger = withChanges({ ...c, party, ledger }, old, copy);
      party[i] = copy;
      updated++;
    } else skipped++;
  }
  return { campaign: added || updated ? applyMoves(touch({ ...c, party, ledger })) : c, added, updated, skipped, kept };
}

/** The file players import: the rules only, never the party or the GM's session notes. */
/** What the GM shares (file or shared storage): rules and link, never the party or session notes. */
export const sharedCampaign = (c: Campaign): Campaign => ({
  ...c,
  role: "player",
  party: [],
  sessions: [],
  keys: {},
  stash: { items: [], gp: 0 },
  combat: c.combat ? { ...sharedCombat(c.combat), areas: areasOf(c) } : undefined,
  asks: c.asks.map(({ dc: _, ...a }) => a),
  pinned: [],
  lore: c.veiled ? emptyLore(c.lore) : shareableLore(c.lore),
  handouts: c.veiled ? [] : c.handouts.filter((h) => !h.hidden),
  board: { ...partyBoard(c.party), rolls: c.rules.shareRolls ? partyRolls(c.party) : [] },
  ...NOTHING_OF_THE_GM,
  // Without a GM there's nothing to keep from anyone: only what already happened is in it.
  ...(c.story.on ? { story: c.story } : {}),
  downtime: c.downtime && { ...c.downtime, results: c.downtime.done ? c.downtime.results : [] },
  shops: c.shops.filter((s) => s.open).map((s) => shopForPlayers(c, s)),
  worldCalendar: c.worldCalendar && sharedCalendar(c.worldCalendar, c.veiled),
  rolls: c.rules.shareRolls ? c.rolls.filter((r) => !r.secret) : [],
  display: { show: "auto", label: "" },
  sessionsHeld: Math.max(c.sessionsHeld, c.sessions.length),
});

export function campaignFile(c: Campaign): string {
  const shared = sharedCampaign(c);
  return JSON.stringify({ format: CAMPAIGN_FORMAT, version: CAMPAIGN_VERSION, exportedAt: new Date().toISOString(), campaign: shared }, null, 2);
}

export class CampaignFileError extends Error {}

export function parseCampaignFile(text: string): Campaign {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new CampaignFileError(msg("This isn't a campaign file (not JSON)."));
  }
  const unsafe = blockMessage(scanValue(raw), "This campaign file");
  if (unsafe) throw new CampaignFileError(unsafe);
  if (isNewer(CAMPAIGN_FILE, raw)) throw new CampaignFileError(msg("This campaign file was made by a newer Weaver. Update Weaver to open it."));
  const env = z.object({ format: z.literal(CAMPAIGN_FORMAT), version: z.number().int(), campaign: z.unknown() }).safeParse(upgrade(CAMPAIGN_FILE, raw));
  if (!env.success) throw new CampaignFileError(msg("This isn't a Weaver campaign file."));
  if (isNewer(CAMPAIGN_RECORD, env.data.campaign)) throw new CampaignFileError(msg("This campaign file was made by a newer Weaver. Update Weaver to open it."));
  const parsed = Campaign.safeParse(env.data.campaign);
  if (!parsed.success) throw new CampaignFileError(msg("The campaign file is damaged or incomplete."));
  return { ...parsed.data, role: "player", party: [], sessions: [], keys: {}, ...NOTHING_OF_THE_GM, ...(parsed.data.story.on ? { story: parsed.data.story } : {}) };
}

/** Joining again (an updated rules file) keeps what the player has locally and takes the new rules. */
export function joinCampaign(existing: Campaign | undefined, incoming: Campaign): Campaign {
  if (!existing) return incoming;
  if (existing.role === "dm") return existing; // never overwrite the GM's own campaign with a shared copy
  return {
    ...existing,
    name: incoming.name,
    ruleset: incoming.ruleset,
    rules: incoming.rules,
    link: incoming.link,
    description: incoming.description,
    lore: incoming.lore,
    roles: incoming.roles,
    roleValues: incoming.roleValues,
    mixes: incoming.mixes,
    lockOverrides: incoming.lockOverrides,
    gifts: incoming.gifts,
    asks: incoming.asks,
    board: incoming.board,
    handouts: incoming.handouts,
    combat: incoming.combat,
    showing: incoming.showing,
    sessionsHeld: incoming.sessionsHeld,
    schedule: incoming.schedule,
    shareAsk: incoming.shareAsk,
    shops: incoming.shops,
    downtime: incoming.downtime,
    worldCalendar: incoming.worldCalendar,
    rolls: incoming.rolls,
    zero: incoming.zero,
    story: incoming.story,
    // biome-ignore lint/complexity/useMathMinMax: ISO date strings, not numbers
    updatedAt: incoming.updatedAt > existing.updatedAt ? incoming.updatedAt : existing.updatedAt,
  };
}

/** Builder sections a lock covers: choices already made. Equipment, spells, appearance and story stay open. */
export const LOCKED_SECTIONS = ["basics", "background", "abilities", "classes", "options", "feats", "skills", "languages", "hp", "customize"] as const;

export type LockedSection = (typeof LOCKED_SECTIONS)[number];
type LockSource = (Pick<Campaign, "rules"> & Partial<Pick<Campaign, "lockOverrides">>) | undefined;

/** Has the GM locked this character: the campaign's rule, or the GM's exception for this one character? */
export function characterLocked(campaign: LockSource, characterId?: string): boolean {
  if (!campaign) return false;
  const override = characterId ? campaign.lockOverrides?.[characterId] : undefined;
  return override ? override === "locked" : campaign.rules.lockCharacters;
}

/**
 * The builder sections a locked character can't change. A section with a choice still open stays open,
 * so a new level's choices (or a pick the GM declined) can be made, while every other decision stays put.
 * Nothing is locked before the first level.
 */
export function lockedSections(campaign: LockSource, characterId: string | undefined, level: number, openSections: Iterable<string>): ReadonlySet<LockedSection> {
  if (level <= 0 || !characterLocked(campaign, characterId)) return new Set();
  const open = new Set(openSections);
  return new Set(LOCKED_SECTIONS.filter((s) => !open.has(s)));
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const isPrefix = <T>(a: readonly T[], b: readonly T[]) => a.length <= b.length && a.every((x, i) => same(x, b[i]));

/**
 * Which locked sections a change from `before` to `after` breaks. Decisions already made must stay as they
 * were; new ones may be added (a new level, the feat or skill it brings, its hit point roll), so levelling up
 * a locked character is fine. Hit points may switch method only when the campaign's rules force it.
 */
export function lockViolations(before: Character, after: Character, locked: ReadonlySet<string>, campaign?: Pick<Campaign, "rules">): LockedSection[] {
  const broken: Record<LockedSection, () => boolean> = {
    basics: () => (!!before.speciesRef && after.speciesRef !== before.speciesRef) || (!!before.speciesVariantId && after.speciesVariantId !== before.speciesVariantId),
    background: () => !!before.backgroundRef && after.backgroundRef !== before.backgroundRef,
    abilities: () => !!before.abilityGen && !same(before.abilityGen, after.abilityGen),
    classes: () =>
      !isPrefix(before.levelLog, after.levelLog) ||
      before.classes.some((b) => {
        const a = after.classes.find((x) => x.classRef === b.classRef);
        return !a || a.level < b.level || (!!b.subclassRef && a.subclassRef !== b.subclassRef);
      }),
    options: () => before.optionalFeatures.some((b) => !after.optionalFeatures.some((a) => same(a, b))),
    feats: () => before.feats.some((b) => !after.feats.some((a) => same(a, b))),
    skills: () => before.skills.picks.some((b) => !after.skills.picks.some((a) => same(a, b))) || before.skills.expertise.some((s) => !after.skills.expertise.includes(s)),
    languages: () => before.languages.picks.some((b) => !after.languages.picks.some((a) => same(a, b))),
    hp: () =>
      (after.hp.method !== before.hp.method && campaignHpMethods(campaign).includes(before.hp.method)) ||
      after.hp.adjust !== before.hp.adjust ||
      Object.entries(before.hp.rolls).some(([k, rolls]) => !isPrefix(rolls, after.hp.rolls[k] ?? [])),
    customize: () => !same(before.custom, after.custom),
  };
  return LOCKED_SECTIONS.filter((s) => locked.has(s) && broken[s]());
}

/** `after`, with the given sections put back as they were in `before`. */
export function keepLocked(before: Character, after: Character, sections: readonly LockedSection[]): Character {
  let out = after;
  for (const s of sections) {
    if (s === "basics") out = { ...out, speciesRef: before.speciesRef, speciesVariantId: before.speciesVariantId };
    if (s === "background") out = { ...out, backgroundRef: before.backgroundRef };
    if (s === "abilities") out = { ...out, abilityGen: before.abilityGen };
    if (s === "classes") out = { ...out, classes: before.classes, levelLog: before.levelLog };
    if (s === "options") out = { ...out, optionalFeatures: before.optionalFeatures };
    if (s === "feats") out = { ...out, feats: before.feats };
    if (s === "skills") out = { ...out, skills: before.skills };
    if (s === "languages") out = { ...out, languages: before.languages };
    if (s === "hp") out = { ...out, hp: before.hp };
    if (s === "customize") out = { ...out, custom: before.custom };
  }
  // Final scores follow the base scores and the feats' increases.
  if (out.abilityGen && (sections.includes("abilities") || sections.includes("feats"))) out = { ...out, abilityScores: scoresWithFeats(out.abilityGen, out.feats) };
  return out;
}

/** The turn order: highest initiative first, ties by name; anyone without one yet goes last. */
export const turnOrder = (combat: Combat): Combatant[] => [...combat.combatants].sort((a, b) => (b.initiative ?? -Infinity) - (a.initiative ?? -Infinity) || a.name.localeCompare(b.name));

/** Players see who acts and when, and the party's own numbers; monsters' hit points and AC, and hidden foes, stay with the GM. */
export function sharedCombat(c: Combat): Combat {
  // A fight being set up stays with the GM until it starts.
  if (!c.active) return { ...c, combatants: [], events: undefined, waves: undefined };
  const order = turnOrder(c);
  const seen = c.combatants.filter((x) => !x.hidden);
  // During a hidden foe's turn, players still see whoever acted last.
  const turn = Math.max(0, order.slice(0, c.turn + 1).filter((x) => !x.hidden).length - 1);
  return {
    ...c,
    turn,
    events: undefined,
    waves: undefined,
    combatants: seen.map((x) =>
      x.characterId ? { ...x, notes: "" } : { ...x, hp: undefined, hpMax: undefined, ac: undefined, creatureRef: undefined, entryId: undefined, used: undefined, notes: "" },
    ),
  };
}

/** Handouts a character may read. */
export const handoutsFor = (campaign: Pick<Campaign, "handouts">, characterIds: string[]): Handout[] =>
  campaign.handouts.filter((h) => !h.hidden && (h.to.length === 0 || h.to.some((id) => characterIds.includes(id))));
