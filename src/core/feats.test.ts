import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { DEFAULT_GEN } from "./abilities";
import { chooseOptionalFeature, levelUp, newCharacter, optionalFeatureSlots, setAbilityGen } from "./character";
import { chooseFeat, featIncreaseProblems, featOptions, featSlots, removeFeat, setFeatIncrease } from "./feats";
import { hitPoints } from "./hp";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const make = (cls: string, level: number, base = { str: 15, dex: 12, con: 14, int: 10, wis: 10, cha: 8 }) => {
  let c = setAbilityGen(newCharacter("F"), { ...DEFAULT_GEN, method: "manual", base });
  for (let i = 0; i < level; i++) c = levelUp(c, cls, reg);
  return c;
};

describe("feat slots", () => {
  it("fighter 6 has two ASI slots, wizard 6 has one; epic boon at 19", () => {
    expect(featSlots(make("srd-5-2:fighter", 6), reg).map((s) => s.level)).toEqual([4, 6]);
    expect(featSlots(make("srd-5-2:wizard", 6), reg).map((s) => s.level)).toEqual([4]);
    expect(featSlots(make("srd-5-2:wizard", 19), reg).at(-1)).toMatchObject({ level: 19, type: "epic-boon" });
  });
});

describe("choosing feats", () => {
  it("Ability Score Improvement: +2 to one ability updates scores, HP via Con, and validates", () => {
    let c = make("srd-5-2:fighter", 4);
    const hpBefore = hitPoints(c, reg).max;
    let slot = featSlots(c, reg)[0];
    c = chooseFeat(c, slot, "srd-5-2:ability-score-improvement", reg);
    slot = featSlots(c, reg)[0];
    expect(featIncreaseProblems(c, slot, reg)).toEqual(["Assign 2 points (0 assigned)."]);
    c = setFeatIncrease(c, slot, "con", 2);
    slot = featSlots(c, reg)[0];
    expect(c.abilityScores.con).toBe(16);
    expect(featIncreaseProblems(c, slot, reg)).toEqual([]);
    expect(hitPoints(c, reg).max).toBe(hpBefore + 4); // Con mod +2 -> +3 over 4 levels
    c = removeFeat(c, slot);
    expect(c.abilityScores.con).toBe(14);
  });

  it("caps scores at 20 for general feats", () => {
    let c = make("srd-5-2:fighter", 4, { str: 19, dex: 12, con: 14, int: 10, wis: 10, cha: 8 });
    let slot = featSlots(c, reg)[0];
    c = chooseFeat(c, slot, "srd-5-2:ability-score-improvement", reg);
    slot = featSlots(c, reg)[0];
    c = setFeatIncrease(c, slot, "str", 2);
    expect(featIncreaseProblems(c, featSlots(c, reg)[0], reg).join()).toMatch(/Strength can't go above 20/);
  });

  it("Grappler needs STR or DEX 13; fighting-style feats need the Fighting Style feature", () => {
    const weak = make("srd-5-2:wizard", 4, { str: 8, dex: 12, con: 14, int: 15, wis: 10, cha: 8 });
    const opts = featOptions(weak, featSlots(weak, reg)[0], reg);
    expect(opts.find((o) => o.feat.id === "grappler")?.blockers).toEqual(["Strength 13 or Dexterity 13"]);
    expect(opts.find((o) => o.feat.id === "archery")?.blockers).toEqual(["Fighting Style feature"]);
    const fighter = make("srd-5-2:fighter", 4);
    expect(featOptions(fighter, featSlots(fighter, reg)[0], reg).find((o) => o.feat.id === "archery")?.blockers).toEqual([]);
  });

  it("a fighting style already taken in the Fighting Style slot can't be taken again as a feat", () => {
    let c = make("srd-5-2:fighter", 4);
    c = chooseOptionalFeature(c, optionalFeatureSlots(c, reg)[0], "srd-5-2:archery");
    expect(featOptions(c, featSlots(c, reg)[0], reg).find((o) => o.feat.id === "archery")?.blockers).toEqual(["Already taken"]);
  });

  it("epic boon slot offers boons (cap 30) plus general feats; ASI repeatable across slots", () => {
    let c = make("srd-5-2:wizard", 19, { str: 8, dex: 12, con: 14, int: 15, wis: 10, cha: 8 });
    const slots = featSlots(c, reg);
    const boonOpts = featOptions(c, slots.at(-1)!, reg)
      .filter((o) => !o.blockers.length)
      .map((o) => o.feat.id);
    expect(boonOpts).toEqual(expect.arrayContaining(["boon-of-fate", "boon-of-spell-recall", "ability-score-improvement"]));
    expect(featOptions(c, slots[0], reg).some((o) => o.feat.id === "boon-of-fate")).toBe(false);
    c = chooseFeat(c, slots[0], "srd-5-2:ability-score-improvement", reg);
    expect(() => chooseFeat(c, featSlots(c, reg)[1], "srd-5-2:ability-score-improvement", reg)).not.toThrow();
  });
});
