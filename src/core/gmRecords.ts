/**
 * What the GM's tools between and during sessions keep on the campaign: notes to prepare the next one, rumours,
 * standing with factions, secrets and their clues, a journey, downtime, and what happens in a fight at a given round.
 * Only the shapes; what they do is in the file each comment names.
 */
import { z } from "zod";
import { WorldDate } from "./worldCalendar";

const Id = z.string().min(1).max(100);

/** Prepare (core/prepare.ts): who will appear, and the GM's own list. */
export const Prep = z.object({
  entryIds: z.array(Id).max(100).default([]),
  todo: z
    .array(z.object({ id: Id, text: z.string().min(1).max(500), done: z.boolean().default(false) }))
    .max(200)
    .default([]),
});
export type Prep = z.infer<typeof Prep>;

/** One part of the story the GM has ready (core/scenes.ts): what to read out, what's there, and what may happen. */
export const Scene = z.object({
  id: Id,
  title: z.string().min(1).max(200),
  /** Read out to the players. */
  read: z.string().max(5_000).default(""),
  /** For the GM: what's going on, and where it may lead. */
  notes: z.string().max(10_000).default(""),
  /** World entries, prepared fights and handouts it brings in. */
  entryIds: z.array(Id).max(50).default([]),
  encounterIds: z.array(Id).max(20).default([]),
  handoutIds: z.array(Id).max(50).default([]),
  done: z.boolean().default(false),
});
export type Scene = z.infer<typeof Scene>;

/** Something people say (core/rumours.ts). */
export const Rumour = z.object({
  id: Id,
  text: z.string().min(1).max(500),
  /** For the GM only: players are never told. */
  truth: z.enum(["true", "partly", "false"]).default("true"),
  date: WorldDate.optional(),
  /** The players have heard it. */
  told: z.boolean().default(false),
});
export type Rumour = z.infer<typeof Rumour>;

/** What someone in the world thinks of the party, from -10 to 10 (core/standing.ts). */
export const Standing = z.object({
  entryId: Id,
  score: z.number().int().min(-10).max(10).default(0),
  deeds: z
    .array(z.object({ id: Id, change: z.number().int().min(-20).max(20), why: z.string().max(300).default(""), date: WorldDate.optional() }))
    .max(200)
    .default([]),
});
export type Standing = z.infer<typeof Standing>;

/** Something for the players to find out, and what leads there (core/secrets.ts). */
export const Secret = z.object({
  id: Id,
  title: z.string().min(1).max(300),
  entryId: Id.optional(),
  /** The players worked it out. */
  solved: z.boolean().default(false),
  clues: z
    .array(z.object({ id: Id, text: z.string().min(1).max(1_000), entryId: Id.optional(), state: z.enum(["hidden", "found", "lost"]).default("hidden") }))
    .max(50)
    .default([]),
});
export type Secret = z.infer<typeof Secret>;

/** The party on the road (core/travel.ts). */
export const Journey = z.object({
  from: z.string().max(200).default(""),
  to: z.string().max(200).default(""),
  /** The world entry where they arrive. */
  toId: Id.optional(),
  days: z.number().int().min(1).max(1_000),
  /** Chance of something happening each day, out of 100, and the random table that says what. */
  chance: z.number().int().min(0).max(100).default(0),
  table: z.string().max(300).optional(),
  /** One for each day travelled. */
  log: z
    .array(
      z.object({
        date: WorldDate.optional(),
        weather: z.string().max(300).optional(),
        met: z
          .array(
            z.object({
              table: z.string().max(200),
              text: z.string().max(5_000),
              ref: z.string().max(300).optional(),
              quantity: z.number(),
              gp: z.number(),
              rolled: z.number().optional(),
            }),
          )
          .max(100)
          .optional(),
      }),
    )
    .max(1_000)
    .default([]),
});
export type Journey = z.infer<typeof Journey>;

/** Free days the GM gives the characters (core/downtime.ts). Shared; the results only once the days are over. */
export const Downtime = z.object({
  id: Id,
  days: z.number().int().min(1).max(10_000),
  start: WorldDate,
  activities: z.array(z.string().min(1).max(100)).max(40).default([]),
  done: z.boolean().default(false),
  results: z
    .array(z.object({ characterId: Id, text: z.string().max(2_000).default(""), gp: z.number().int().min(0).max(10_000_000).default(0) }))
    .max(100)
    .default([]),
});
export type Downtime = z.infer<typeof Downtime>;

/** Something that happens in a fight as a round begins (core/fightEvents.ts). */
export const FightEvent = z.object({
  id: Id,
  round: z.number().int().min(1).max(1_000),
  /** Again every so many rounds after that. */
  every: z.number().int().min(1).max(1_000).optional(),
  text: z.string().min(1).max(500),
});
export type FightEvent = z.infer<typeof FightEvent>;

/** Playing without a GM (core/oracle.ts): what was asked, what the dice said and what came of it. */
export const StoryLine = z.object({
  id: Id,
  at: z.string().max(40),
  kind: z.enum(["answer", "twist", "idea", "person", "scene", "fight", "villain", "note"]),
  text: z.string().max(2_000),
  /** The question an answer is to. */
  asked: z.string().max(300).optional(),
  answer: z.enum(["yesAnd", "yes", "yesBut", "noBut", "no", "noAnd"]).optional(),
});
export type StoryLine = z.infer<typeof StoryLine>;
export const Story = z.object({
  /** This campaign is played without a GM: its owner is a player too. */
  on: z.boolean().default(false),
  /** How likely the next question brings a twist, out of ten. */
  tension: z.number().int().min(1).max(10).default(1),
  lines: z.array(StoryLine).max(1_000).default([]),
});
export type Story = z.infer<typeof Story>;

export const LEDGER_KINDS = [
  // Deals
  "bought",
  "sold",
  "gave",
  // Changed outside any deal
  "coins",
  "items",
  "level",
  "xp",
  "abilities",
  "adjustments",
] as const;

/** Something that changed on a player's character: a deal, or an edit by hand (core/ledger.ts). */
export const LedgerEntry = z.object({
  id: z.string().min(1).max(200),
  at: z.string().max(40),
  characterId: Id,
  kind: z.enum(LEDGER_KINDS),
  ref: z.string().max(300).optional(),
  name: z.string().max(200).optional(),
  /** How many; below zero for items that went. */
  quantity: z.number().int().optional(),
  /** In copper: what was paid or received, or by how much the purse changed. */
  cp: z.number().int().optional(),
  /** What it costs this character on the shelf, in copper. */
  usualCp: z.number().int().min(0).optional(),
  /** Sales: how much of an item's price the buyer usually gives, in %. */
  share: z.number().int().min(0).max(100).optional(),
  /** The shop. */
  place: z.string().max(200).optional(),
  /** Who got it. */
  to: z.string().max(200).optional(),
  /** Level and experience: before and after. */
  from: z.number().optional(),
  now: z.number().optional(),
  /** The player took the sale back. */
  undone: z.boolean().optional(),
});
export type LedgerEntry = z.infer<typeof LedgerEntry>;
