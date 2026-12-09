import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { DEFAULT_GEN } from "./abilities";
import { chooseOptionalFeature, levelUp, newCharacter, optionalFeatureSlots, setAbilityGen, type Character } from "./character";
import { hitPoints } from "./hp";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import { passivePerception, skillProblems, skillRows, skillSlots, toggleExpertise, toggleSkillPick } from "./skills";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const scores = { str: 15, dex: 14, con: 14, int: 10, wis: 12, cha: 13 }; // Con +2
const make = (classes: [string, number][], patch: Partial<Character> = {}) => {
  let c = setAbilityGen(newCharacter("T"), { ...DEFAULT_GEN, method: "manual", base: scores });
  for (const [ref, n] of classes) for (let i = 0; i < n; i++) c = levelUp(c, ref, reg);
  return { ...c, ...patch };
};

describe("fighting style (2024 = feats)", () => {
  it("fighter gets a level-1 slot offering fighting-style feats", () => {
    const slot = optionalFeatureSlots(make([["srd-5-2:fighter", 1]]), reg).find((s) => s.group === "Fighting Style")!;
    expect(slot.allowed).toBe(1);
    expect(slot.options).toEqual(expect.arrayContaining(["srd-5-2:archery", "srd-5-2:defense"]));
    expect(slot.options.some((r) => r.includes("alert"))).toBe(false);
  });
  it("champion gets an additional style at 7, without repeating the first", () => {
    let c = make([["srd-5-2:fighter", 7]]);
    c = { ...c, classes: c.classes.map((cl) => ({ ...cl, subclassRef: "srd-5-2:champion" })) };
    const first = optionalFeatureSlots(c, reg).find((s) => s.group === "Fighting Style")!;
    c = chooseOptionalFeature(c, first, "srd-5-2:archery");
    const extra = optionalFeatureSlots(c, reg).find((s) => s.group === "Additional Fighting Style")!;
    expect(extra.allowed).toBe(1);
    expect(extra.options).not.toContain("srd-5-2:archery");
  });
});

describe("hit points", () => {
  it("fighter 1 = 10 + Con; level 3 average adds 6 + Con per level", () => {
    expect(hitPoints(make([["srd-5-2:fighter", 1]]), reg).max).toBe(12);
    expect(hitPoints(make([["srd-5-2:fighter", 3]]), reg).max).toBe(12 + 8 + 8);
  });
  it("multiclass: only the starting class gets max at level 1", () => {
    // Fighter 1 (10+2) + Wizard 1 (avg 4+2). Needs Int 13 to multiclass into Wizard.
    let c = setAbilityGen(newCharacter("M"), { ...DEFAULT_GEN, method: "manual", base: { ...scores, int: 13 } });
    c = levelUp(levelUp(c, "srd-5-2:fighter", reg), "srd-5-2:wizard", reg);
    expect(hitPoints(c, reg).max).toBe(18);
  });
  it("rolled HP uses rolls, falls back to average, and keeps a minimum of 1 per level", () => {
    const c = make([["srd-5-2:wizard", 3]]);
    expect(hitPoints({ ...c, hp: { method: "rolled", rolls: { "srd-5-2:wizard": [1] }, adjust: 0 } }, reg).max).toBe(8 + 3 + 6);
    const weak = { ...c, abilityScores: { ...c.abilityScores, con: 6 } }; // Con -2
    expect(hitPoints({ ...weak, hp: { method: "rolled", rolls: { "srd-5-2:wizard": [1, 1] }, adjust: 0 } }, reg).max).toBe(4 + 1 + 1);
  });
  it("the full-die house rule adds the whole hit die every level", () => {
    const c = make([["srd-5-2:wizard", 3]]);
    expect(hitPoints({ ...c, hp: { method: "max", rolls: { "srd-5-2:wizard": [1] }, adjust: 0 } }, reg).max).toBe(8 + 8 + 8);
  });
  it("adds Dwarven Toughness per level and the manual adjustment", () => {
    const c = make([["srd-5-2:fighter", 2]], { speciesRef: "srd-5-2:dwarf", hp: { method: "average", rolls: {}, adjust: 3 } });
    expect(hitPoints(c, reg).max).toBe(12 + 8 + 2 + 3);
  });
});

describe("skills", () => {
  it("background skills are fixed; class choice slot limits picks to its list", () => {
    let c = make([["srd-5-2:fighter", 1]], { backgroundRef: "srd-5-2:soldier" });
    const slot = skillSlots(c, reg).find((s) => s.source === "class")!;
    expect(slot.count).toBe(2);
    expect(slot.from).not.toContain("Arcana");
    c = toggleSkillPick(c, "Perception", "class");
    const rows = skillRows(c, reg);
    expect(rows.find((r) => r.skill === "Athletics")).toMatchObject({ proficient: true, modifier: 2 + 2, sources: ["Soldier"] });
    expect(rows.find((r) => r.skill === "Perception")?.modifier).toBe(1 + 2);
    expect(passivePerception(c, reg)).toBe(13);
    c = toggleSkillPick(c, "Arcana", "class");
    expect(skillProblems(c, reg).join()).toMatch(/Arcana isn't on the list/);
  });
  it("expertise doubles proficiency; bards add half proficiency to other checks from level 2", () => {
    let c = make([["srd-5-2:bard", 2]], { backgroundRef: "srd-5-2:sage" });
    c = toggleExpertise(c, "Arcana");
    const rows = skillRows(c, reg);
    expect(rows.find((r) => r.skill === "Arcana")?.modifier).toBe(0 + 4);
    expect(rows.find((r) => r.skill === "Stealth")?.modifier).toBe(2 + 1); // Jack of All Trades
  });
  it("flags picks that duplicate a fixed proficiency", () => {
    const c = toggleSkillPick(make([["srd-5-2:fighter", 1]], { backgroundRef: "srd-5-2:soldier" }), "Athletics", "class");
    expect(skillProblems(c, reg).join()).toMatch(/Already proficient/);
  });
});
