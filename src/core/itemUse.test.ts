import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import srd2014 from "../../packs/srd-5-1/pack.json";
import { DEFAULT_GEN } from "./abilities";
import { levelUp, newCharacter, setAbilityGen, type Character } from "./character";
import { formatFormula } from "./dice";
import { isUsedUp, itemUse, spendItem } from "./itemUse";
import { currentHp, damage, longRest, setPlay, shortRest } from "./play";
import { ContentRegistry } from "./registry";
import { resistances } from "./resistances";
import { Pack } from "./schema";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const old = ContentRegistry.from([Pack.parse(srd2014)]);

const entry = (name: string, r = reg, more = {}) => {
  const def = r.all("item").find((x) => x.name === name);
  return { id: "e", ...(def ? { ref: def.ref } : {}), name: def ? "" : name, quantity: 2, equipped: false, attuned: false, notes: "", modifiers: [], ...more };
};
const hero = (...inventory: Character["inventory"]): Character => {
  let c = setAbilityGen(newCharacter("Tess"), { ...DEFAULT_GEN, method: "manual", base: { str: 10, dex: 16, con: 14, int: 10, wis: 10, cha: 10 } });
  for (let i = 0; i < 5; i++) c = levelUp(c, "srd-5-2:fighter", reg);
  return { ...c, inventory };
};
const read = (name: string, r = reg) => itemUse(hero(), entry(name, r), r);
const does = (name: string, r = reg) => {
  const d = read(name, r).does;
  return d && [d.what, d.text, d.type].filter(Boolean).join(" ");
};

describe("what an item does when it's used", () => {
  it("reads healing, temporary hit points and damage from both editions' words", () => {
    expect(does("Potion of Healing")).toBe("heal 2d4 + 2");
    expect(does("Potion of Healing", old)).toBe("heal 2d4 + 2");
    expect(does("Potion of Supreme Healing")).toBe("heal 10d4 + 20");
    expect(does("Potion of Heroism")).toBe("temp 10");
    expect(does("Potion of Poison")).toBe("hurt 4d6 poison");
    expect(does("Acid")).toBe("deal 2d6 acid");
    expect(does("Acid (vial)", old)).toBe("deal 2d6 acid");
    expect(does("Purple Worm Poison")).toBe("deal 10d6 poison");
    // Years are no hit points.
    expect(does("Potion of Longevity")).toBeUndefined();
  });
  it("works out the save, with the user's own numbers where it asks for them", () => {
    expect(read("Potion of Poison").save).toEqual({ ability: "con", dc: 13 });
    expect(read("Acid").save).toEqual({ ability: "dex", dc: 14 });
  });
  it("knows how long it stays on its user, and when it doesn't", () => {
    expect(read("Potion of Fire Resistance").lasts).toEqual({ rounds: 600 });
    expect(read("Potion of Water Breathing").lasts).toEqual({ rounds: 14_400 });
    expect(read("Potion of Invulnerability").lasts).toEqual({ rounds: 10 });
    // The oil takes 10 minutes to put on, and lasts an hour.
    expect(read("Oil of Etherealness").lasts).toEqual({ rounds: 600 });
    // "for 1d4 hours": until the player ends it.
    expect(read("Potion of Diminution").lasts).toEqual({});
    expect(read("Potion of Healing").lasts).toBeUndefined();
    // An hour poisoned only follows a failed save; what's thrown is on someone else.
    expect(read("Potion of Poison").lasts).toBeUndefined();
    expect(read("Oil").lasts).toBeUndefined();
  });
  it("a potion whose damage comes later leaves an effect instead of dealing it at once", () => {
    const own = entry("Dragon brew", reg, { notes: "After drinking this potion, you can exhale fire: each creature in the cone takes 4d6 fire damage." });
    expect(itemUse(hero(), own, reg)).toMatchObject({ lasts: {} });
    expect(itemUse(hero(), own, reg).does).toBeUndefined();
    const slow = entry("Slow salve", reg, { notes: "You regain 3 hit points at the start of each of your turns for 1 minute." });
    expect(itemUse(hero(), slow, reg)).toEqual({ lasts: { rounds: 10 }, ends: [] });
  });
  it("only offers to use up what gets used up", () => {
    const c = hero();
    for (const name of ["Potion of Healing", "Acid", "Rations", "Torch", "Arrow"]) expect(isUsedUp(c, entry(name), reg), name).toBe(true);
    for (const name of ["Longsword", "Rope", "Healer's Kit"]) expect(isUsedUp(c, entry(name), reg), name).toBe(false);
    expect(isUsedUp(c, entry("Grandmother's balm", reg, { notes: "Restores 1d8 hit points." }), reg)).toBe(true);
    expect(isUsedUp(c, entry("Spiked club", reg, { notes: "Deals 1d8 piercing damage." }), reg)).toBe(false);
  });
});

describe("using one up", () => {
  it("opens a bundle: twenty arrows become nineteen loose ones, with any already carried", () => {
    const c = spendItem(hero(entry("Arrows (20)", reg, { quantity: 1 }), entry("Rope", reg, { id: "r" })), "e", reg);
    const arrow = reg.all("item").find((x) => x.name === "Arrow")!.ref;
    expect(c.inventory.map((e) => [e.ref, e.quantity])).toEqual([
      [arrow, 19],
      [entry("Rope").ref, 2],
    ]);
    const both = spendItem(hero(entry("Arrows (20)"), entry("Arrow", reg, { id: "a" })), "e", reg);
    expect(both.inventory.map((e) => e.quantity)).toEqual([1, 21]);
    for (const [r, names] of [
      [reg, ["Bolts (20)", "Needles (50)", "Sling Bullets (20)", "Firearm Bullets (10)"]],
      [old, ["Crossbow Bolts (20)", "Blowgun Needles (50)", "Sling Bullets (20)"]],
    ] as const)
      for (const name of names) expect(spendItem(hero(entry(name, r, { quantity: 1 })), "e", r).inventory[0].quantity, name).toBe(Number(/\d+/.exec(name)![0]) - 1);
  });
  it("heals by what was rolled, and the last one leaves the inventory", () => {
    let c = damage(hero(entry("Potion of Healing")), 20, reg);
    const hp = currentHp(c, reg).current;
    c = spendItem(c, "e", reg, 7);
    expect(currentHp(c, reg).current).toBe(hp + 7);
    expect(c.inventory[0].quantity).toBe(1);
    c = spendItem(c, "e", reg, 4);
    expect(currentHp(c, reg).current).toBe(hp + 11);
    expect(c.inventory).toEqual([]);
    expect(c.log.map((e) => e.kind).slice(-2)).toEqual(["resource", "heal"]);
    expect(spendItem(c, "e", reg, 4)).toBe(c);
  });
  it("gives temporary hit points, hurts, and ends conditions", () => {
    expect(spendItem(hero(entry("Potion of Heroism")), "e", reg, 10).play.hpTemp).toBe(10);
    const c = hero(entry("Potion of Poison"));
    expect(currentHp(spendItem(c, "e", reg, 12), reg).current).toBe(currentHp(c, reg).current - 12);
    const ref = (name: string) => reg.all("condition").find((x) => x.name === name)!.ref;
    const sick = setPlay(hero(entry("Potion of Vitality")), { conditions: [ref("Poisoned"), ref("Prone")], exhaustion: 2 });
    expect(spendItem(sick, "e", reg).play).toMatchObject({ conditions: [ref("Prone")], exhaustion: 0 });
  });
  it("what it gives stays for its time: a second one starts it over, and rests use it up", () => {
    let c = spendItem(hero(entry("Potion of Fire Resistance")), "e", reg);
    expect(c.play.effects).toMatchObject([{ name: "Potion of Fire Resistance", rounds: 600 }]);
    expect(resistances(c, reg)).toContain("fire");
    c = spendItem(c, "e", reg);
    expect(c.play.effects).toHaveLength(1);
    c = shortRest(c, reg);
    expect(c.play.effects).toEqual([]);
    expect(resistances(c, reg)).not.toContain("fire");
    const wet = spendItem(hero(entry("Potion of Water Breathing")), "e", reg);
    expect(longRest(wet, reg).play.effects).toMatchObject([{ rounds: 14_400 - 4_800 }]);
  });
  it("a formula without dice needs no roll", () => {
    const flat = read("Potion of Heroism").does!.formula;
    expect(flat).toEqual({ terms: [], modifier: 10 });
    expect(formatFormula(read("Potion of Healing").does!.formula)).toBe("2d4 + 2");
  });
});
