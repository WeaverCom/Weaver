import { describe, expect, it } from "vitest";
import srd51 from "../../packs/srd-5-1/pack.json";
import srd52 from "../../packs/srd-5-2/pack.json";
import { DEFAULT_GEN, validateSpeciesBonus } from "./abilities";
import { abilityGenOf, levelUp, newCharacter, optionalFeatureSlots, setAbilityGen, setSpecies } from "./character";
import { allPendingChoices } from "./choices";
import { featOptions, featSlots } from "./feats";
import { convertDataFiles } from "./formats/importCommunity";
import { resources } from "./play";
import { ContentRegistry } from "./registry";
import { availableRulesets, matchesRuleset, packFitsRuleset, rulesetDef, usedFirst } from "./rulesets";
import { Pack } from "./schema";
import { castingSources, spellSlots } from "./spellcasting";

const core14 = Pack.parse(srd51);
const reg = ContentRegistry.from([core14]);
const base = { str: 15, dex: 12, con: 14, int: 16, wis: 13, cha: 14 };
const make = (levels: [string, number][], r = reg) => {
  let c = setAbilityGen(newCharacter("Old", "5e-2014"), { ...DEFAULT_GEN, method: "manual", base });
  for (const [cls, n] of levels) for (let i = 0; i < n; i++) c = levelUp(c, `srd-5-1:${cls}`, r);
  return c;
};

describe("2014 rules from the SRD 5.1 pack", () => {
  it("prepared casters prepare ability modifier + level (paladin: half level)", () => {
    expect(castingSources(make([["wizard", 3]]), reg)[0]).toMatchObject({ prepared: 3 + 3, cantrips: 3, maxSpellLevel: 2 });
    expect(castingSources(make([["paladin", 1]]), reg)).toEqual([]); // no casting at paladin 1 in 2014
    expect(castingSources(make([["paladin", 2]]), reg)[0]).toMatchObject({ prepared: 2 + 1, maxSpellLevel: 1 });
  });
  it("half casters round down for multiclass slots; known casters use their table", () => {
    expect(spellSlots(make([["paladin", 2]]), reg).slots).toEqual([2]);
    // Paladin 3 (1) + Wizard 1 (1) = caster level 2. Needs STR 13 + CHA 13 / INT 13.
    expect(
      spellSlots(
        make([
          ["paladin", 3],
          ["wizard", 1],
        ]),
        reg,
      ).slots,
    ).toEqual([3]);
    expect(castingSources(make([["bard", 3]]), reg)[0]).toMatchObject({ prepared: 6, cantrips: 2 });
  });
  it("subclasses come at 2014 levels; ASI or a feat at 4", () => {
    expect(reg.getKind("srd-5-1:cleric", "class")?.subclassLevel).toBe(1);
    const c = make([["fighter", 4]]);
    const ids = featOptions(c, featSlots(c, reg)[0], reg)
      .filter((o) => !o.blockers.length)
      .map((o) => o.feat.id);
    expect(ids).toEqual(expect.arrayContaining(["ability-score-improvement", "grappler"]));
    expect(optionalFeatureSlots(c, reg).find((s) => s.group === "Fighting Style")?.options.length).toBeGreaterThan(3);
  });
  it("species and subrace give ability increases; Half-Elf's choice is validated", () => {
    let c = setSpecies(make([["fighter", 1]]), "srd-5-1:dwarf", "hill-dwarf", reg);
    expect(abilityGenOf(c).speciesBonus).toEqual({ con: 2, wis: 1 });
    expect(c.abilityScores.con).toBe(16);
    c = setSpecies(c, "srd-5-1:half-elf", undefined, reg);
    const sources = [reg.getKind("srd-5-1:half-elf", "species")?.abilityBonuses];
    expect(validateSpeciesBonus(abilityGenOf(c), sources).join()).toMatch(/Choose 2/);
    c = setAbilityGen(c, { ...abilityGenOf(c), speciesBonus: { cha: 2, str: 1, con: 1 } });
    expect(validateSpeciesBonus(abilityGenOf(c), sources)).toEqual([]);
    expect(allPendingChoices(c, reg).some((i) => i.id === "abilities")).toBe(false);
  });
  it("2014 resources: Channel Divinity grows, Ki recharges on a short rest", () => {
    expect(resources(make([["cleric", 6]]), reg).find((r) => r.name === "Channel Divinity")).toMatchObject({ max: 2, recharge: "short" });
    expect(resources(make([["monk", 2]]), reg).find((r) => r.name === "Ki Points")).toMatchObject({ max: 2, recharge: "short" });
  });
});

describe("rulesets are data", () => {
  it("known rulesets have rules; unknown ids get defaults", () => {
    expect(rulesetDef("5e-2014").abilityIncreases).toBe("species");
    expect(rulesetDef("5e-2026")).toMatchObject({ id: "5e-2026", abilityIncreases: "background" });
  });
  it("lists rulesets from packs and matches compatible packs", () => {
    const manifests = [{ ruleset: "5e-2024" }, { ruleset: "5e-2014" }, { ruleset: "my-rules", compatibleWith: ["5e-2024"] }];
    expect(availableRulesets(manifests).map((r) => r.id)).toEqual(["5e-2024", "5e-2014", "my-rules"]);
    // Each says in a line what sets it apart; one people made says what its pack does.
    const made = { id: "my-rules", ruleset: "my-rules", name: "Mine", description: "Short and silly." };
    expect(availableRulesets([...manifests, made]).map((r) => r.about)).toEqual([expect.any(String), expect.any(String), "Short and silly."]);
    // Among many, those in use come first, and a search takes any words in any order.
    const many = ["zeta", "Órbita", "alfa"].map((name) => ({ id: name, name, abilityIncreases: "background" as const }));
    expect(usedFirst([...many, rulesetDef("5e-2014")], ["zeta", "zeta"]).map((r) => r.id)).toEqual(["zeta", "5e-2014", "alfa", "Órbita"]);
    expect(["orb", "SPACE orbita", "", "alfa"].map((q) => matchesRuleset({ name: "Órbita", about: "Lost in space" }, q))).toEqual([true, true, true, false]);
    expect(packFitsRuleset(manifests[2], "5e-2024")).toBe(true);
    expect(packFitsRuleset(manifests[1], "5e-2024")).toBe(false);
  });
  it("a 2024 character never sees 2014 content", () => {
    const reg24 = ContentRegistry.from([Pack.parse(srd52), core14].filter((p) => packFitsRuleset(p.manifest, "5e-2024")));
    expect(reg24.all("class").every((c) => c.packId === "srd-5-2")).toBe(true);
  });
});

describe("2014 imports", () => {
  it("convert 2014-format races with subraces and 2014 casters against the SRD 5.1 core", () => {
    const files = [
      {
        race: [{ name: "Stoneborn", source: "HB", size: ["M"], speed: 25, ability: [{ con: 2 }], entries: [{ type: "entries", name: "Stone Skin", entries: ["Tough."] }] }],
        subrace: [
          { raceName: "Stoneborn", raceSource: "HB", ability: [{ str: 1 }], entries: [{ type: "entries", name: "Base", entries: ["x"] }] },
          { name: "Deep", raceName: "Stoneborn", raceSource: "HB", ability: [{ wis: 1 }], entries: [{ type: "entries", name: "Darkvision", entries: ["120 ft."] }] },
        ],
        class: [
          {
            name: "Warden",
            source: "HB",
            hd: { faces: 10 },
            proficiency: ["str", "wis"],
            casterProgression: "1/2",
            spellcastingAbility: "wis",
            preparedSpells: "<$level$> / 2 + <$wis_mod$>",
            multiclassing: { requirements: { str: 13, wis: 13 } },
            classFeatures: [],
          },
        ],
      },
    ];
    const r = convertDataFiles(files, core14);
    expect(r.pack.manifest.ruleset).toBe("5e-2014");
    const sp = r.pack.content.find((e) => e.name === "Stoneborn");
    expect(sp).toMatchObject({ abilityBonuses: { fixed: { con: 2, str: 1 } }, variants: [{ name: "Deep Stoneborn", abilityBonuses: { fixed: { wis: 1 } } }] });
    expect(sp?.kind === "species" && sp.traits.map((t) => t.name)).toEqual(["Stone Skin", "Base"]);
    const cls = r.pack.content.find((e) => e.name === "Warden");
    expect(cls).toMatchObject({ primaryAbilities: ["str", "wis"], spellcasting: { progression: "half-floor", preparedFormula: { levelDivisor: 2 } } });
  });
});
