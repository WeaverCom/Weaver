/**
 * Ability score generation (2024 rules):
 * - Point buy: 27 points, every score 8..15 before bonuses.
 * - Standard array: 15, 14, 13, 12, 10, 8, each used once.
 * - Manual: any 3..18 (rolled or set by the GM).
 * Then the background raises scores from its three listed abilities:
 * +2 to one and +1 to another, or +1 to all three. No score can go above 20.
 */
import { z } from "zod";
import { Ability, type AbilityBonuses } from "./schema";
import { t } from "../i18n";

export const ABILITIES: Ability[] = ["str", "dex", "con", "int", "wis", "cha"];
export const ABILITY_NAMES: Record<Ability, string> = {
  str: "Strength",
  dex: "Dexterity",
  con: "Constitution",
  int: "Intelligence",
  wis: "Wisdom",
  cha: "Charisma",
};

export const POINT_BUY_BUDGET = 27;
export const POINT_BUY_COST: Record<number, number> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;
export const MAX_SCORE_AFTER_BONUS = 20;

export const AbilityMethod = z.enum(["point-buy", "standard-array", "manual"]);
export type AbilityMethod = z.infer<typeof AbilityMethod>;

export const AbilityGen = z.object({
  method: AbilityMethod,
  base: z.record(Ability, z.number().int().min(1).max(30)),
  /** Bonus points from the background, e.g. { cha: 2, dex: 1 }. */
  backgroundBonus: z.partialRecord(Ability, z.number().int().min(1).max(2)).default({}),
  /** 2014 rules: the species/subrace increases applied (fixed ones plus the player's chosen ones). */
  speciesBonus: z.partialRecord(Ability, z.number().int().min(-4).max(4)).default({}),
});
export type AbilityGen = z.infer<typeof AbilityGen>;
export type Scores = Record<Ability, number>;

export const DEFAULT_GEN: AbilityGen = {
  method: "point-buy",
  base: { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 },
  backgroundBonus: {},
  speciesBonus: {},
};

export function pointBuySpent(base: Scores): number {
  return ABILITIES.reduce((n, a) => n + (POINT_BUY_COST[base[a]] ?? Infinity), 0);
}

/** Cost to raise `a` by one point, or null if not allowed. */
export function pointBuyStepCost(base: Scores, a: Ability): number | null {
  const next = POINT_BUY_COST[base[a] + 1];
  return next === undefined ? null : next - POINT_BUY_COST[base[a]];
}

export function validateBase(gen: AbilityGen): string[] {
  const errors: string[] = [];
  const values = ABILITIES.map((a) => gen.base[a]);
  if (gen.method === "point-buy") {
    if (values.some((v) => POINT_BUY_COST[v] === undefined)) errors.push(t("Point buy scores must be between 8 and 15."));
    else if (pointBuySpent(gen.base) > POINT_BUY_BUDGET) errors.push(t("Point buy spends {spent} of {budget} points.", { spent: pointBuySpent(gen.base), budget: POINT_BUY_BUDGET }));
  } else if (gen.method === "standard-array") {
    const sorted = [...values].sort((x, y) => y - x);
    if (sorted.some((v, i) => v !== STANDARD_ARRAY[i])) errors.push(t("Use each standard array value (15, 14, 13, 12, 10, 8) exactly once."));
  } else if (values.some((v) => v < 3 || v > 18)) {
    errors.push(t("Manual scores must be between 3 and 18 before bonuses."));
  }
  return errors;
}

/** `allowed` = the background's three abilities. Empty means no background chosen yet. */
export function validateBackgroundBonus(gen: AbilityGen, allowed: Ability[]): string[] {
  const entries = Object.entries(gen.backgroundBonus) as [Ability, number][];
  if (entries.length === 0) return allowed.length ? [t("Add your background's increases: +2 and +1, or +1 to all three.")] : [];
  const errors: string[] = [];
  if (entries.some(([a]) => !allowed.includes(a))) errors.push(t("Background bonuses must go to the background's abilities."));
  const pattern = entries
    .map(([, v]) => v)
    .sort()
    .join(",");
  if (pattern !== "1,2" && pattern !== "1,1,1") errors.push(t("Background bonus must be +2/+1 or +1/+1/+1."));
  for (const [a, v] of entries) if (gen.base[a] + v > MAX_SCORE_AFTER_BONUS) errors.push(t("{ability} can't go above {max}.", { ability: t(ABILITY_NAMES[a]), max: MAX_SCORE_AFTER_BONUS }));
  return errors;
}

export function finalScores(gen: AbilityGen): Scores {
  return Object.fromEntries(ABILITIES.map((a) => [a, gen.base[a] + (gen.backgroundBonus[a] ?? 0) + (gen.speciesBonus?.[a] ?? 0)])) as Scores;
}

/** Combines a species' and its variant's increases (2014): fixed values add up, choices are collected. */
export function speciesBonusRules(list: (AbilityBonuses | undefined)[]) {
  const fixed: Partial<Record<Ability, number>> = {};
  const choices: NonNullable<AbilityBonuses["choose"]>[] = [];
  for (const b of list) {
    if (!b) continue;
    for (const [a, v] of Object.entries(b.fixed) as [Ability, number][]) fixed[a] = (fixed[a] ?? 0) + v;
    if (b.choose) choices.push(b.choose);
  }
  return { fixed, choices };
}

/** The fixed part of species increases, applied automatically when the species changes. */
export const fixedSpeciesBonus = (list: (AbilityBonuses | undefined)[]) => ({ ...speciesBonusRules(list).fixed });

/** Species increases for a ready-made character: the fixed ones, and each choice on the best scores left. */
export function bestSpeciesBonus(base: Scores, list: (AbilityBonuses | undefined)[]): AbilityGen["speciesBonus"] {
  const { fixed, choices } = speciesBonusRules(list);
  const out = { ...fixed };
  const choice = choices[0];
  const open = (choice?.from ?? []).filter((a) => !fixed[a]).sort((a, b) => base[b] - base[a]);
  for (const a of open.slice(0, choice?.count ?? 0)) out[a] = choice!.amount;
  return out;
}

/** Checks the chosen species increases: fixed ones present, plus the chosen ones fitting the choice rules. */
export function validateSpeciesBonus(gen: AbilityGen, list: (AbilityBonuses | undefined)[]): string[] {
  const { fixed, choices } = speciesBonusRules(list);
  const extra: Partial<Record<Ability, number>> = {};
  for (const a of ABILITIES) {
    const diff = (gen.speciesBonus?.[a] ?? 0) - (fixed[a] ?? 0);
    if (diff < 0) return [t("Your species gives {ability} +{n}.", { ability: t(ABILITY_NAMES[a]), n: fixed[a] ?? 0 })];
    if (diff > 0) extra[a] = diff;
  }
  const choice = choices[0];
  const picked = Object.entries(extra) as [Ability, number][];
  if (!choice) return picked.length ? [t("Your species has no ability increases to choose.")] : [];
  const errors: string[] = [];
  if (picked.some(([a]) => !choice.from.includes(a))) errors.push(t("Species increases can go to: {abilities}.", { abilities: choice.from.map((a) => t(ABILITY_NAMES[a])).join(", ") }));
  if (picked.some(([, v]) => v !== choice.amount)) errors.push(t("Each chosen species increase is +{n}.", { n: choice.amount }));
  if (picked.length !== choice.count && !errors.length) errors.push(t("Choose {count} abilities for your species increase ({n} chosen).", { count: choice.count, n: picked.length }));
  return errors;
}

/** Base scores used when switching method, so the user starts from a valid state. */
export function baseForMethod(method: AbilityMethod, current: Scores): Scores {
  if (method === "point-buy") return { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 };
  if (method === "standard-array") return { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };
  return { ...current };
}

/** Base + background + feat increases. Feat caps (20, or 30 for epic boons) are checked in feats.ts. */
export function scoresWithFeats(gen: AbilityGen, feats: { increases: Partial<Record<Ability, number>> }[] = []): Scores {
  const scores = finalScores(gen);
  for (const f of feats) for (const [a, v] of Object.entries(f.increases) as [Ability, number][]) scores[a] = Math.min(30, scores[a] + v);
  return scores;
}
