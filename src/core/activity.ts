/**
 * What happened at the table: a short log on each character of what its player did in Play (spell
 * slots, limited uses, hit points, rests, rolls, conditions). Each event is data, not text, so whoever
 * reads it (the player, or the GM through the campaign) sees it in their own language, with names from
 * their own packs when the ref resolves. The log travels with the character, so a connected GM gets it.
 */
import { z } from "zod";
import { type Band, weave } from "./tapestry";

export const ActivityEvent = z.object({
  id: z.string().max(64),
  at: z.string(),
  kind: z.enum([
    "damage",
    "heal",
    "temp-hp",
    "slot",
    "pact-slot",
    "resource",
    "hit-die",
    "short-rest",
    "long-rest",
    "cast",
    "roll",
    "death-save",
    "condition",
    "exhaustion",
    "inspiration",
    "concentration",
  ]),
  /** Hit points, a roll total, or +1 / -1 for something used / given back. */
  amount: z.number().optional(),
  /** Spell slot level. */
  level: z.number().int().optional(),
  /** What remains afterwards (slots, uses, hit points). */
  left: z.number().int().optional(),
  /** The pack entry involved (spell, condition, class…), to show its name in the reader's packs. */
  ref: z.string().max(300).optional(),
  /** Its name as the player saw it, for readers without that entry. */
  name: z.string().max(200).optional(),
  /** Extra facts: how a spell was cast ("slot", "pact", "ritual", "free"), a die, a formula. */
  detail: z.string().max(300).optional(),
  on: z.boolean().optional(),
});
export type ActivityEvent = z.infer<typeof ActivityEvent>;
export type NewEvent = Omit<ActivityEvent, "id" | "at">;

/** How many events a character keeps (the newest). */
export const LOG_LIMIT = 60;

let counter = 0;
export function makeEvent(e: NewEvent): ActivityEvent {
  return { ...e, id: `${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 6)}`, at: new Date().toISOString() };
}

/** Adds events to a character's log, keeping the newest LOG_LIMIT, and sews them into its tapestry. */
export function withEvents<T extends { log: ActivityEvent[]; tapestry: Band[]; classes: { level: number }[] }>(c: T, events: NewEvent[]): T {
  if (!events.length) return c;
  const made = events.map(makeEvent);
  const level = c.classes.reduce((n, x) => n + x.level, 0);
  return { ...c, log: [...c.log, ...made].slice(-LOG_LIMIT), tapestry: weave(c.tapestry, made, level, c.log) };
}

interface PlayBits {
  deathSaves: { success: number; fail: number };
  conditions: string[];
  exhaustion: number;
  heroicInspiration: boolean;
  concentration?: string;
}

/**
 * Events for the simple switches in Play that have no dedicated action (death saves, conditions,
 * exhaustion, inspiration, concentration), found by comparing before and after. Hit points, slots,
 * uses and rests record their own events where they happen (core/play.ts).
 */
export function switchEvents(before: PlayBits, after: PlayBits, nameOf: (ref: string) => string | undefined): NewEvent[] {
  const out: NewEvent[] = [];
  for (const k of ["success", "fail"] as const) {
    if (after.deathSaves[k] > before.deathSaves[k]) out.push({ kind: "death-save", on: k === "success", amount: after.deathSaves[k] });
  }
  for (const ref of after.conditions.filter((x) => !before.conditions.includes(x))) out.push({ kind: "condition", on: true, ref, name: nameOf(ref) });
  for (const ref of before.conditions.filter((x) => !after.conditions.includes(x))) out.push({ kind: "condition", on: false, ref, name: nameOf(ref) });
  if (after.exhaustion !== before.exhaustion) out.push({ kind: "exhaustion", amount: after.exhaustion });
  if (after.heroicInspiration !== before.heroicInspiration) out.push({ kind: "inspiration", on: after.heroicInspiration });
  if (after.concentration !== before.concentration) {
    const ref = after.concentration ?? before.concentration;
    out.push({ kind: "concentration", on: !!after.concentration, ref, name: ref ? nameOf(ref) : undefined });
  }
  return out;
}

/** Events in `after` that `before` didn't have, oldest first. */
export function newEvents(before: ActivityEvent[], after: ActivityEvent[]): ActivityEvent[] {
  const seen = new Set(before.map((e) => e.id));
  return after.filter((e) => !seen.has(e.id));
}
