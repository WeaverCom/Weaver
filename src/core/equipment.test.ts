import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import srd51 from "../../packs/srd-5-1/pack.json";
import { levelUp, newCharacter, setBackground } from "./character";
import { allPendingChoices } from "./choices";
import {
  choiceKey,
  choiceOptions,
  coinsText,
  equipmentSources,
  itemByName,
  rollStartingGold,
  skipStartingEquipment,
  takeStartingEquipment,
  takeStartingGold,
  undoStartingEquipment,
} from "./equipment";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import { startingEquipmentOf } from "./formats/communityCharacter";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const fighter = () => setBackground(levelUp(newCharacter("F"), "srd-5-2:fighter", reg), "srd-5-2:soldier");

describe("starting equipment", () => {
  it("comes from the first class and the background, and is a choice to make", () => {
    const c = fighter();
    expect(equipmentSources(c, reg).map((s) => s.name)).toEqual(["Fighter", "Soldier"]);
    expect(allPendingChoices(c, reg).filter((p) => p.section === "inventory")).toHaveLength(2);
  });
  it("adds the picked option's items (matched to item entries) and coins, and undo takes them back", () => {
    let c = fighter();
    const src = equipmentSources(c, reg)[0];
    c = takeStartingEquipment(c, src, ["A"], reg);
    const mail = c.inventory.find((e) => e.ref === itemByName("Chain Mail", reg)?.ref);
    expect(mail).toMatchObject({ equipped: true, quantity: 1 });
    expect(c.inventory.find((e) => e.ref === itemByName("Javelin", reg)?.ref)?.quantity).toBe(8);
    expect(c.coins.gp).toBe(4);
    expect(allPendingChoices(c, reg).filter((p) => p.section === "inventory")).toHaveLength(1);
    expect(() => takeStartingEquipment(c, equipmentSources(c, reg)[0], ["A"], reg)).toThrow();
    c = undoStartingEquipment(c, equipmentSources(c, reg)[0]);
    expect(c.inventory).toHaveLength(0);
    expect(c.coins.gp).toBe(0);
  });
  it("the gold-only option and skipping both settle the choice", () => {
    let c = fighter();
    c = takeStartingEquipment(c, equipmentSources(c, reg)[0], ["C"], reg);
    expect(c.coins.gp).toBe(155);
    c = skipStartingEquipment(c, equipmentSources(c, reg)[1]);
    expect(allPendingChoices(c, reg).filter((p) => p.section === "inventory")).toHaveLength(0);
  });
  it("2014 classes have equipment too", () => {
    const reg51 = ContentRegistry.from([Pack.parse(srd51)]);
    const c = levelUp(newCharacter("W", "5e-2014"), "srd-5-1:wizard", reg51);
    expect(equipmentSources(c, reg51)[0].groups.length).toBeGreaterThan(1);
  });
  it("matches items by name, falling back to the base name", () => {
    expect(itemByName("Book (Prayers)", reg)?.name).toBe("Book");
    expect(itemByName("Arrows (20)", reg)?.name).toBe("Arrows (20)");
    expect(coinsText(1150)).toBe("11 GP 5 SP");
  });
  it("reads the community data format option groups, coin pouches and 'any weapon' choices", () => {
    const eq = startingEquipmentOf([{ a: ["chain mail|phb"], b: [{ equipmentType: "weaponMartial", quantity: 2 }] }, { _: [{ item: "pouch|phb", containsValue: 1500 }, { special: "small knife" }] }])!;
    expect(eq[0].options.map((o) => o.label)).toEqual(["A", "B"]);
    expect(eq[0].options[1].items[0]).toMatchObject({ name: "2 martial weapons of your choice", quantity: 2, choice: true, choiceOf: "weaponMartial" });
    expect(eq[1].options[0]).toMatchObject({ label: "", coins: 1500, items: [{ name: "Pouch" }, { name: "Small knife" }] });
  });
  it("'of your choice' slots list fitting items and add the picked ones", () => {
    const reg51 = ContentRegistry.from([Pack.parse(srd51)]);
    expect(choiceOptions("weaponMartial", reg51).every((i) => i.weapon?.category === "martial")).toBe(true);
    expect(choiceOptions("focusSpellcastingHoly", reg51).map((i) => i.name)).toEqual(["Amulet", "Emblem", "Reliquary"]);
    let c = levelUp(newCharacter("F", "5e-2014"), "srd-5-1:fighter", reg51);
    const src = equipmentSources(c, reg51)[0];
    const longsword = choiceOptions("weaponMartial", reg51).find((i) => i.name === "Longsword")!;
    const rapier = choiceOptions("weaponMartial", reg51).find((i) => i.name === "Rapier")!;
    // Group 2, option B: two martial weapons of your choice.
    c = takeStartingEquipment(c, src, ["A", "B", "A", "A"], reg51, { [choiceKey(1, 0, 0)]: longsword.ref, [choiceKey(1, 0, 1)]: rapier.ref });
    expect(c.inventory.filter((e) => e.ref === longsword.ref || e.ref === rapier.ref).map((e) => e.equipped)).toEqual([true, true]);
    expect(c.inventory.some((e) => e.name.includes("of your choice"))).toBe(false);
  });
  it("2014 classes can roll for gold instead of all starting equipment", () => {
    const reg51 = ContentRegistry.from([Pack.parse(srd51)]);
    let c = setBackground(levelUp(newCharacter("F", "5e-2014"), "srd-5-1:fighter", reg51), "srd-5-1:acolyte");
    const sources = equipmentSources(c, reg51);
    expect(sources[0].gold).toEqual({ count: 5, die: 4, multiplier: 10 });
    const r = rollStartingGold(sources[0].gold!, () => 3);
    expect(r).toEqual({ dice: [3, 3, 3, 3, 3], gp: 150 });
    c = takeStartingGold(c, sources, r.gp);
    expect(c.coins.gp).toBe(150);
    expect(allPendingChoices(c, reg51).filter((p) => p.section === "inventory")).toHaveLength(0);
  });
});
