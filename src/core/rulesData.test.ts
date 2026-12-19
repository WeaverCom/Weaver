import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { DEFAULT_GEN } from "./abilities";
import { attacks, weaponProficient } from "./attacks";
import { Character, levelUp, newCharacter, setAbilityGen, type InventoryEntry } from "./character";
import { chooseFeat, featSlots } from "./feats";
import { hitPoints } from "./hp";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import { armorClass, deriveSheet } from "./sheet";
import { expertiseAllowed, skillSlots } from "./skills";
import { chooseSpell, grantedSpells, spellChoiceOptions, spellChoiceSlots } from "./spellcasting";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const base = { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 16 };
const make = (cls: string, level: number) => {
  let c = setAbilityGen(newCharacter("T"), { ...DEFAULT_GEN, method: "manual", base });
  for (let i = 0; i < level; i++) c = levelUp(c, `srd-5-2:${cls}`, reg);
  return c;
};
const item = (name: string) => reg.all("item").find((i) => i.name === name)!;
const entry = (name: string, patch: Partial<InventoryEntry> = {}): InventoryEntry => ({
  id: name,
  ref: item(name).ref,
  name: "",
  quantity: 1,
  equipped: true,
  attuned: false,
  notes: "",
  modifiers: [],
  ...patch,
});

describe("modifiers from items", () => {
  it("Ring of Protection works only while attuned, adding AC and saves", () => {
    const c = make("wizard", 1);
    const unattuned = { ...c, inventory: [entry("Ring of Protection")] };
    expect(armorClass(unattuned, reg).value).toBe(12);
    const attuned = { ...c, inventory: [entry("Ring of Protection", { attuned: true })] };
    expect(armorClass(attuned, reg).value).toBe(13);
    expect(deriveSheet(attuned, reg).abilities.find((a) => a.ability === "int")!.save).toBe(0 + 2 + 1);
  });
  it("an item's attack/damage modifiers apply only to that item; Archery only to ranged", () => {
    let c = make("fighter", 1);
    c = {
      ...c,
      inventory: [
        entry("Longsword", {
          modifiers: [
            { target: "attack", value: 1 },
            { target: "damage", value: 1 },
          ],
        }),
        entry("Longbow"),
      ],
    };
    const [sword, bow] = attacks(c, reg, ["Martial weapons"]);
    expect(sword).toMatchObject({ name: "Longsword", attackBonus: 3 + 2 + 1, damage: "1d8+4 slashing" });
    expect(bow).toMatchObject({ name: "Longbow", attackBonus: 2 + 2, damage: "1d8+2 piercing" });
    c = { ...c, optionalFeatures: [{ ref: "srd-5-2:archery", grantedBy: "srd-5-2:fighter", group: "Fighting Style" }] };
    const [sword2, bow2] = attacks(c, reg, ["Martial weapons"]);
    expect(sword2.attackBonus).toBe(6);
    expect(bow2.attackBonus).toBe(6);
  });
  it("Defense adds 1 AC only in armor; Alert adds proficiency to initiative", () => {
    let c = make("fighter", 1);
    c = { ...c, inventory: [entry("Chain Mail")], optionalFeatures: [{ ref: "srd-5-2:defense", grantedBy: "srd-5-2:fighter", group: "Fighting Style" }] };
    expect(armorClass(c, reg).value).toBe(17);
    const bard = { ...make("bard", 1), backgroundRef: "srd-5-2:criminal" }; // Criminal grants Alert
    expect(deriveSheet(bard, reg).combat.initiative).toBe(2 + 2);
  });
});

describe("weapon proficiency text", () => {
  it("understands categories, names and the 2024 Rogue property rule", () => {
    const rapier = item("Rapier");
    const greatsword = item("Greatsword");
    expect(weaponProficient(["Simple weapons"], rapier)).toBe(false);
    expect(weaponProficient(["Martial weapons that have the Finesse or Light property"], rapier)).toBe(true);
    expect(weaponProficient(["Martial weapons that have the Finesse or Light property"], greatsword)).toBe(false);
    expect(weaponProficient(["Rapiers"], rapier)).toBe(true);
  });
});

describe("migration of older characters", () => {
  it("moves armor/shield into the inventory and bonuses into modifiers", () => {
    // Saved before format numbers existed: no `v`, so every upgrade step runs.
    const { v: _v, ...current } = make("fighter", 1);
    const old = { ...current, equipment: { armorRef: item("Chain Mail").ref, shieldRef: item("Shield").ref }, custom: { bonuses: { ac: 1, initiative: 2, speed: 0, saves: 0 } } };
    const c = Character.parse(old);
    expect(c.inventory.map((e) => e.ref)).toEqual([item("Chain Mail").ref, item("Shield").ref]);
    expect(c.custom.modifiers).toEqual([
      { target: "ac", value: 1, note: "Custom bonus" },
      { target: "initiative", value: 2, note: "Custom bonus" },
    ]);
    expect(armorClass(c, reg).value).toBe(16 + 2 + 1);
  });
});

describe("granted spells and spell choices", () => {
  it("Life Domain spells are always prepared from cleric 3", () => {
    let c = make("cleric", 3);
    expect(grantedSpells(c, reg).some((g) => g.ref === "srd-5-2:bless")).toBe(false);
    c = { ...c, classes: c.classes.map((cl) => ({ ...cl, subclassRef: "srd-5-2:life-domain" })) };
    const g = grantedSpells(c, reg).map((x) => x.ref);
    expect(g).toEqual(expect.arrayContaining(["srd-5-2:bless", "srd-5-2:cure-wounds"]));
    expect(g).not.toContain("srd-5-2:revivify"); // level 5
  });
  it("Drow lineage spells depend on the chosen lineage and level", () => {
    const c = { ...make("wizard", 3), speciesRef: "srd-5-2:elf", speciesVariantId: "elven-lineage-drow" };
    expect(grantedSpells(c, reg).map((g) => g.ref)).toEqual(expect.arrayContaining(["srd-5-2:dancing-lights", "srd-5-2:faerie-fire"]));
    expect(grantedSpells({ ...c, speciesVariantId: "elven-lineage-high-elf" }, reg).map((g) => g.ref)).toContain("srd-5-2:detect-magic");
  });
  it("Mystic Arcanum gives a 6th-level warlock pick at 11", () => {
    let c = make("warlock", 11);
    const [slot] = spellChoiceSlots(c, reg);
    expect(slot).toMatchObject({ source: "Mystic Arcanum", spellLevel: 6, count: 1 });
    const opt = spellChoiceOptions(c, slot, reg);
    expect(opt.length).toBeGreaterThan(0);
    expect(opt.every((s) => s.level === 6)).toBe(true);
    c = chooseSpell(c, slot, opt[0].ref, reg);
    expect(spellChoiceSlots(c, reg)[0].chosen).toEqual([opt[0].ref]);
    expect(spellChoiceSlots(make("warlock", 17), reg).map((s) => s.spellLevel)).toEqual([6, 7, 8, 9]);
  });
});

describe("grants", () => {
  it("expertise limits come from class levels", () => {
    expect(expertiseAllowed(make("bard", 1), reg)).toBe(0);
    expect(expertiseAllowed(make("bard", 9), reg)).toBe(4);
    expect(expertiseAllowed(make("rogue", 1), reg)).toBe(2);
  });
  it("Skilled taken as a feat gives a 3-skill pick slot", () => {
    let c = make("fighter", 4);
    const skilled = { ...reg.getKind("srd-5-2:skilled", "feat")!, category: "general" };
    const reg2 = ContentRegistry.from([{ ...Pack.parse(srd), content: Pack.parse(srd).content.map((e) => (e.id === "skilled" && e.kind === "feat" ? { ...e, category: "general" } : e)) }]);
    void skilled;
    c = chooseFeat(c, featSlots(c, reg2)[0], "srd-5-2:skilled", reg2);
    expect(skillSlots(c, reg2).find((s) => s.label === "Skilled")).toMatchObject({ count: 3 });
  });
  it("hp modifiers add to max HP", () => {
    const c = { ...make("fighter", 2), custom: { ...make("fighter", 2).custom, modifiers: [{ target: "hp" as const, value: 5 }] } };
    expect(hitPoints(c, reg).max).toBe(12 + 8 + 5);
  });
});
