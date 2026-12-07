/**
 * Dice: reading dice notation ("2d6+3", "1d8 + 1d6 - 1") and rolling it. Randomness is passed in, so
 * rolls are testable; the app uses a fair crypto roll (src/ui/dice.ts).
 */
export type Roller = (die: number) => number;

export interface DiceTerm {
  count: number;
  die: number;
}
export interface DiceFormula {
  terms: DiceTerm[];
  modifier: number;
}

/** The first dice formula in a piece of text ("2d6+2 slashing" -> 2d6 + 2). Undefined when there are no dice. */
export function parseDice(text: string): DiceFormula | undefined {
  const m = /(\d*d\d+(?:\s*[+-]\s*(?:\d*d\d+|\d+))*)/i.exec(text.replace(/−/g, "-"));
  if (!m) return undefined;
  const terms: DiceTerm[] = [];
  let modifier = 0;
  for (const part of m[1].replace(/\s+/g, "").match(/[+-]?[^+-]+/g) ?? []) {
    const sign = part.startsWith("-") ? -1 : 1;
    const body = part.replace(/^[+-]/, "");
    const d = /^(\d*)d(\d+)$/i.exec(body);
    if (d) {
      const count = Number(d[1] || 1);
      const die = Number(d[2]);
      if (count < 1 || count > 100 || die < 1 || die > 1000) return undefined;
      terms.push({ count: count * sign, die });
    } else modifier += sign * Number(body);
  }
  return terms.length ? { terms, modifier } : undefined;
}

export interface DieResult {
  die: number;
  value: number;
  /** Rolled but not counted (the lower d20 with advantage, the higher with disadvantage). */
  dropped?: boolean;
  /** Subtracted ("1d6 - 1d4"). */
  negative?: boolean;
}

export interface RollResult {
  dice: DieResult[];
  modifier: number;
  total: number;
}

/** Rolls a formula. `critical` doubles the number of dice (a critical hit's damage). */
export function rollFormula(f: DiceFormula, roll: Roller, critical = false): RollResult {
  const dice: DieResult[] = [];
  for (const t of f.terms) {
    const n = Math.abs(t.count) * (critical ? 2 : 1);
    for (let i = 0; i < n; i++) dice.push({ die: t.die, value: roll(t.die), ...(t.count < 0 ? { negative: true } : {}) });
  }
  const total = dice.reduce((s, d) => s + (d.negative ? -d.value : d.value), 0) + f.modifier;
  return { dice, modifier: f.modifier, total };
}

export type D20Mode = "normal" | "advantage" | "disadvantage";

export interface D20Result extends RollResult {
  /** The d20 that counts. */
  natural: number;
  mode: D20Mode;
}

/** A D20 Test (attack roll, ability check, saving throw): one d20, or two keeping the higher/lower. */
export function rollD20(bonus: number, mode: D20Mode, roll: Roller): D20Result {
  const a = roll(20);
  if (mode === "normal") return { dice: [{ die: 20, value: a }], modifier: bonus, total: a + bonus, natural: a, mode };
  const b = roll(20);
  const keepFirst = mode === "advantage" ? a >= b : a <= b;
  const natural = keepFirst ? a : b;
  return {
    dice: [
      { die: 20, value: a, ...(keepFirst ? {} : { dropped: true }) },
      { die: 20, value: b, ...(keepFirst ? { dropped: true } : {}) },
    ],
    modifier: bonus,
    total: natural + bonus,
    natural,
    mode,
  };
}

/** "2d6 + 3" for showing a formula. */
export function formatFormula(f: DiceFormula, critical = false): string {
  const parts = f.terms.map((t, i) => `${t.count < 0 ? "- " : i ? "+ " : ""}${Math.abs(t.count) * (critical ? 2 : 1)}d${t.die}`);
  if (f.modifier) parts.push(`${f.modifier < 0 ? "-" : "+"} ${Math.abs(f.modifier)}`);
  return parts.join(" ");
}
