import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { DEFAULT_GEN } from "./abilities";
import { levelUp, newCharacter, setAbilityGen, type Character } from "./character";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import { armorClass, deriveSheet } from "./sheet";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const base = { str: 15, dex: 16, con: 14, int: 10, wis: 14, cha: 8 }; // DEX +3, CON +2, WIS +2
const make = (cls: string, level: number, patch: Partial<Character> = {}) => {
  let c = setAbilityGen(newCharacter("S"), { ...DEFAULT_GEN, method: "manual", base });
  for (let i = 0; i < level; i++) c = levelUp(c, `srd-5-2:${cls}`, reg);
  return { ...c, ...patch };
};
const item = (name: string) => reg.all("item").find((i) => i.name === name)!.ref;
/** Inventory with these items equipped. */
const wearing = (...names: string[]) => ({
  inventory: names.map((n, i) => ({ id: `e${i}`, ref: item(n), name: "", quantity: 1, equipped: true, attuned: true, notes: "", modifiers: [] })),
});

describe("armor class", () => {
  it("unarmored is 10 + DEX; barbarian picks Unarmored Defense with shield", () => {
    expect(armorClass(make("wizard", 1), reg).value).toBe(13);
    const barb = make("barbarian", 1, wearing("Shield"));
    expect(armorClass(barb, reg)).toMatchObject({ value: 10 + 3 + 2 + 2 });
  });
  it("monk unarmored defense loses to plain AC + shield when it disallows shields", () => {
    const monk = make("monk", 1);
    expect(armorClass(monk, reg).value).toBe(15); // 10 + 3 + 2
    const withShield = { ...monk, ...wearing("Shield") };
    expect(armorClass(withShield, reg).value).toBe(15); // 10 + DEX + shield = 15, monk formula ignores shield = 15
  });
  it("medium armor caps DEX at 2, heavy ignores DEX; magic bonus and custom bonus add", () => {
    expect(armorClass(make("fighter", 1, wearing("Breastplate")), reg).value).toBe(16);
    expect(armorClass(make("fighter", 1, wearing("Chain Mail")), reg).value).toBe(16);
    const c = make("fighter", 1, wearing("Chain Mail"));
    expect(armorClass({ ...c, custom: { ...c.custom, modifiers: [{ target: "ac", value: 1 }] } }, reg).value).toBe(17);
  });
  it("player can force a specific formula", () => {
    const barb = make("barbarian", 1);
    expect(armorClass({ ...barb, equipment: { acFormula: "unarmored" } }, reg).value).toBe(13);
  });
});

describe("derived sheet", () => {
  it("saves come from the starting class plus custom proficiencies", () => {
    const c = make("wizard", 1);
    const m = deriveSheet({ ...c, custom: { ...c.custom, proficiencies: { ...c.custom.proficiencies, saves: ["con"] } } }, reg);
    const save = (a: string) => m.abilities.find((x) => x.ability === a)!;
    expect(save("int")).toMatchObject({ saveProficient: true, save: 0 + 2 });
    expect(save("con")).toMatchObject({ saveProficient: true, save: 2 + 2 });
    expect(save("str").saveProficient).toBe(false);
  });
  it("groups features by source and includes custom ones; header and combat stats", () => {
    const c = make("bard", 3, { speciesRef: "srd-5-2:elf", speciesVariantId: "elven-lineage-drow", backgroundRef: "srd-5-2:sage" });
    const withCustom = { ...c, custom: { ...c.custom, features: [{ name: "Lucky Coin", description: "Reroll once.", source: "GM" }] } };
    const m = deriveSheet(withCustom, reg);
    expect(m.header).toMatchObject({ level: 3, species: "Elf", lineage: "Elven Lineage: Drow", background: "Sage" });
    const titles = m.features.map((g) => g.title);
    expect(titles).toEqual(expect.arrayContaining(["Bard features", "Elf (Elven Lineage: Drow) traits", "Feats", "Custom features"]));
    expect(m.features.find((g) => g.id === "feats")?.items[0].name).toMatch(/Magic Initiate/);
    expect(m.combat).toMatchObject({ initiative: 3, speed: 30, hitDice: ["3d8"] });
    expect(m.proficiencies.languages).toContain("Common");
  });
});
