import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { DEFAULT_GEN } from "./abilities";
import { levelUp, newCharacter, setAbilityGen, type Character } from "./character";
import { applyKnownRules, proficienciesFromText } from "./formats/knownRules";
import { expandItemEntries, resolveItemCopies } from "./formats/communityData";
import { resources, shortRest, useResource } from "./play";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import { deriveSheet } from "./sheet";
import { resolveSpellRef } from "./spellcasting";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const make = (cls: string, level: number): Character => {
  let c = setAbilityGen(newCharacter("S"), { ...DEFAULT_GEN, method: "manual", base: { str: 10, dex: 14, con: 12, int: 10, wis: 12, cha: 16 } });
  for (let i = 0; i < level; i++) c = levelUp(c, `srd-5-2:${cls}`, reg);
  return c;
};

describe("known rules", () => {
  it("reads bonus proficiencies from the feature's own words", () => {
    const isWeapon = (name: string) => ["scimitar", "light hammer", "warhammer"].includes(name);
    const read = (text: string) => proficienciesFromText(text, isWeapon);
    expect(read("You gain proficiency with medium armor and the scimitar.")).toEqual({ armor: ["Medium armor"], weapons: ["Scimitar"], tools: [] });
    expect(read("You gain proficiency with Martial weapons and training with Medium armor and Shields.")).toEqual({ armor: ["Medium armor", "Shields"], weapons: ["Martial weapons"], tools: [] });
    expect(read("You have proficiency with light and medium armor.")).toMatchObject({ armor: ["Light armor", "Medium armor"] });
    expect(read("You have proficiency with the light hammer, and warhammers.")).toMatchObject({ weapons: ["Light hammer", "Warhammer"] });
  });
  it("leaves tools, choices and conditions to the player", () => {
    const read = (text: string) => proficienciesFromText(text, () => false);
    expect(read("You gain proficiency with smith's tools and the disguise kit.")).toBeUndefined();
    expect(read("You gain proficiency with two martial weapons of your choice and with light armor.")).toEqual({ armor: ["Light armor"], weapons: [], tools: [] });
    expect(read("You gain one of the following options of your choice. Protector. You gain proficiency with Martial weapons.")).toBeUndefined();
    expect(read("If you are wearing heavy armor, you have disadvantage.")).toBeUndefined();
  });
  it("adds them to subclass features, feats and species traits", () => {
    const description = "You gain proficiency with heavy armor.";
    const [sub, feat, species, cls] = applyKnownRules([
      { kind: "subclass", name: "College of Embers", features: [{ level: 3, name: "Bonus Proficiencies", description }] },
      { kind: "feat", name: "Well Clad", description },
      { kind: "species", name: "Stonefolk", traits: [{ name: "Born Armored", description }] },
      { kind: "class", id: "warden", name: "Warden", features: [{ level: 1, name: "Order", description }] },
    ]) as any[];
    for (const x of [sub.features[0], feat, species.traits[0]]) expect(x.proficiencies).toMatchObject({ armor: ["Heavy armor"] });
    expect(cls.features[0].proficiencies).toBeUndefined();
  });
  it("monk and barbarian speed grow with level", () => {
    expect(deriveSheet(make("monk", 6), reg).combat.speed).toBe(45);
    expect(deriveSheet(make("barbarian", 5), reg).combat.speed).toBe(40);
    expect(deriveSheet(make("barbarian", 4), reg).combat.speed).toBe(30);
  });
  it("Bardic Inspiration returns on a short rest from level 5", () => {
    const bard4 = make("bard", 4);
    const use = (c: Character) => useResource(c, resources(c, reg).find((r) => r.name === "Bardic Inspiration")!.id, 1, reg);
    const rested4 = shortRest(use(bard4), reg);
    expect(resources(rested4, reg).find((r) => r.name === "Bardic Inspiration")!.used).toBe(1);
    const bard5 = make("bard", 5);
    const rested5 = shortRest(use(bard5), reg);
    expect(resources(rested5, reg).find((r) => r.name === "Bardic Inspiration")!.used).toBe(0);
  });
  it("Lay on Hands is a 5 x level pool", () => {
    expect(resources(make("paladin", 3), reg).find((r) => r.name === "Lay on Hands")?.max).toBe(15);
  });
  it("resolves original spell names to the SRD ones", () => {
    expect(resolveSpellRef("local-x:somebodys-acid-arrow", reg)).toBe("srd-5-2:acid-arrow");
    expect(resolveSpellRef("local-x:somebodys-hand", reg)).toBe("srd-5-2:arcane-hand");
    expect(resolveSpellRef("local-x:no-such-spell", reg)).toBeUndefined();
  });
});

describe("item conversion", () => {
  it("fills {#itemEntry} templates from the item", () => {
    const out = expandItemEntries(["{#itemEntry Potion of Resistance}"], { resist: ["acid"] }, [
      { name: "Potion of Resistance", source: "DMG", entriesTemplate: ["You gain resistance to {{item.resist}} damage."] },
    ]);
    expect(out).toEqual(["You gain resistance to acid damage."]);
  });
  it("applies _copy and appends _mod entries", () => {
    const [, b] = resolveItemCopies([
      { name: "Staff", source: "AU", entries: ["Base."] },
      { name: "Staff of Embers", source: "AU", _copy: { name: "Staff", source: "AU", _mod: { entries: { mode: "appendArr", items: "Extra." } } } },
    ]);
    expect(b.entries).toEqual(["Base.", "Extra."]);
  });
});
