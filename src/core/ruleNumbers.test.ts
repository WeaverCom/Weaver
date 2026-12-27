import { describe, expect, it } from "vitest";
import srd2014 from "../../packs/srd-5-1/pack.json";
import srd2024 from "../../packs/srd-5-2/pack.json";
import { DEFAULT_GEN } from "./abilities";
import { levelUp, newCharacter, setAbilityGen, type Character, type InventoryEntry } from "./character";
import { applyKnownRules } from "./formats/knownRules";
import { featureModsFromText, itemScoresFromText, savesFromText } from "./formats/ruleNumbers";
import { hitPoints } from "./hp";
import { abilityScores } from "./modifiers";
import { freeCastId, longRest, resources, setPlay, useResource } from "./play";
import { ContentRegistry } from "./registry";
import { rollHints } from "./rollHints";
import { Pack } from "./schema";
import { armorClass, deriveSheet } from "./sheet";
import { turnOptions } from "./turn";

const regs = { "srd-5-2": ContentRegistry.from([Pack.parse(srd2024)]), "srd-5-1": ContentRegistry.from([Pack.parse(srd2014)]) };
type Core = keyof typeof regs;
const both = ["srd-5-2", "srd-5-1"] as const;

const make = (core: Core, cls: string, level: number, subclass?: string): Character => {
  let c = setAbilityGen(newCharacter("R", core === "srd-5-2" ? "5e-2024" : "5e-2014"), { ...DEFAULT_GEN, method: "manual", base: { str: 14, dex: 16, con: 14, int: 10, wis: 14, cha: 16 } });
  for (let i = 0; i < level; i++) c = levelUp(c, `${core}:${cls}`, regs[core]);
  return subclass ? { ...c, classes: c.classes.map((x) => ({ ...x, subclassRef: `${core}:${subclass}` })) } : c;
};
const wear = (core: Core, c: Character, ...names: string[]): Character => ({
  ...c,
  inventory: names.map((name, i): InventoryEntry => {
    const def = regs[core].all("item").find((x) => x.name === name);
    if (!def) throw new Error(`no item ${name}`);
    return { id: `i${i}`, ref: def.ref, name: "", quantity: 1, equipped: true, attuned: true, notes: "", modifiers: [] };
  }),
});
const saves = (core: Core, c: Character) => Object.fromEntries(deriveSheet(c, regs[core]).abilities.map((a) => [a.ability, a.save]));
const hit = (core: Core, c: Character, name: string) => deriveSheet(c, regs[core]).attacks.find((a) => a.name === name)!;

describe("Martial Arts", () => {
  it("uses Dexterity and the die of the monk's level, by edition", () => {
    expect(hit("srd-5-2", make("srd-5-2", "monk", 5), "Unarmed Strike")).toMatchObject({ attackBonus: 6, damage: "1d8+3 bludgeoning", ability: "dex" });
    expect(hit("srd-5-1", make("srd-5-1", "monk", 5), "Unarmed Strike")).toMatchObject({ attackBonus: 6, damage: "1d6+3 bludgeoning", ability: "dex" });
  });
  it("covers Monk weapons, keeps a better die, and leaves other weapons alone", () => {
    const c = wear("srd-5-2", make("srd-5-2", "monk", 1), "Quarterstaff", "Dagger", "Greatsword");
    expect(hit("srd-5-2", c, "Quarterstaff").damage).toBe("1d6+3 bludgeoning");
    expect(hit("srd-5-2", c, "Quarterstaff").notes).toContain("Versatile 1d8+3");
    expect(hit("srd-5-2", c, "Dagger").damage).toBe("1d6+3 piercing");
    expect(hit("srd-5-2", c, "Greatsword").damage).toBe("2d6+2 slashing");
  });
  it("stops in armor or with a shield", () => {
    for (const worn of ["Leather Armor", "Shield"]) {
      const name = worn === "Leather Armor" ? (regs["srd-5-2"].all("item").find((i) => /^Leather/.test(i.name) && i.armor)?.name ?? worn) : worn;
      expect(hit("srd-5-2", wear("srd-5-2", make("srd-5-2", "monk", 5), name), "Unarmed Strike").damage).toBe("3 bludgeoning");
    }
  });
});

describe.each(both)("numbers from features (%s)", (core) => {
  it("Aura of Protection adds Charisma to every save, from level 6", () => {
    expect(saves(core, make(core, "paladin", 5)).str).toBe(2);
    expect(saves(core, make(core, "paladin", 6))).toMatchObject({ str: 5, wis: 8, cha: 9 });
  });
  it("proficiency in more saves: a monk's in all of them, a rogue's Slippery Mind", () => {
    expect(saves(core, make(core, "monk", 14))).toEqual({ str: 7, dex: 8, con: 7, int: 5, wis: 7, cha: 8 });
    expect(saves(core, make(core, "rogue", 15))).toMatchObject({ wis: 7, cha: core === "srd-5-2" ? 8 : 3 });
  });
  it("Primal Champion raises Strength and Constitution, and hit points with them", () => {
    const c = make(core, "barbarian", 20);
    expect(abilityScores(c, regs[core])).toMatchObject({ str: 18, con: 18, dex: 16 });
    expect(c.abilityScores.str).toBe(14);
    expect(hitPoints(c, regs[core]).max - hitPoints({ ...c, classes: [{ ...c.classes[0], level: 19 }] }, regs[core]).max).toBe(7 + 4 + 19 * 2);
  });
  it("Draconic Resilience adds a hit point for each sorcerer level", () => {
    const sub = core === "srd-5-2" ? "draconic-sorcery" : "draconic-bloodline";
    expect(hitPoints(make(core, "sorcerer", 3, sub), regs[core]).max - hitPoints(make(core, "sorcerer", 3), regs[core]).max).toBe(3);
  });
  it("a Champion's critical hits start at 19, then 18", () => {
    expect(hit(core, make(core, "fighter", 2, "champion"), "Unarmed Strike").critFrom).toBeUndefined();
    expect(hit(core, make(core, "fighter", 3, "champion"), "Unarmed Strike").critFrom).toBe(19);
    expect(hit(core, make(core, "fighter", 15, "champion"), "Unarmed Strike").critFrom).toBe(18);
  });
  it("Rage adds damage to Strength attacks only", () => {
    const c = wear(core, make(core, "barbarian", 1), "Greataxe", "Rapier");
    const raging = setPlay(c, { toggles: { [`${core}:barbarian#Rage`]: true } });
    const rage = [c, raging].map((x) => ["Greataxe", "Rapier"].map((n) => hit(core, x, n).damage.split(" ")[0]));
    expect(rage[0]).toEqual(["1d12+2", "1d8+3"]);
    expect(rage[1]).toEqual(["1d12+4", "1d8+3"]);
  });
  it("Fast Movement stops in heavy armor", () => {
    expect(deriveSheet(make(core, "barbarian", 5), regs[core]).combat.speed).toBe(40);
    // Plate also needs Strength 15.
    expect(deriveSheet(wear(core, make(core, "barbarian", 5), "Plate Armor"), regs[core]).combat.speed).toBe(20);
  });
  it("Sneak Attack has its dice at hand", () => {
    expect(turnOptions(make(core, "rogue", 5), regs[core]).find((o) => o.name === "Sneak Attack")).toMatchObject({ dice: "3d6", timing: "other" });
  });
  it("items set or raise a score, and the best one counts", () => {
    expect(abilityScores(wear(core, make(core, "wizard", 1), "Amulet of Health"), regs[core]).con).toBe(19);
    expect(abilityScores(wear(core, make(core, "wizard", 1), "Gauntlets of Ogre Power", "Belt of Hill Giant Strength"), regs[core]).str).toBe(21);
    const c = wear(core, make(core, "wizard", 1), "Belt of Hill Giant Strength");
    expect(abilityScores({ ...c, abilityScores: { ...c.abilityScores, str: 22 } }, regs[core]).str).toBe(22);
    expect(abilityScores({ ...c, inventory: c.inventory.map((e) => ({ ...e, attuned: false })) }, regs[core]).str).toBe(14);
  });
  it("armor without training spoils Strength and Dexterity rolls", () => {
    const c = wear(core, make(core, "wizard", 1), "Plate Armor");
    expect(deriveSheet(c, regs[core]).combat.untrained).toMatchObject([{ name: "Plate Armor", spoils: true }]);
    expect(rollHints(c, regs[core], { kind: "check", ability: "dex" })).toMatchObject([{ mode: "disadvantage" }]);
    expect(rollHints(c, regs[core], { kind: "check", ability: "wis" })).toEqual([]);
    expect(deriveSheet(wear(core, make(core, "fighter", 1), "Plate Armor", "Shield"), regs[core]).combat.untrained).toEqual([]);
  });
});

describe("by edition", () => {
  it("a shield without training: no Armor Class in 2024, spoiled rolls in 2014", () => {
    const now = wear("srd-5-2", make("srd-5-2", "wizard", 1), "Shield");
    const before = wear("srd-5-1", make("srd-5-1", "wizard", 1), "Shield");
    expect(armorClass(now, regs["srd-5-2"]).value).toBe(13);
    expect(rollHints(now, regs["srd-5-2"], { kind: "attack" })).toEqual([]);
    expect(armorClass(before, regs["srd-5-1"]).value).toBe(15);
    expect(rollHints(before, regs["srd-5-1"], { kind: "attack" })).toHaveLength(1);
  });
  it("Jack of All Trades helps initiative in 2014 only", () => {
    expect(deriveSheet(make("srd-5-2", "bard", 2), regs["srd-5-2"]).combat.initiative).toBe(3);
    expect(deriveSheet(make("srd-5-1", "bard", 2), regs["srd-5-1"]).combat.initiative).toBe(4);
  });
  it("Remarkable Athlete (2014) adds half proficiency, rounded up, to physical checks", () => {
    const c = make("srd-5-1", "fighter", 9, "champion");
    const skill = (n: string) => deriveSheet(c, regs["srd-5-1"]).skills.find((s) => s.skill === n)!.modifier;
    expect(skill("Acrobatics")).toBe(3 + 2);
    expect(skill("Arcana")).toBe(0);
  });
});

describe("casts without a slot", () => {
  const reg = regs["srd-5-2"];
  const mark = freeCastId("srd-5-2:hunters-mark");
  it("Hunter's Mark: more with ranger levels, back on a long rest", () => {
    expect(resources(make("srd-5-2", "ranger", 1), reg).find((r) => r.id === mark)).toMatchObject({ max: 2, used: 0, recharge: "long" });
    const c = useResource(make("srd-5-2", "ranger", 5), mark, 1, reg);
    expect(resources(c, reg).find((r) => r.id === mark)).toMatchObject({ max: 3, used: 1 });
    expect(resources(longRest(c, reg), reg).find((r) => r.id === mark)).toMatchObject({ used: 0 });
  });
  it("a tiefling's legacy spells, once each, from their level", () => {
    const at = (level: number) => {
      const c = {
        ...make("srd-5-2", "fighter", level),
        speciesRef: "srd-5-2:tiefling",
        speciesVariantId: reg.getKind("srd-5-2:tiefling", "species")!.variants.find((v) => /infernal/i.test(v.name))!.id,
      };
      return resources(c, reg).filter((r) => r.id.startsWith("free-cast:")).length;
    };
    expect([1, 3, 5].map(at)).toEqual([0, 1, 2]);
  });
  it("a Mystic Arcanum, once", () => {
    const c = make("srd-5-2", "warlock", 11);
    const spell = reg.all("spell").find((s) => s.level === 6)!;
    const with6: Character = { ...c, spells: [{ ref: spell.ref, source: "srd-5-2:warlock", kind: "choice", choiceId: "srd-5-2:warlock@11" }] };
    expect(resources(with6, reg).find((r) => r.id === freeCastId(spell.ref))).toMatchObject({ max: 1, recharge: "long" });
  });
});

describe("reading rules from their words", () => {
  it("only what's always true becomes a number", () => {
    expect(savesFromText("You gain proficiency in Constitution saving throws.")).toEqual(["con"]);
    expect(savesFromText("You gain proficiency in one saving throw of your choice.")).toBeUndefined();
    expect(featureModsFromText("Your attack rolls with weapons and Unarmed Strikes can score a Critical Hit on a roll of 19 or 20 on the d20.", 3)).toEqual([{ target: "critical", value: 1 }]);
    expect(featureModsFromText("Your hit point maximum increases by 10.", 3)).toEqual([]);
    expect(itemScoresFromText("While wearing this belt, you gain the following. Your Constitution increases by 2, to a maximum of 20.")).toHaveLength(1);
    expect(itemScoresFromText("If you spend 48 hours studying the book, your Strength increases by 2, to a maximum of 30.")).toEqual([]);
  });
  it("gives an imported class feature its numbers, and keeps those a pack wrote itself", () => {
    const words = "Your Wisdom score increases by 2, to a maximum of 22.";
    const [sub] = applyKnownRules([
      {
        kind: "subclass",
        name: "Path of Embers",
        features: [
          { level: 6, name: "Old Eyes", description: words },
          { level: 10, name: "Older Eyes", description: words, modifiers: [{ target: "save", value: 1 }] },
        ],
      },
      // biome-ignore lint/suspicious/noExplicitAny: entries as an importer has them, before they're checked
    ]) as any[];
    expect(sub.features[0].modifiers).toEqual([{ target: "score", ability: "wis", value: 2, max: 22 }]);
    expect(sub.features[1].modifiers).toEqual([{ target: "save", value: 1 }]);
  });
});
