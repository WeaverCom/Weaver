import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { DEFAULT_GEN } from "./abilities";
import { levelUp, newCharacter, setAbilityGen } from "./character";
import { convertDataFiles } from "./formats/importCommunity";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import { addSpell, castingSources, removeSpell, spellOptions, spellProblems, spellSlots } from "./spellcasting";

const core = Pack.parse(srd);
const reg = ContentRegistry.from([core]);
const base = { str: 13, dex: 14, con: 14, int: 16, wis: 13, cha: 16 };
const make = (levels: [string, number][], r = reg) => {
  let c = setAbilityGen(newCharacter("S"), { ...DEFAULT_GEN, method: "manual", base });
  for (const [cls, n] of levels) for (let i = 0; i < n; i++) c = levelUp(c, `srd-5-2:${cls}`, r);
  return c;
};

describe("spell slots", () => {
  it("single classes match their tables", () => {
    expect(spellSlots(make([["wizard", 5]]), reg).slots).toEqual([4, 3, 2]);
    expect(spellSlots(make([["paladin", 1]]), reg).slots).toEqual([2]); // 2024: half casters from level 1
    expect(spellSlots(make([["fighter", 5]]), reg).slots).toEqual([]);
  });
  it("multiclass adds caster levels (half rounded up)", () => {
    // Paladin 3 (2) + Cleric 2 (2) = caster level 4
    expect(
      spellSlots(
        make([
          ["paladin", 3],
          ["cleric", 2],
        ]),
        reg,
      ).slots,
    ).toEqual([4, 3]);
  });
  it("pact magic stays separate", () => {
    const s = spellSlots(
      make([
        ["warlock", 5],
        ["wizard", 1],
      ]),
      reg,
    );
    expect(s.pact).toEqual({ count: 2, level: 3 });
    expect(s.slots).toEqual([2]);
  });
});

describe("casting sources and picks", () => {
  it("wizard 3: save DC, attack, limits, max spell level 2", () => {
    const [w] = castingSources(make([["wizard", 3]]), reg);
    expect(w).toMatchObject({ saveDc: 8 + 2 + 3, attackBonus: 5, cantrips: 3, prepared: 6, maxSpellLevel: 2 });
  });
  it("multiclass prepares as if single-classed: Paladin 3 only up to 1st level", () => {
    const srcs = castingSources(
      make([
        ["paladin", 3],
        ["cleric", 2],
      ]),
      reg,
    );
    expect(srcs.find((s) => s.name === "Paladin")?.maxSpellLevel).toBe(1);
  });
  it("adds from the class list only, enforces limits, removes", () => {
    let c = make([["wizard", 1]]);
    const [w] = castingSources(c, reg);
    const opts = spellOptions(c, w, "prepared", reg);
    expect(opts.every((s) => s.level === 1 && s.classRefs.includes("srd-5-2:wizard"))).toBe(true);
    expect(opts.some((s) => s.id === "cure-wounds")).toBe(false);
    for (const s of opts.slice(0, 4)) c = addSpell(c, w, "prepared", s.ref, reg);
    expect(() => addSpell(c, w, "prepared", opts[4].ref, reg)).toThrow(/No more prepared/);
    c = removeSpell(c, w, opts[0].ref);
    expect(c.spells).toHaveLength(3);
    expect(spellProblems(c, reg)).toEqual([]);
  });
});

describe("imported third caster (Eldritch Knight style)", () => {
  // Invented fixture in community-format shape.
  const files = [
    {
      subclass: [
        {
          name: "Spellblade",
          shortName: "Spellblade",
          source: "HB",
          className: "Fighter",
          classSource: "XPHB",
          casterProgression: "1/3",
          spellcastingAbility: "int",
          cantripProgression: [0, 0, 2, 2, 2, 2, 2, 2, 2, 3],
          preparedSpellsProgression: [0, 0, 3, 4, 4, 4, 5],
          subclassFeatures: ["Spellblade|Fighter|XPHB|Spellblade|HB|3"],
        },
      ],
      subclassFeature: [
        {
          name: "Spellblade",
          className: "Fighter",
          classSource: "XPHB",
          subclassShortName: "Spellblade",
          subclassSource: "HB",
          source: "HB",
          level: 3,
          entries: ["You learn spells from the Wizard spell list."],
        },
      ],
    },
  ];
  it("gets third-caster slots and the Wizard list", () => {
    const r = convertDataFiles(files, core);
    const reg2 = ContentRegistry.from([core, r.pack]);
    let c = make([["fighter", 3]], reg2);
    c = { ...c, classes: c.classes.map((cl) => ({ ...cl, subclassRef: `${r.pack.manifest.id}:spellblade` })) };
    expect(spellSlots(c, reg2).slots).toEqual([2]);
    const [src] = castingSources(c, reg2);
    expect(src).toMatchObject({ name: "Spellblade", spellListRef: "srd-5-2:wizard", cantrips: 2, prepared: 3, maxSpellLevel: 1 });
  });
});
