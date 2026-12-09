import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { chooseOptionalFeature, levelUp, newCharacter, optionalFeatureSlots, pendingChoices, removeOptionalFeature, setAbilityGen } from "./character";
import { DEFAULT_GEN } from "./abilities";
import { ContentRegistry } from "./registry";
import { knownByLevel, Pack } from "./schema";
import { convertDataFiles } from "./formats/importCommunity";

const core = Pack.parse(srd);
const reg = ContentRegistry.from([core]);
const warlock = (level: number) => {
  let c = setAbilityGen(newCharacter("W"), { ...DEFAULT_GEN, method: "manual", base: { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 16 } });
  for (let i = 0; i < level; i++) c = levelUp(c, "srd-5-2:warlock", reg);
  return c;
};

describe("option progressions", () => {
  it("normalizes the community data format progressions", () => {
    expect(knownByLevel({ 3: 3, 7: 5 }).slice(0, 8)).toEqual([0, 0, 3, 3, 3, 3, 5, 5]);
    expect(knownByLevel([1, 3]).slice(0, 4)).toEqual([1, 3, 3, 3]);
  });
});

describe("eldritch invocations (core)", () => {
  it("owes 1 at level 1 and 3 at level 2, filters by level prerequisite", () => {
    const l1 = optionalFeatureSlots(warlock(1), reg)[0];
    expect(l1).toMatchObject({ group: "Eldritch Invocations", allowed: 1 });
    // Agonizing Blast needs Warlock 2
    expect(l1.options).not.toContain("srd-5-2:agonizing-blast");
    const l2 = optionalFeatureSlots(warlock(2), reg)[0];
    expect(l2.allowed).toBe(3);
    expect(l2.options).toContain("srd-5-2:agonizing-blast");
  });

  it("choosing fills the slot; non-repeatable options disappear; pending choices update", () => {
    let c = warlock(2);
    let slot = optionalFeatureSlots(c, reg)[0];
    c = chooseOptionalFeature(c, slot, "srd-5-2:devils-sight");
    slot = optionalFeatureSlots(c, reg)[0];
    expect(slot.chosen).toEqual(["srd-5-2:devils-sight"]);
    expect(slot.options).not.toContain("srd-5-2:devils-sight");
    expect(pendingChoices(c, reg).find((p) => p.type === "optional-feature")).toMatchObject({ remaining: 2 });
    c = removeOptionalFeature(c, slot, "srd-5-2:devils-sight");
    expect(optionalFeatureSlots(c, reg)[0].chosen).toEqual([]);
  });

  it("rejects choosing past the limit", () => {
    let c = warlock(1);
    c = chooseOptionalFeature(c, optionalFeatureSlots(c, reg)[0], optionalFeatureSlots(c, reg)[0].options[0]);
    const slot = optionalFeatureSlots(c, reg)[0];
    expect(() => chooseOptionalFeature(c, slot, slot.options[0])).toThrow(/No Eldritch Invocations left/);
  });
});

describe("imported subclass options (maneuvers)", () => {
  // Invented fixture in community-format shape.
  const files = [
    {
      subclass: [
        {
          name: "Tactician",
          shortName: "Tactician",
          source: "HB",
          className: "Fighter",
          classSource: "XPHB",
          subclassFeatures: [],
          optionalfeatureProgression: [{ name: "Maneuvers", featureType: ["MV:B"], progression: { 3: 3, 7: 5 } }],
        },
      ],
      optionalfeature: [
        { name: "Feint Step", source: "HB", featureType: ["MV:B"], entries: ["Step and feint."] },
        { name: "Late Trick", source: "HB", featureType: ["MV:B"], prerequisite: [{ level: { level: 7, class: { name: "Fighter" } } }], entries: ["x"] },
      ],
    },
  ];
  it("gives a level-3 fighter with the imported subclass 3 maneuver picks", () => {
    const r = convertDataFiles(files, core);
    const reg2 = ContentRegistry.from([core, r.pack]);
    let c = newCharacter("F");
    for (let i = 0; i < 3; i++) c = levelUp(c, "srd-5-2:fighter", reg2);
    c = { ...c, classes: c.classes.map((cl) => ({ ...cl, subclassRef: `${r.pack.manifest.id}:tactician` })) };
    const slot = optionalFeatureSlots(c, reg2).find((s) => s.group === "Maneuvers")!;
    expect(slot.allowed).toBe(3);
    expect(slot.options.map((o) => o.split(":")[1])).toEqual(["feint-step"]);
  });
});
