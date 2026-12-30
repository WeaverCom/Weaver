/**
 * Rolling for a homebrew system: the three kinds a system can declare, with optional exploding dice,
 * advantage, and result bands ("10 or more: Success"). Takes the die roller as a parameter, so tests
 * (and, one day, other dice) can supply their own.
 */
import type { z } from "zod";
import { leftOut, parseDice } from "./dice";

import type { RollOption, RollOutcome, TrackChange } from "./schema";

export type Roller = (faces: number) => number;

export interface ResolvedRoll {
  id: string;
  name: string;
  mode: "sum" | "pool" | "under" | "best" | "action" | "versus";
  dice: string;
  bonus: number;
  /** Pool: how many dice, their faces, and the lowest face that counts. */
  pool?: { count: number; die: number; successAt: number; onesCancel?: boolean };
  /** Under: the number to roll at or below. */
  target?: number;
  /** Best: how many dice, their faces, and whether the highest or lowest counts. A count of 0 or less (with zeroRule) rolls two and keeps the lowest. */
  best?: { count: number; die: number; keep: "highest" | "lowest"; zeroRule: boolean };
  /** Versus: the challenge dice, the most the score counts for, and the number that makes your own die worth nothing. */
  versus?: { count: number; die: number; cap?: number; void?: number };
  /** Ask the player for a difficulty each time. */
  askTarget?: boolean;
  explode: boolean;
  advantage: "none" | "choose";
  outcomes: Outcome[];
}

type Option = z.infer<typeof RollOption>;
/** A result band, with only what it says filled in. */
export type Outcome = Pick<z.infer<typeof RollOutcome>, "min" | "max" | "label" | "description" | "choose" | "next" | "ends"> & { changes?: TrackChange[]; options?: Option[] };

export interface RollReport {
  /** Every die rolled, in order (exploded dice are listed after the one that exploded). */
  dice: number[];
  /** Sum: the total with the bonus. Pool: the successes. Under: the dice total. */
  total: number;
  /** The number the bands are matched against (sum: total; pool: successes; under: margin). */
  value: number;
  success?: boolean;
  outcome?: Omit<Outcome, "min" | "max">;
  /** One line saying how it came out. */
  text: string;
  /** Versus: the challenge dice, and whether they all show the same number. */
  against?: number[];
  match?: boolean;
  /** The die that counted, for "best" rolls. */
  kept?: number;
  /** A difficulty was given: whether the total met it, and the number. */
  dc?: number;
  passed?: boolean;
  /** With advantage: the other attempt that wasn't kept. */
  other?: { dice: number[]; total: number };
}

const MAX_EXPLOSIONS = 12;

function rollOne(faces: number, roller: Roller, explode: boolean): number[] {
  const out = [roller(faces)];
  for (let n = 0; explode && out[out.length - 1] === faces && faces > 1 && n < MAX_EXPLOSIONS; n++) out.push(roller(faces));
  return out;
}

function once(r: ResolvedRoll, roller: Roller): Omit<RollReport, "outcome" | "text" | "other"> & { sum: number } {
  if (r.mode === "pool" && r.pool) {
    const dice = Array.from({ length: Math.max(0, Math.min(r.pool.count, 100)) }, () => rollOne(r.pool!.die, roller, r.explode)).flat();
    const ones = r.pool.onesCancel ? dice.filter((d) => d === 1).length : 0;
    const successes = Math.max(0, dice.filter((d) => d >= r.pool!.successAt).length - ones);
    return { dice, total: successes, value: successes, success: successes > 0, sum: successes };
  }
  if (r.mode === "best" && r.best) {
    const zero = r.best.zeroRule && r.best.count <= 0;
    const n = zero ? 2 : Math.max(1, Math.min(r.best.count, 50));
    const rolled = Array.from({ length: n }, () => roller(r.best!.die));
    const keepLow = zero || r.best.keep === "lowest";
    const kept = keepLow ? Math.min(...rolled) : Math.max(...rolled);
    const total = kept + r.bonus;
    return { dice: rolled, total, value: total, sum: total, kept };
  }
  const f = r.mode === "versus" && !r.dice.trim() ? undefined : parseDice(r.dice);
  const dice: number[] = [];
  let sum = 0;
  for (const term of f?.terms ?? []) {
    const sign = term.count < 0 ? -1 : 1;
    // An exploding die counts as one die with everything it rolled, so it's kept or dropped whole.
    const rolled = Array.from({ length: Math.abs(term.count) }, () => rollOne(term.die, roller, r.explode));
    const totals = rolled.map((d) => d.reduce((a, b) => a + b, 0));
    const dropped = new Set(term.keep ? leftOut(totals, term.keep) : []);
    rolled.forEach((d, i) => {
      if (dropped.has(i)) return;
      dice.push(...d);
      sum += sign * totals[i];
    });
  }
  sum += f?.modifier ?? 0;
  if (r.mode === "under") {
    const target = r.target ?? 0;
    return { dice, total: sum, value: target - sum, success: sum <= target, sum };
  }
  if (r.mode === "versus" && r.versus) {
    const v = r.versus;
    if (v.void !== undefined && dice.length === 1 && dice[0] === v.void) sum = 0;
    const score = Math.min(v.cap ?? Number.POSITIVE_INFINITY, sum + r.bonus);
    const against = Array.from({ length: v.count }, () => roller(v.die));
    const beaten = against.filter((d) => score > d).length;
    return { dice, total: score, value: beaten, success: beaten > 0, sum: score, against, match: v.count > 1 && against.every((d) => d === against[0]) };
  }
  const total = sum + r.bonus;
  return { dice, total, value: total, sum: total };
}

/** What a value means: its band without its limits. */
export function outcomeOf(r: ResolvedRoll, value: number): RollReport["outcome"] {
  const band = r.outcomes.find((o) => (o.min === undefined || value >= o.min) && (o.max === undefined || value <= o.max));
  if (!band) return undefined;
  const { min: _min, max: _max, ...rest } = band;
  return rest;
}

/** Rolls it. `advantage` rolls twice and keeps the better (or worse) of the two. */
export function performRoll(r: ResolvedRoll, roller: Roller, advantage?: "advantage" | "disadvantage", dc?: number): RollReport {
  // No dice: it happens.
  if (r.mode === "action") return { dice: [], total: 0, value: 0, success: true, text: r.name };
  const first = once(r, roller);
  let kept = first;
  let other: RollReport["other"];
  if (advantage && r.advantage === "choose") {
    const second = once(r, roller);
    // For "under", a lower dice total is better; otherwise a higher value is.
    const better = (a: typeof first, b: typeof first) => (r.mode === "under" ? a.sum <= b.sum : a.value >= b.value);
    const takeFirst = advantage === "advantage" ? better(first, second) : better(second, first);
    kept = takeFirst ? first : second;
    const dropped = takeFirst ? second : first;
    other = { dice: dropped.dice, total: dropped.total };
  }
  const outcome = outcomeOf(r, kept.value);
  const passed = dc !== undefined && r.mode !== "under" && r.mode !== "pool" && r.mode !== "versus" ? kept.value >= dc : undefined;
  const base =
    r.mode === "best"
      ? `${kept.dice.join(", ")} → ${(kept as { kept?: number }).kept}${r.bonus ? ` ${r.bonus >= 0 ? "+" : "−"} ${Math.abs(r.bonus)}` : ""} = ${kept.total}`
      : r.mode === "pool"
        ? `${kept.total} ${kept.total === 1 ? "success" : "successes"} (${kept.dice.join(", ")})`
        : r.mode === "under"
          ? `${kept.dice.join(" + ")} = ${kept.total} against ${r.target ?? 0}: ${kept.success ? "success" : "failure"}`
          : r.mode === "versus"
            ? versusText(kept.dice, r.bonus, kept.total, kept.against ?? [])
            : `${kept.dice.join(" + ")}${r.bonus ? ` ${r.bonus >= 0 ? "+" : "−"} ${Math.abs(r.bonus)}` : ""} = ${kept.total}`;
  const { sum: _sum, ...report } = kept;
  void _sum;
  const dcText = passed === undefined ? "" : ` (${dc}: ${passed ? "met" : "missed"})`;
  return { ...report, ...(outcome ? { outcome } : {}), ...(passed !== undefined ? { dc, passed } : {}), text: `${outcome ? `${base}: ${outcome.label}` : base}${dcText}`, ...(other ? { other } : {}) };
}

/** "4 + 2 = 6 against 3, 8": your dice, what's added, and the dice to beat. */
function versusText(dice: number[], bonus: number, total: number, against: number[]): string {
  const own = dice.length ? `${dice.join(" + ")}${bonus ? ` ${bonus >= 0 ? "+" : "−"} ${Math.abs(bonus)}` : ""} = ${total}` : String(total);
  return `${own} against ${against.join(", ")}`;
}
