import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { DEFAULT_GEN } from "./abilities";
import { Character, levelUp, newCharacter, setAbilityGen } from "./character";
import { currentHp, damage, heal, hitDice, longRest, resources, setTempHp, shortRest, spendHitDie, toggleSlot, useResource } from "./play";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const make = (cls: string, level: number) => {
  let c = setAbilityGen(newCharacter("P"), { ...DEFAULT_GEN, method: "manual", base: { str: 16, dex: 12, con: 14, int: 10, wis: 12, cha: 16 } });
  for (let i = 0; i < level; i++) c = levelUp(c, `srd-5-2:${cls}`, reg);
  return c;
};
const find = (c: ReturnType<typeof make>, name: string) => resources(c, reg).find((r) => r.name === name)!;

describe("resources", () => {
  it("come from class counters, ability modifiers and trait text", () => {
    expect(find(make("barbarian", 3), "Rage")).toMatchObject({ max: 3, recharge: "long", shortRestRegain: 1 });
    expect(find(make("bard", 1), "Bardic Inspiration")).toMatchObject({ max: 3, recharge: "long" });
    const dragonborn = { ...make("fighter", 5), speciesRef: "srd-5-2:dragonborn", speciesVariantId: "draconic-ancestor-red" };
    expect(resources(dragonborn, reg).filter((r) => r.name.startsWith("Breath Weapon"))).toHaveLength(1);
    expect(resources(dragonborn, reg).find((r) => r.name.startsWith("Breath Weapon"))).toMatchObject({ max: 3 });
  });
  it("short rest restores short resources and part of others; long rest restores all", () => {
    let c = make("barbarian", 3);
    const rage = find(c, "Rage").id;
    c = useResource(useResource(useResource(c, rage, 1, reg), rage, 1, reg), rage, 1, reg);
    expect(find(c, "Rage").used).toBe(3);
    c = shortRest(c, reg);
    expect(find(c, "Rage").used).toBe(2);
    c = longRest(c, reg);
    expect(find(c, "Rage").used).toBe(0);
    let f = make("fighter", 2);
    const surge = find(f, "Action Surge").id;
    f = shortRest(useResource(f, surge, 1, reg), reg);
    expect(find(f, "Action Surge").used).toBe(0);
  });
});

describe("hit points in play", () => {
  it("damage uses temp HP first; healing caps at max; long rest restores", () => {
    let c = make("fighter", 2); // 12 + 8 = 20
    c = setTempHp(c, 5);
    c = damage(c, 8, reg);
    expect(currentHp(c, reg)).toMatchObject({ current: 17, temp: 0 });
    c = heal(c, 50, reg);
    expect(currentHp(c, reg).current).toBe(20);
    c = longRest(damage(c, 10, reg), reg);
    expect(currentHp(c, reg).current).toBe(20);
  });
  it("hit dice heal roll + CON and come back on a long rest", () => {
    let c = damage(make("fighter", 2), 15, reg);
    c = spendHitDie(c, "srd-5-2:fighter", 4, reg);
    expect(currentHp(c, reg).current).toBe(5 + 4 + 2);
    expect(hitDice(c, reg)[0]).toMatchObject({ used: 1, max: 2 });
    expect(hitDice(longRest(c, reg), reg)[0].used).toBe(0);
  });
  it("slots can't go past their max", () => {
    let c = make("wizard", 1); // 2 first-level slots
    for (let i = 0; i < 5; i++) c = toggleSlot(c, 1, true, reg);
    expect(c.play.slotsUsed[0]).toBe(2);
  });
  it("spending a higher slot first leaves a character that still opens", () => {
    const c = toggleSlot(make("wizard", 5), 3, true, reg);
    expect(c.play.slotsUsed).toEqual([0, 0, 1]);
    expect(Character.safeParse(JSON.parse(JSON.stringify(c))).success).toBe(true);
    // Saved by an earlier version, with the gap.
    expect(Character.parse({ ...JSON.parse(JSON.stringify(c)), play: { slotsUsed: [null, null, 1] } }).play.slotsUsed).toEqual([0, 0, 1]);
  });
});

describe("the player's own limited uses", () => {
  it("show with the others, follow the ability or proficiency bonus, and come back on the right rest", () => {
    let c = make("fighter", 5);
    c = {
      ...c,
      custom: {
        ...c.custom,
        resources: [
          { name: "Lucky Coin", max: 2, recharge: "long" },
          { name: "Boon", max: "proficiency", recharge: "short" },
          { name: "Charm", max: { ability: "cha", min: 1 }, recharge: "none" },
        ],
      },
    };
    expect(find(c, "Lucky Coin")).toMatchObject({ id: "custom#Lucky Coin", max: 2, source: "Custom" });
    expect(find(c, "Boon").max).toBe(3);
    expect(find(c, "Charm").max).toBe(3);
    for (const name of ["Lucky Coin", "Boon", "Charm"]) c = useResource(c, find(c, name).id, 1, reg);
    c = shortRest(c, reg);
    expect([find(c, "Lucky Coin").used, find(c, "Boon").used, find(c, "Charm").used]).toEqual([1, 0, 1]);
    c = longRest(c, reg);
    expect(find(c, "Lucky Coin").used).toBe(0);
  });
});
