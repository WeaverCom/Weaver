/** What players do on the battle map, as saved: on their character (Character.battle) and, shared, on the fight (Combat.areas). See core/battle.ts. */
import { z } from "zod";

const Id = z.string().min(1).max(100);
const Coord = z.number().min(0).max(100);

/** A spell's shape on the ground. Places are in % of the picture, sizes in % of its width. */
export const BattleArea = z.object({
  id: Id,
  /** The fighter whose player laid it. */
  who: Id,
  /** The world entry with the map it lies on. */
  mapId: z.string().max(200),
  shape: z.enum(["circle", "cone", "line", "square"]),
  /** The middle of a circle or a square; where a cone or a line starts. */
  x: Coord,
  y: Coord,
  /** A circle's radius, a square's side, how far a cone or a line reaches. */
  size: z.number().min(0.1).max(100),
  /** How wide a line is. */
  wide: z.number().min(0.1).max(100).default(1),
  /** Where a cone or a line points, in degrees clockwise from the right. */
  angle: z.number().min(-360).max(360).default(0),
  /** "Fireball". */
  name: z.string().max(120).default(""),
});
export type BattleArea = z.infer<typeof BattleArea>;

/** Damage (or healing) a player says they did, for the GM to accept. */
export const Hit = z.object({
  id: Id,
  at: z.string().max(40),
  /** The player's own fighter, and who it hit (Combatant ids). */
  who: Id,
  to: z.array(Id).min(1).max(50),
  amount: z.number().int().min(1).max(100_000),
  heals: z.boolean().default(false),
  /** What did it ("Fire Bolt"). */
  what: z.string().max(200).default(""),
});
export type Hit = z.infer<typeof Hit>;

export const CharacterBattle = z.object({
  /** Where its player last moved its token. */
  move: z.object({ who: Id, x: Coord, y: Coord, at: z.string().max(40) }).optional(),
  area: BattleArea.optional(),
  hits: z.array(Hit).max(20).default([]),
});
