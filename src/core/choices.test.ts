import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { DEFAULT_GEN } from "./abilities";
import { allPendingChoices } from "./choices";
import { chooseSubclass, levelUp, newCharacter, setAbilityGen } from "./character";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";

const reg = ContentRegistry.from([Pack.parse(srd)]);

describe("all pending choices", () => {
  it("a new character needs species, background, class and ability scores", () => {
    const ids = allPendingChoices(newCharacter("N"), reg).map((i) => i.id);
    expect(ids).toEqual(expect.arrayContaining(["species", "background", "class", "abilities"]));
  });
  it("a warlock reaching level 3 owes subclass, invocations, cantrips, prepared spells, skills", () => {
    let c = setAbilityGen(newCharacter("W"), { ...DEFAULT_GEN, method: "standard-array", base: { str: 8, dex: 14, con: 13, int: 10, wis: 12, cha: 15 } });
    c = { ...c, speciesRef: "srd-5-2:human", backgroundRef: "srd-5-2:sage", abilityGen: { ...c.abilityGen!, backgroundBonus: { int: 1, wis: 2 } } };
    for (let i = 0; i < 3; i++) c = levelUp(c, "srd-5-2:warlock", reg);
    const items = allPendingChoices(c, reg);
    const sections = new Set(items.map((i) => i.section));
    expect([...sections]).toEqual(expect.arrayContaining(["classes", "options", "spells", "skills"]));
    expect(items.find((i) => i.section === "options")).toMatchObject({ remaining: 3 });
    expect(items.some((i) => i.id === "abilities")).toBe(false);
    c = chooseSubclass(c, "srd-5-2:warlock", "srd-5-2:fiend-patron", reg);
    expect(allPendingChoices(c, reg).some((i) => i.id.startsWith("subclass"))).toBe(false);
  });
  it("rolled HP asks for missing rolls", () => {
    let c = levelUp(levelUp(newCharacter("R"), "srd-5-2:fighter", reg), "srd-5-2:fighter", reg);
    c = { ...c, hp: { ...c.hp, method: "rolled" } };
    expect(allPendingChoices(c, reg).find((i) => i.id === "hp-rolls")).toMatchObject({ remaining: 1 });
  });
});
