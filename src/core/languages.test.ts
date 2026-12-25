import { describe, expect, it } from "vitest";
import srd51 from "../../packs/srd-5-1/pack.json";
import srd52 from "../../packs/srd-5-2/pack.json";
import { template } from "./authoring";
import { Character, levelUp, newCharacter, setBackground, setSpecies } from "./character";
import { allPendingChoices } from "./choices";
import { fitBackgroundPlace, knownLanguages, languageSlots, languagesFromText, languagesLeft, pickLanguage, startingKinds, unpickLanguage } from "./languages";
import { languageAt, LoreEntry } from "./lore";
import { quickStart } from "./quickstart";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import { deriveSheet } from "./sheet";

const reg = ContentRegistry.from([Pack.parse(srd52)]);
const reg14 = ContentRegistry.from([Pack.parse(srd51)]);
const names = (c: Character, r: ContentRegistry) => knownLanguages(c, r).map((l) => l.name);
const open = (c: Character, r: ContentRegistry) => allPendingChoices(c, r).filter((p) => p.section === "languages");

describe("languages, 2024 rules", () => {
  it("gives Common and two standard languages of the player's choice", () => {
    let c = newCharacter("L");
    expect(names(c, reg)).toEqual(["Common"]);
    const [slot] = languageSlots(c, reg);
    expect(slot).toMatchObject({ source: "ruleset", count: 2, picked: [] });
    const offered = slot.options.map((l) => l.name);
    expect(offered).toContain("Elvish");
    expect(offered).not.toContain("Common");
    expect(offered).not.toContain("Infernal");
    expect(open(c, reg)).toMatchObject([{ remaining: 2 }]);

    c = pickLanguage(c, reg, "ruleset", "Elvish");
    expect(pickLanguage(c, reg, "ruleset", "Elvish")).toBe(c); // Known already.
    expect(pickLanguage(c, reg, "ruleset", "Infernal")).toBe(c); // Not on this list.
    c = pickLanguage(c, reg, "ruleset", "Orc");
    expect(pickLanguage(c, reg, "ruleset", "Giant")).toBe(c); // Full.
    expect(deriveSheet(c, reg).proficiencies.languages).toEqual(["Common", "Elvish", "Orc"]);
    expect(open(c, reg)).toEqual([]);
    expect(names(unpickLanguage(c, "ruleset", "Elvish"), reg)).toEqual(["Common", "Orc"]);
  });

  it("adds what class features give at their level, and drops the choice with the feature", () => {
    const rogue = levelUp(newCharacter("R"), "srd-5-2:rogue", reg);
    expect(names(rogue, reg)).toEqual(["Common", "Thieves' Cant"]);
    expect(languageSlots(rogue, reg).map((s) => s.count)).toEqual([2, 1]);
    const one = levelUp(newCharacter("R"), "srd-5-2:ranger", reg);
    let two = levelUp(one, "srd-5-2:ranger", reg);
    const deft = languageSlots(two, reg)[1];
    expect(deft.count).toBe(2);
    two = pickLanguage(two, reg, deft.source, "Sylvan");
    expect(names(two, reg)).toContain("Sylvan");
    expect(names({ ...two, classes: one.classes }, reg)).not.toContain("Sylvan");
  });

  it("keeps languages written in by hand, without repeating one", () => {
    let c = newCharacter("H");
    c = { ...c, custom: { ...c.custom, proficiencies: { ...c.custom.proficiencies, languages: ["common", "Old Tongue"] } } };
    expect(names(c, reg)).toEqual(["Common", "Old Tongue"]);
  });

  it("quick build leaves no language to choose", () => {
    for (const cls of ["rogue", "druid", "ranger"]) expect(open(quickStart(newCharacter("Q"), `srd-5-2:${cls}`, reg), reg)).toEqual([]);
  });

  it("offers the kinds a campaign adds, for the starting choice only", () => {
    expect(startingKinds("5e-2024", reg)).toEqual({ own: ["standard"], others: ["rare"] });
    const ranger = levelUp(levelUp(newCharacter("R"), "srd-5-2:ranger", reg), "srd-5-2:ranger", reg);
    const [plain, deft] = languageSlots(ranger, reg);
    const [more, same] = languageSlots(ranger, reg, ["rare"]);
    expect(plain.options.map((l) => l.name)).not.toContain("Infernal");
    // The ruleset's own come first, and none twice.
    expect(more.options.slice(0, plain.options.length)).toEqual(plain.options);
    expect(more.options.map((l) => l.name)).toContain("Infernal");
    expect(new Set(more.options).size).toBe(more.options.length);
    expect(same.options).toEqual(deft.options);
    const c = pickLanguage(ranger, reg, "ruleset", "Infernal", ["rare"]);
    // Kept when the campaign stops allowing it.
    expect(languageSlots(c, reg)[0].picked).toEqual(["Infernal"]);
    expect(names(c, reg)).toContain("Infernal");
  });

  it("asks for nothing when no pack has languages", () => {
    const bare = ContentRegistry.from([Pack.parse({ ...srd52, content: srd52.content.filter((e) => e.kind !== "language") })]);
    expect(open(newCharacter("B"), bare)).toEqual([]);
    expect(names(newCharacter("B"), bare)).toEqual(["Common"]);
  });
});

describe("languages, 2014 rules", () => {
  it("come from the species, its lineage and the background", () => {
    let c = setSpecies(newCharacter("E", "5e-2014"), "srd-5-1:elf", "high-elf", reg14);
    expect(names(c, reg14)).toEqual(["Common", "Elvish"]);
    expect(startingKinds("5e-2014", reg14)).toBeUndefined(); // No starting choice to add to.
    expect(languageSlots(c, reg14).map((s) => s.count)).toEqual([1]);
    c = setBackground(c, "srd-5-1:acolyte");
    expect(languageSlots(c, reg14).map((s) => s.count)).toEqual([1, 2]);
    // Any language, but never a secret one.
    const offered = languageSlots(c, reg14)[0].options.map((l) => l.name);
    expect(offered).toContain("Infernal");
    expect(offered).not.toContain("Druidic");
  });

  it("every language the core packs give has an entry", () => {
    for (const p of [srd51, srd52]) {
      const known = new Set(p.content.filter((e) => e.kind === "language").map((e) => e.name));
      const given = [...JSON.stringify(p.content).matchAll(/"languages":\{"fixed":(\[[^\]]*\])/g)].flatMap((m) => JSON.parse(m[1]) as string[]);
      expect(given.length).toBeGreaterThan(0);
      expect(given.filter((n) => !known.has(n))).toEqual([]);
    }
  });
});

describe("characters from before languages were chosen", () => {
  const { languages: _l, ...old } = { ...levelUp(newCharacter("O"), "srd-5-2:fighter", reg), v: 6 };

  it("aren't held back until they gain a level", () => {
    const c = Character.parse(old);
    expect(names(c, reg)).toEqual(["Common"]);
    expect(languagesLeft(languageSlots(c, reg)[0])).toBe(2);
    expect(open(c, reg)).toEqual([]);
    expect(open(levelUp(c, "srd-5-2:fighter", reg), reg)).toHaveLength(1);
  });

  it("are asked when they were still being made", () => {
    expect(open(Character.parse({ ...old, classes: [], levelLog: [] }), reg)).toHaveLength(1);
  });
});

describe("languages in other packs", () => {
  it("reads them from rules text", () => {
    expect(languagesFromText("You can speak, read, and write Common, Elvish, and one extra language of your choice.")).toEqual({
      fixed: ["Common", "Elvish"],
      choose: { count: 1, from: [], fromCategories: [] },
    });
    expect(languagesFromText("You can speak, read, and write Common and your choice of Elvish or Sylvan.")).toEqual({
      fixed: ["Common"],
      choose: { count: 1, from: ["Elvish", "Sylvan"], fromCategories: [] },
    });
    expect(languagesFromText("You can speak, read, and write Common and one other language that you and your GM agree is appropriate.")).toMatchObject({ fixed: ["Common"], choose: { count: 1 } });
    expect(languagesFromText("You can speak, read, and write Draconic or one other language of your choice.")).toEqual({ fixed: [], choose: { count: 1, from: [], fromCategories: [] } });
    expect(languagesFromText("You have darkvision.")).toBeUndefined();
  });

  it("offers a listed language no pack describes", () => {
    const pack = Pack.parse({
      manifest: { ...srd52.manifest, id: "folk", dependencies: {} },
      content: [{ ...template("species", "moth"), traits: [{ name: "Speech", description: "", languages: { fixed: [], choose: { count: 1, from: ["Elvish", "Moth Song"] } } }] }],
    });
    const both = ContentRegistry.from([Pack.parse(srd52), pack]);
    const c = setSpecies(newCharacter("M"), "folk:moth", undefined, both);
    expect(languageSlots(c, both)[1]).toMatchObject({ named: ["Moth Song"], options: [{ name: "Elvish" }] });
    expect(names(pickLanguage(c, both, "trait:Speech", "Moth Song"), both)).toEqual(["Common", "Moth Song"]);
  });
});

describe("the language of the place where the background was spent", () => {
  const place = (id: string, more: Partial<LoreEntry> = {}) => LoreEntry.parse({ id, typeId: "place", name: id, ...more });
  const world = [place("Coast", { language: "Tidespeech" }), place("Bellmouth", { parentId: "Coast" }), place("Hollow", { parentId: "Coast", language: "Elvish" }), place("Moor")];
  const from = (entryId: string, c = newCharacter("P")) => fitBackgroundPlace({ ...c, story: { ...c.story, backgroundPlace: { entryId, name: "" } } }, world);

  it("is its own, else the closest one around it", () => {
    expect(["Coast", "Bellmouth", "Hollow", "Moor", "gone"].map((id) => languageAt(world, id))).toEqual(["Tidespeech", "Tidespeech", "Elvish", undefined, undefined]);
  });

  it("is always known, besides the languages chosen, whether or not a pack describes it", () => {
    const c = from("Bellmouth");
    expect(knownLanguages(c, reg)).toContainEqual({ name: "Tidespeech", sources: ["Bellmouth"] });
    expect(languageSlots(c, reg)[0]).toMatchObject({ count: 2, picked: [] });
    expect(names(from("Moor"), reg)).toEqual(["Common"]);
  });

  it("gives back the choice that had picked it", () => {
    const c = from("Hollow", pickLanguage(pickLanguage(newCharacter("P"), reg, "ruleset", "Elvish"), reg, "ruleset", "Orc"));
    expect(names(c, reg)).toEqual(["Common", "Elvish", "Orc"]);
    expect(languageSlots(c, reg)[0].picked).toEqual(["Orc"]);
    expect(open(c, reg)).toMatchObject([{ remaining: 1 }]);
    expect(names(pickLanguage(c, reg, "ruleset", "Giant"), reg)).toEqual(["Common", "Elvish", "Orc", "Giant"]);
  });

  it("follows the world, and stays when the place can't be seen", () => {
    const c = from("Bellmouth");
    expect(fitBackgroundPlace(c, world)).toBe(c);
    expect(fitBackgroundPlace(c, [])).toBe(c);
    expect(names(fitBackgroundPlace(c, [place("Bellmouth")]), reg)).toEqual(["Common"]);
  });
});
