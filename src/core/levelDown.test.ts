import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { DEFAULT_GEN } from "./abilities";
import { chooseSubclass, levelOrder, levelUp, newCharacter, setAbilityGen, totalLevel } from "./character";
import { chooseFeat, featSlots, setFeatIncrease } from "./feats";
import { removeLevel } from "./levelDown";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const make = (cls: string, level: number) => {
  let c = setAbilityGen(newCharacter("F"), { ...DEFAULT_GEN, method: "manual", base: { str: 15, dex: 12, con: 14, int: 10, wis: 10, cha: 8 } });
  for (let i = 0; i < level; i++) c = levelUp(c, cls, reg);
  return c;
};

describe("removing a level", () => {
  it("takes away the newest level and keeps the rest", () => {
    let c = make("srd-5-2:fighter", 3);
    c = levelUp(c, "srd-5-2:wizard"); // no registry: skips the multiclass ability check
    expect(levelOrder(c)).toHaveLength(4);
    c = removeLevel(c, reg);
    expect(c.classes).toEqual([expect.objectContaining({ classRef: "srd-5-2:fighter", level: 3 })]);
    expect(levelOrder(c)).toEqual(["srd-5-2:fighter", "srd-5-2:fighter", "srd-5-2:fighter"]);
  });
  it("drops the feat of that level and recomputes ability scores", () => {
    let c = make("srd-5-2:fighter", 4);
    c = chooseFeat(c, featSlots(c, reg)[0], "srd-5-2:ability-score-improvement", reg);
    c = setFeatIncrease(c, featSlots(c, reg)[0], "con", 2);
    expect(c.abilityScores.con).toBe(16);
    c = removeLevel(c, reg);
    expect(c.feats).toEqual([]);
    expect(c.abilityScores.con).toBe(14);
    expect(totalLevel(c)).toBe(3);
  });
  it("removes the subclass when the class falls below its subclass level", () => {
    let c = make("srd-5-2:fighter", 3);
    c = chooseSubclass(c, "srd-5-2:fighter", "srd-5-2:champion", reg);
    c = removeLevel(c, reg);
    expect(c.classes[0].subclassRef).toBeUndefined();
  });
  it("drops that level's hit point roll and refuses to go below level 1", () => {
    let c = make("srd-5-2:fighter", 3);
    c = { ...c, hp: { ...c.hp, method: "rolled", rolls: { "srd-5-2:fighter": [7, 9] } } };
    c = removeLevel(c, reg);
    expect(c.hp.rolls["srd-5-2:fighter"]).toEqual([7]);
    c = removeLevel(c, reg);
    expect(() => removeLevel(c, reg)).toThrow(/at least one level/);
  });
});
