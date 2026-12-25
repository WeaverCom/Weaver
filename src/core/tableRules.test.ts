import { describe, expect, it } from "vitest";
import srd51 from "../../packs/srd-5-1/pack.json";
import srd52 from "../../packs/srd-5-2/pack.json";
import { Character, levelUp, newCharacter, setSpecies } from "./character";
import { allPendingChoices } from "./choices";
import { convertItems } from "./formats/communityData";
import { masteriesFromText, masteriesLeft, masterySlots, pickMastery, unpickMastery, weaponKinds } from "./masteries";
import { ammoFor, consumeItem, resources, shortRest, toggleSlot } from "./play";
import { quickStart } from "./quickstart";
import { ContentRegistry } from "./registry";
import { rollHints } from "./rollHints";
import { Pack } from "./schema";
import { deriveSheet } from "./sheet";
import { recoverable, recoverPact, recoverSlots, slotRecoveries } from "./slotRecovery";
import { turnOptions } from "./turn";

const reg = ContentRegistry.from([Pack.parse(srd52)]);
const reg14 = ContentRegistry.from([Pack.parse(srd51)]);
const at = (cls: string, level: number, r = reg, ruleset = "5e-2024") => {
  let c = newCharacter("T", ruleset);
  // Good enough at everything to take any class.
  c = { ...c, abilityScores: { str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14 } };
  for (let i = 0; i < level; i++) c = levelUp(c, cls, r);
  return c;
};
const carry = (c: Character, r: ContentRegistry, ...names: (string | [string, number])[]): Character => ({
  ...c,
  inventory: names.map((x) => {
    const [name, quantity] = typeof x === "string" ? [x, 1] : x;
    const def = r.all("item").find((e) => e.name === name);
    if (!def) throw new Error(name);
    return { id: name, ref: def.ref, quantity, equipped: true, attuned: false } as Character["inventory"][number];
  }),
});
const attack = (c: Character, r: ContentRegistry, name: string) => deriveSheet(c, r).attacks.find((a) => a.name === name)!;
const pending = (c: Character) => allPendingChoices(c, reg).filter((p) => p.section === "masteries");

describe("weapon mastery", () => {
  it("shows a weapon's property only to those who chose it", () => {
    const wizard = carry(at("srd-5-2:wizard", 1), reg, "Dagger");
    expect(attack(wizard, reg, "Dagger").mastery).toBeUndefined();
    expect(masterySlots(wizard, reg)).toEqual([]);

    let c = carry(at("srd-5-2:fighter", 1), reg, "Longsword", "Longbow");
    const [slot] = masterySlots(c, reg);
    expect(slot).toMatchObject({ count: 3, picked: [] });
    expect(pending(c)).toMatchObject([{ remaining: 3 }]);
    expect(attack(c, reg, "Longsword").mastery).toBeUndefined();
    c = pickMastery(c, reg, slot.source, "Longsword");
    expect(pickMastery(c, reg, slot.source, "Longsword")).toBe(c);
    expect(attack(c, reg, "Longsword")).toMatchObject({ mastery: "Sap" });
    expect(attack(c, reg, "Longbow").mastery).toBeUndefined();
    expect(turnOptions(c, reg).find((o) => o.name === "Longsword")?.description).toContain("Disadvantage on its next attack roll");
    c = pickMastery(pickMastery(c, reg, slot.source, "Longbow"), reg, slot.source, "Dagger");
    expect(pickMastery(c, reg, slot.source, "Mace")).toBe(c); // Full.
    expect(pending(c)).toEqual([]);
    expect(masterySlots(unpickMastery(c, slot.source, "Dagger"), reg)[0].picked).toEqual(["Longsword", "Longbow"]);
  });

  it("grows with the level, and keeps to what the class can choose", () => {
    expect([1, 4, 10, 16].map((n) => masterySlots(at("srd-5-2:fighter", n), reg)[0].count)).toEqual([3, 4, 5, 6]);
    const barbarian = masterySlots(at("srd-5-2:barbarian", 1), reg)[0];
    expect(barbarian.options.every((w) => w.weapon?.kind === "melee")).toBe(true);
    const rogue = masterySlots(at("srd-5-2:rogue", 1), reg)[0].options.map((w) => w.name);
    expect(rogue).toContain("Rapier");
    expect(rogue).not.toContain("Greatsword"); // Not proficient.
    expect(rogue).not.toContain("Dagger of Venom"); // A dagger.
  });

  it("counts a magic weapon as the ordinary one it is", () => {
    const kinds = (name: string) => weaponKinds(reg.all("item").find((e) => e.name === name)!, reg);
    expect(kinds("Dagger of Venom")).toEqual(["Dagger"]);
    expect(kinds("Dwarven Thrower")).toEqual(["Warhammer"]);
    expect(kinds("Staff of Fire")).toEqual(["Quarterstaff"]);
    expect(kinds("Light Crossbow")).toEqual(["Light Crossbow"]);
  });

  it("leaves characters made before it as they were until they level up", () => {
    const { masteries: _, ...old } = carry(at("srd-5-2:fighter", 2), reg, "Longsword");
    const c = Character.parse({ ...old, v: 12, masteries: { picks: [], optional: true } });
    expect(attack(c, reg, "Longsword").mastery).toBe("Sap");
    expect(pending(c)).toEqual([]);
    expect(pending(levelUp(c, "srd-5-2:fighter", reg))).toHaveLength(1);
  });

  it("is filled by quick build with the weapons carried", () => {
    const c = quickStart(newCharacter("Q"), "srd-5-2:fighter", reg, () => 0);
    const [slot] = masterySlots(c, reg);
    expect(masteriesLeft(slot)).toBe(0);
    expect(deriveSheet(c, reg).attacks.some((a) => a.mastery)).toBe(true);
  });

  it("reads other books' text", () => {
    expect(masteriesFromText("You can use the mastery properties of two kinds of Simple or Martial Melee weapons of your choice.")).toEqual({ count: 2, kind: "melee" });
    expect(masteriesFromText("you can use the mastery property of one kind of Simple or Martial weapon of your choice")).toEqual({ count: 1 });
    expect(masteriesFromText("When you attack with a weapon whose mastery property you can use, you can replace it.")).toBeUndefined();
  });

  it("explains every property a weapon has", () => {
    const rules = new Set(reg.all("rule").flatMap((r) => (r.category === "mastery" ? [r.name] : [])));
    expect(reg.all("item").filter((e) => e.mastery && !rules.has(e.mastery))).toEqual([]);
  });
});

describe("ammunition", () => {
  it("counts bundles one by one and uses the loose ones first", () => {
    let c = carry(at("srd-5-2:fighter", 1), reg, "Longbow", ["Arrows (20)", 2], ["Bolt", 5], "Longsword");
    expect(ammoFor(c, "Longsword", reg)).toBeUndefined();
    expect(ammoFor(c, "Longbow", reg)).toMatchObject([{ name: "Arrow", left: 40 }]);
    c = consumeItem(c, ammoFor(c, "Longbow", reg)![0].entryId, reg);
    const [ammo] = ammoFor(c, "Longbow", reg)!;
    expect(ammo).toMatchObject({ name: "Arrow", left: 39 });
    expect(ammo.entryId).not.toBe("Arrows (20)");
    expect(c.log.at(-1)).toMatchObject({ name: "Arrow", left: 39 });
    c = consumeItem(c, ammo.entryId, reg);
    expect(ammoFor(c, "Longbow", reg)).toMatchObject([{ left: 38 }]);
    expect(turnOptions(c, reg).find((o) => o.name === "Longbow")?.ammo).toMatchObject([{ left: 38 }]);
  });

  it("says when there's none, and works with the 2014 names", () => {
    expect(ammoFor(carry(at("srd-5-2:fighter", 1), reg, "Longbow"), "Longbow", reg)).toEqual([]);
    const c = carry(at("srd-5-1:fighter", 1, reg14, "5e-2014"), reg14, "Light Crossbow", "Crossbow Bolts (20)", "Arrow");
    expect(ammoFor(c, "Light Crossbow", reg14)).toMatchObject([{ name: "Crossbow Bolt", left: 20 }]);
  });

  it("every weapon that needs ammunition says which, and the pack has it", () => {
    for (const r of [reg, reg14])
      for (const w of r.all("item").filter((e) => e.weapon && e.properties.includes("Ammunition"))) {
        expect(w.weapon?.ammo, w.name).toBeTruthy();
        expect(
          r.all("item").some((e) => e.name === w.weapon!.ammo),
          w.name,
        ).toBe(true);
      }
  });
});

describe("heavy armor", () => {
  const speed = (c: Character, r = reg) => deriveSheet(c, r).combat.speed;
  it("slows down who isn't strong enough, and spoils Stealth", () => {
    const plain = at("srd-5-2:fighter", 1);
    const plate = carry(plain, reg, "Plate Armor");
    expect(speed(plate)).toBe(speed(plain) - 10);
    expect(speed({ ...plate, abilityScores: { ...plate.abilityScores, str: 15 } })).toBe(speed(plain));
    expect(speed(carry(plain, reg, "Chain Mail"))).toBe(speed(plain)); // Needs 13.
    expect(deriveSheet(plate, reg).skills.filter((s) => s.disadvantage)).toMatchObject([{ skill: "Stealth", disadvantage: "Plate Armor" }]);
    expect(rollHints(plate, reg, { kind: "check", skill: "Stealth" })).toMatchObject([{ mode: "disadvantage" }]);
    expect(rollHints(plate, reg, { kind: "check", skill: "Arcana" })).toEqual([]);
    expect(rollHints(carry(plain, reg, "Breastplate"), reg, { kind: "check", skill: "Stealth" })).toEqual([]);
  });

  it("doesn't slow a 2014 dwarf, nor anyone using the variant carrying rule", () => {
    const fighter = at("srd-5-1:fighter", 1, reg14, "5e-2014");
    const weak = (c: Character) => ({ ...c, abilityScores: { ...c.abilityScores, str: 14 } });
    const dwarf = weak(setSpecies(fighter, "srd-5-1:dwarf", "hill-dwarf", reg14));
    expect(speed(carry(dwarf, reg14, "Plate Armor"), reg14)).toBe(speed(dwarf, reg14));
    const variant: Character = { ...weak(fighter), encumbrance: "variant" };
    expect(speed(carry(variant, reg14, "Plate Armor"), reg14)).toBe(speed(variant, reg14));
  });

  it("comes from data files too", () => {
    const item = (extra: object) => convertItems([{ name: "Test", source: "X", rarity: "none", ...extra }], { edition: "2024" } as never, new Map()).entities[0];
    expect(item({ type: "HA", ac: 18, strength: "15", stealth: true })).toMatchObject({ armor: { strength: 15, stealthDisadvantage: true } });
    expect(item({ type: "R", weapon: true, weaponCategory: "martial", dmg1: "1d8", dmgType: "P", ammoType: "arrow|x" })).toMatchObject({ weapon: { ammo: "arrow" } });
  });
});

describe("getting spell slots back", () => {
  const spend = (c: Character, r: ContentRegistry, ...levels: number[]) => levels.reduce((x, l) => toggleSlot(x, l, true, r), c);
  it("lets a wizard choose slots worth half their level, once until a long rest", () => {
    let c = spend(at("srd-5-2:wizard", 5), reg, 1, 1, 2, 3);
    const [r] = slotRecoveries(c, reg);
    expect(r).toMatchObject({ name: "Arcane Recovery", kind: "slots", amount: 3, maxLevel: 5, onShortRest: true, ready: true });
    expect(recoverable(c, r, reg)).toEqual([2, 1, 1]);
    expect(recoverSlots(c, r, [3, 1], reg)).toBe(c); // Too many levels.
    expect(recoverSlots(c, r, [2, 2], reg)).toBe(c); // Only one was used.
    c = recoverSlots(c, r, [2, 1], reg);
    expect(c.play.slotsUsed).toEqual([1, 0, 1]);
    expect(slotRecoveries(c, reg)[0].ready).toBe(false);
    expect(slotRecoveries(shortRest(c, reg), reg)[0].ready).toBe(false);
    expect(turnOptions(c, reg).find((o) => o.name === "Arcane Recovery")?.recover).toBeDefined();
  });

  it("gives a warlock half their pact slots, and all of them at level 20", () => {
    const used = (level: number, n: number): Character => {
      const c = at("srd-5-2:warlock", level);
      return { ...c, play: { ...c.play, pactSlotsUsed: n } };
    };
    const c = used(11, 3);
    const [r] = slotRecoveries(c, reg);
    expect(r).toMatchObject({ kind: "pact", amount: 2 });
    const after = recoverPact(c, r, reg);
    expect(after.play.pactSlotsUsed).toBe(1);
    expect(resources(after, reg).find((x) => x.name === "Magical Cunning")?.used).toBe(1);
    expect(slotRecoveries(used(20, 4), reg)).toMatchObject([{ name: "Magical Cunning", amount: 4 }]);
  });

  it("reads the 2014 wording", () => {
    expect(slotRecoveries(at("srd-5-1:wizard", 4, reg14, "5e-2014"), reg14)).toMatchObject([{ amount: 2, maxLevel: 5, onShortRest: true }]);
    expect(slotRecoveries(at("srd-5-1:warlock", 20, reg14, "5e-2014"), reg14)).toMatchObject([{ name: "Eldritch Master", kind: "pact", amount: 4, ready: true }]);
  });
});
