/**
 * The tapestry: a character's story as a strip of cloth, one band for each time they were played. The log of what
 * happened (activity.ts) keeps only the newest events; here each session leaves a few counts, so the cloth can grow
 * for years. How a band looks is worked out from them when it's drawn (ui/share/tapestryChart.ts).
 */
import { z } from "zod";
import type { ActivityEvent } from "./activity";

const count = z.number().int().min(0).default(0);
/** One session: from its first event to its last, and what happened between them. */
export const Band = z.object({
  from: z.string().max(40),
  to: z.string().max(40),
  /** Their level then, 0 when unknown. */
  level: count,
  hurt: count,
  healed: count,
  /** Times they dropped to 0 hit points. */
  falls: count,
  casts: count,
  rolls: count,
  /** Natural 20s and natural 1s. */
  best: count,
  worst: count,
  rests: count,
});
export type Band = z.infer<typeof Band>;

/** The newest are kept: a session a week for almost ten years. */
export const BANDS = 500;
/** Played again after this long, it's another session: an evening may go past midnight. */
const APART = 6 * 3_600_000;

type Told = Pick<ActivityEvent, "at" | "kind" | "amount" | "left" | "detail">;
const natural = (e: Told) => Number(/^d20 (\d+)/.exec(e.detail ?? "")?.[1]);

/** The cloth with these events sewn in. `earlier`: the events before them, to know whether they were already down. */
export function weave(cloth: Band[], events: Told[], level: number, earlier: Told[] = []): Band[] {
  if (!events.length) return cloth;
  const out = [...cloth];
  const hp = [...earlier].reverse().find((e) => e.kind === "damage" || e.kind === "heal" || e.kind === "long-rest");
  let down = hp?.kind === "damage" && hp.left === 0;
  for (const e of events) {
    const now = Date.parse(e.at);
    if (Number.isNaN(now)) continue;
    const last = out.at(-1);
    const same = last && Math.abs(now - Date.parse(last.to)) < APART;
    const b: Band = same ? { ...last, to: e.at, level: Math.max(last.level, level) } : { from: e.at, to: e.at, level, hurt: 0, healed: 0, falls: 0, casts: 0, rolls: 0, best: 0, worst: 0, rests: 0 };
    const amount = Math.max(0, Math.round(e.amount ?? 0));
    if (e.kind === "damage") {
      b.hurt += amount;
      if (e.left === 0 && !down) b.falls++;
      down = e.left === 0;
    } else if (e.kind === "heal") {
      b.healed += amount;
      down = false;
    } else if (e.kind === "cast") b.casts++;
    else if (e.kind === "short-rest" || e.kind === "long-rest") {
      b.rests++;
      if (e.kind === "long-rest") down = false;
    } else if (e.kind === "roll") {
      b.rolls++;
      if (natural(e) === 20) b.best++;
      if (natural(e) === 1) b.worst++;
    }
    if (same) out[out.length - 1] = b;
    else out.push(b);
  }
  return out.slice(-BANDS);
}

export type Motif = "battle" | "magic" | "dice" | "rest" | "quiet";
/** What a session was mostly about. Damage weighs by level: ten points are a battle at level 1 and a scratch at 15. */
export function motifOf(b: Band): Motif {
  const weights: [Motif, number][] = [
    ["battle", b.hurt / (2 + b.level) + b.falls * 3],
    ["magic", b.casts * 2],
    ["dice", b.rolls * 0.6],
    ["rest", b.rests * 1.5 + b.healed / (4 + 2 * b.level)],
  ];
  const [motif, weight] = weights.reduce((a, x) => (x[1] > a[1] ? x : a));
  return weight > 0 ? motif : "quiet";
}

export const total = (cloth: Band[], what: "falls" | "best" | "worst" | "casts") => cloth.reduce((n, b) => n + b[what], 0);
