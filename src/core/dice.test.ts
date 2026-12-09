import { describe, expect, it } from "vitest";
import { formatFormula, parseDice, rollD20, rollFormula, type Roller } from "./dice";

/** Rolls the given values in order. */
const fixed = (...values: number[]): Roller => {
  let i = 0;
  return () => values[i++ % values.length];
};

describe("parseDice", () => {
  it("reads the first formula in damage text", () => {
    expect(parseDice("2d6+2 slashing")).toEqual({ terms: [{ count: 2, die: 6 }], modifier: 2 });
    expect(parseDice("1d8 bludgeoning")).toEqual({ terms: [{ count: 1, die: 8 }], modifier: 0 });
    expect(parseDice("d20")).toEqual({ terms: [{ count: 1, die: 20 }], modifier: 0 });
  });
  it("handles several dice, spaces and minus signs", () => {
    expect(parseDice("1d8 + 1d6 − 1")).toEqual({
      terms: [
        { count: 1, die: 8 },
        { count: 1, die: 6 },
      ],
      modifier: -1,
    });
  });
  it("returns nothing without dice, or for absurd dice", () => {
    expect(parseDice("5 piercing")).toBeUndefined();
    expect(parseDice("1000d6")).toBeUndefined();
  });
});

describe("rolling", () => {
  it("adds dice and modifier", () => {
    const r = rollFormula(parseDice("2d6+3")!, fixed(4, 5));
    expect(r.total).toBe(12);
    expect(r.dice.map((d) => d.value)).toEqual([4, 5]);
  });
  it("doubles the dice on a critical hit, not the modifier", () => {
    const r = rollFormula(parseDice("1d8+2")!, fixed(3, 6), true);
    expect(r.dice).toHaveLength(2);
    expect(r.total).toBe(11);
    expect(formatFormula(parseDice("1d8+2")!, true)).toBe("2d8 + 2");
  });
  it("keeps the higher d20 with advantage and the lower with disadvantage", () => {
    const adv = rollD20(5, "advantage", fixed(7, 15));
    expect(adv.natural).toBe(15);
    expect(adv.total).toBe(20);
    expect(adv.dice[0].dropped).toBe(true);
    const dis = rollD20(5, "disadvantage", fixed(7, 15));
    expect(dis.natural).toBe(7);
    expect(dis.dice[1].dropped).toBe(true);
    expect(rollD20(-1, "normal", fixed(20)).total).toBe(19);
  });
});
