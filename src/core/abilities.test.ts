import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import {
  baseForMethod, DEFAULT_GEN, finalScores, pointBuySpent, pointBuyStepCost, validateBackgroundBonus, validateBase, type AbilityGen,
} from "./abilities";
import { abilityGenOf, levelUp, multiclassProblems, newCharacter, setAbilityGen, setBackground } from "./character";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const gen = (patch: Partial<AbilityGen>): AbilityGen => ({ ...DEFAULT_GEN, ...patch });

describe("point buy", () => {
  it("costs 27 for 15/15/15/8/8/8 and rejects overspending", () => {
    const base = { str: 15, dex: 15, con: 15, int: 8, wis: 8, cha: 8 };
    expect(pointBuySpent(base)).toBe(27);
    expect(validateBase(gen({ base }))).toEqual([]);
    expect(validateBase(gen({ base: { ...base, int: 9 } }))[0]).toMatch(/28 of 27/);
  });
  it("step costs rise at 13 and stop at 15", () => {
    const base = DEFAULT_GEN.base;
    expect(pointBuyStepCost({ ...base, str: 12 }, "str")).toBe(1);
    expect(pointBuyStepCost({ ...base, str: 13 }, "str")).toBe(2);
    expect(pointBuyStepCost({ ...base, str: 15 }, "str")).toBeNull();
  });
  it("rejects scores outside 8..15", () => {
    expect(validateBase(gen({ base: { ...DEFAULT_GEN.base, str: 16 } }))).toHaveLength(1);
  });
});

describe("standard array", () => {
  it("accepts a permutation, rejects duplicates", () => {
    const base = baseForMethod("standard-array", DEFAULT_GEN.base);
    expect(validateBase(gen({ method: "standard-array", base }))).toEqual([]);
    expect(validateBase(gen({ method: "standard-array", base: { ...base, dex: 15 } }))).toHaveLength(1);
  });
});

describe("background bonus (2024)", () => {
  const allowed = ["int", "wis", "cha"] as const;
  it("accepts +2/+1 and +1/+1/+1 on listed abilities", () => {
    expect(validateBackgroundBonus(gen({ backgroundBonus: { cha: 2, wis: 1 } }), [...allowed])).toEqual([]);
    expect(validateBackgroundBonus(gen({ backgroundBonus: { int: 1, wis: 1, cha: 1 } }), [...allowed])).toEqual([]);
  });
  it("rejects wrong patterns, unlisted abilities and scores over 20", () => {
    expect(validateBackgroundBonus(gen({ backgroundBonus: { cha: 2, wis: 2 } }), [...allowed])).not.toEqual([]);
    expect(validateBackgroundBonus(gen({ backgroundBonus: { str: 2, cha: 1 } }), [...allowed])).not.toEqual([]);
    const high = gen({ method: "manual", base: { ...DEFAULT_GEN.base, cha: 19 }, backgroundBonus: { cha: 2, wis: 1 } });
    expect(validateBackgroundBonus(high, [...allowed]).join()).toMatch(/above 20/);
  });
  it("final scores add bonuses; changing background clears them", () => {
    let c = newCharacter("x");
    c = setAbilityGen(c, gen({ base: { ...DEFAULT_GEN.base, cha: 15 }, backgroundBonus: { cha: 2, wis: 1 } }));
    expect(c.abilityScores.cha).toBe(17);
    expect(finalScores(abilityGenOf(c)).wis).toBe(9);
    c = setBackground(c, "srd-5-2:sage");
    expect(c.abilityGen?.backgroundBonus).toEqual({});
    expect(c.abilityScores.cha).toBe(15);
  });
});

describe("multiclassing", () => {
  it("needs the minimums of both classes; Fighter accepts STR or DEX", () => {
    let c = setAbilityGen(newCharacter("x"), gen({ method: "manual", base: { str: 8, dex: 14, con: 10, int: 10, wis: 10, cha: 13 } }));
    c = levelUp(c, "srd-5-2:bard", reg);
    expect(multiclassProblems(c, "srd-5-2:fighter", reg)).toEqual([]);
    expect(multiclassProblems(c, "srd-5-2:wizard", reg).join()).toMatch(/Wizard needs Intelligence 13/);
    expect(() => levelUp(c, "srd-5-2:wizard", reg)).toThrow();
  });
  it("old characters without abilityGen become manual", () => {
    const { abilityGen: _drop, ...old } = newCharacter("old");
    void _drop;
    expect(abilityGenOf({ ...old, abilityScores: { str: 16, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } }).method).toBe("manual");
  });
});
