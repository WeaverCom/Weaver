import { describe, expect, it } from "vitest";
import { validatePack } from "./authoring";
import { newCharacter } from "./character";
import { rollFormula, parseDice } from "./dice";
import { evalFormula } from "./formula";
import { ContentRegistry } from "./registry";
import { idFor, idProblem, newRulesetPack, SYSTEM_PRESETS } from "./rulesetMaker";
import { Entity, Pack, type EntityInput } from "./schema";
import {
  checkSystem,
  dropFeature,
  findSystem,
  groupSlots,
  makeRoll,
  pickFeature,
  restSystem,
  rollSpecs,
  rollStats,
  sectionsOf,
  setLevel,
  setStat,
  systemModel,
  systemProblems,
  trackStates,
} from "./system";
import { addBlock, hasBlock, SYSTEM_BLOCKS, type System } from "./systemBlocks";

const systemIn = (p: Pack) => p.content.find((e): e is System => e.kind === "system")!;

describe("pieces of a game system", () => {
  it("every piece works on every starting shape, and all of them together", () => {
    for (const preset of SYSTEM_PRESETS) {
      const pack = newRulesetPack("x", "X", { kind: "system", preset: preset.id });
      let system = systemIn(pack);
      let entries: Entity[] = pack.content.filter((e) => e.kind !== "system");
      for (const b of SYSTEM_BLOCKS) {
        const alone = addBlock(systemIn(pack), entries, b);
        expect(checkSystem(alone.system), `${preset.id} + ${b.id}`).toEqual([]);
        const next = addBlock(system, entries, b);
        system = next.system;
        entries = [...entries, ...next.entries];
        expect(hasBlock(system, entries, b), `${preset.id} has ${b.id}`).toBe(true);
        expect(addBlock(system, entries, b)).toEqual({ system, entries: [] });
      }
      expect(validatePack({ ...pack, content: [system, ...entries] }, []).errors, preset.id).toEqual([]);
    }
  });
  it("a piece with a page of its own keeps the pages the sheet had", () => {
    const sys = systemIn(newRulesetPack("x", "X", { kind: "system", preset: "simple" }));
    const before = sectionsOf(sys as never).map((s) => s.id);
    const { system } = addBlock(sys, [], SYSTEM_BLOCKS.find((b) => b.id === "ship")!);
    expect(system.sections.map((s) => s.id)).toEqual([...before, "ship"]);
  });
});

describe("naming a ruleset", () => {
  it("any name gives a valid id, even one letter, none, or a very long one", () => {
    for (const name of ["a", "漢字", "!!!", "É", "x".repeat(200), "a ".repeat(60)]) {
      const id = idFor(name, []);
      expect(idProblem(id, []), name).toBeUndefined();
      expect(() => newRulesetPack(id, name, { kind: "system", preset: "simple" })).not.toThrow();
      expect(() => newRulesetPack(id, name, { kind: "variant", basedOn: "5e-2024" })).not.toThrow();
    }
    expect(idFor("a", ["a"])).toBe("a-2");
  });
  it("says why an id won't do", () => {
    expect(idProblem("", [])).toBeTruthy();
    expect(idProblem("no spaces", [])).toMatch(/lowercase/);
    expect(idProblem("a", ["a"])).toMatch(/taken/);
    expect(idProblem("a".repeat(42), [])).toMatch(/41/);
  });
});

describe("what a system can do", () => {
  const setup = (sys: Partial<Extract<EntityInput, { kind: "system" }>>, entries: EntityInput[] = []) => {
    const base = newRulesetPack("t", "T", { kind: "system", preset: "blank" });
    const pack = Pack.parse({ manifest: base.manifest, content: [Entity.parse({ ...base.content[0], ...sys }), ...entries] });
    const reg = ContentRegistry.from([pack]);
    return { reg, sys: findSystem(reg)!, hero: newCharacter("Pip", "t") };
  };
  const feat = (id: string, more: object): EntityInput => ({ kind: "feat", id, name: id, description: "", tags: [], category: "x", ...more }) as EntityInput;
  const might = { id: "might", name: "Might", min: 0, max: 10, default: 2 };

  it("formulas branch, count steps and read what a character has", () => {
    expect(evalFormula("if(@a > 2, 10, 5)", { a: 3 })).toEqual({ ok: true, value: 10 });
    expect(evalFormula("steps(@level, 3, 7, 12)", { level: 8 })).toEqual({ ok: true, value: 2 });
    expect(evalFormula("clamp(@a, 0, 5)", { a: 9 })).toEqual({ ok: true, value: 5 });
    expect(evalFormula("1 + @has_mage")).toEqual({ ok: true, value: 1 });
    expect(evalFormula("constructor(1)").ok).toBe(false);
  });

  it("effects add, multiply, set and limit, in that order", () => {
    const fx = (value: string, op?: string) => feat(`f${op ?? "add"}`.toLowerCase(), { systemEffects: [{ target: "derived:speed", value, ...(op ? { op } : {}) }] });
    const { reg, sys, hero } = setup({ derived: [{ id: "speed", name: "Speed", formula: "5" }], groups: [{ id: "g", name: "G", count: "9" }] }, [
      fx("1"),
      fx("2", "multiply"),
      fx("10", "atMost"),
      fx("3", "set"),
    ]);
    const speed = (...ids: string[]) =>
      systemModel(
        ids.reduce((c, id) => pickFeature(c, sys, reg, "g", `t:${id}`), hero),
        sys,
        reg,
      ).vars.speed;
    expect(speed("fadd")).toBe(6);
    expect(speed("fmultiply", "fadd")).toBe(12);
    expect(speed("fmultiply", "fadd", "fatmost")).toBe(10);
    expect(speed("fmultiply", "fadd", "fset")).toBe(3);
  });

  it("an effect can depend on a derived number", () => {
    const { reg, sys, hero } = setup(
      { stats: [might], derived: [{ id: "twice", name: "Twice", formula: "@might * 2" }], tracks: [{ id: "hp", name: "HP", max: "5" }], groups: [{ id: "g", name: "G" }] },
      [feat("tough", { systemEffects: [{ target: "track:hp", value: "@twice" }] })],
    );
    expect(trackStates(pickFeature(hero, sys, reg, "g", "t:tough"), sys, reg)[0].max).toBe(9);
  });

  it("features have prices, requirements and repeats", () => {
    const { reg, sys, hero } = setup({ levels: { max: 5 }, groups: [{ id: "g", name: "G", count: "2" }] }, [
      feat("flaw", { systemCost: -1 }),
      feat("big", { systemCost: 3 }),
      feat("again", { repeatable: true }),
      feat("later", { systemRequires: "@level >= 3 && @has_flaw" }),
    ]);
    const pick = (c: typeof hero, id: string) => pickFeature(c, sys, reg, "g", `t:${id}`);
    expect(() => pick(hero, "big")).toThrow();
    expect(groupSlots(pick(pick(hero, "flaw"), "big"), sys, reg)[0].used).toBe(2);
    const twice = pick(pick(hero, "again"), "again");
    expect(twice.sys.picks).toHaveLength(2);
    expect(dropFeature(twice, "g", "t:again").sys.picks).toHaveLength(1);
    expect(() => pick(hero, "later")).toThrow(/requirement/);
    const ready = pick(setLevel(pick(hero, "flaw"), sys, 3), "later");
    expect(systemProblems(setLevel(ready, sys, 1), sys, reg).join()).toMatch(/later/);
  });

  it("a roll pays its cost, changes tracks with its result, and grows its die", () => {
    const { reg, sys, hero } = setup({
      stats: [might],
      tracks: [
        { id: "mana", name: "Mana", max: "3" },
        { id: "stress", name: "Stress", max: "20", start: "empty" },
      ],
      rolls: [
        {
          id: "cast",
          name: "Cast",
          dice: "1d{4 + @might * 2}",
          costs: [{ track: "mana", amount: "2" }],
          changes: [{ track: "stress", amount: "@total" }],
          outcomes: [{ min: 5, label: "Hot", changes: [{ track: "stress", amount: "1" }] }],
        },
        { id: "breathe", name: "Breathe", mode: "action", changes: [{ track: "mana", amount: "5" }], when: "@mana < 3" },
      ],
    });
    expect(rollSpecs(hero, sys, reg)[0].text).toBe("1d8");
    expect(rollSpecs(hero, sys, reg)[1].hidden).toBe(true);
    const done = makeRoll(hero, sys, reg, "cast", (faces) => faces)!;
    expect(done.character.sys.tracks).toMatchObject({ mana: 1, stress: 9 });
    expect(done.changed).toEqual([
      { track: "mana", name: "Mana", by: -2 },
      { track: "stress", name: "Stress", by: 8 },
      { track: "stress", name: "Stress", by: 1 },
    ]);
    expect(() => makeRoll(done.character, sys, reg, "cast", () => 1)).toThrow(/Mana/);
    expect(makeRoll(done.character, sys, reg, "breathe", () => 1)!.character.sys.tracks.mana).toBe(3);
  });

  it("dice can keep the highest or lowest", () => {
    const seq =
      (...n: number[]) =>
      () =>
        n.shift()!;
    expect(rollFormula(parseDice("4d6k3 + 1")!, seq(1, 6, 5, 4)).total).toBe(16);
    expect(rollFormula(parseDice("2d20kl1")!, seq(15, 4)).total).toBe(4);
    const { reg, sys, hero } = setup({ stats: [might], rolls: [{ id: "r", name: "R", dice: "{@might + 1}d10k{@might}" }] });
    expect(rollSpecs(hero, sys, reg)[0].text).toBe("3d10k2");
    expect(makeRoll(hero, sys, reg, "r", seq(3, 9, 5))!.report.total).toBe(14);
  });

  it("ones can cancel successes, stats can be rolled, a rest can give back a part", () => {
    const { reg, sys, hero } = setup({
      statMethod: "roll",
      statDice: "2d4",
      stats: [might],
      tracks: [{ id: "hp", name: "HP", max: "10" }],
      rests: [{ id: "nap", name: "Nap", restores: [{ track: "hp", amount: "@might" }] }],
      rolls: [{ id: "p", name: "P", mode: "pool", pool: { count: "4", die: 10, successAt: 8, onesCancel: true } }],
    });
    const seq = [9, 8, 1, 4];
    expect(makeRoll(hero, sys, reg, "p", () => seq.shift()!)!.report.total).toBe(1);
    expect(systemProblems(hero, sys, reg)).toHaveLength(1);
    expect(rollStats(hero, sys, () => 3).sys.stats.might).toBe(6);
    const hurt = { ...hero, sys: { ...hero.sys, tracks: { hp: 1 } } };
    expect(restSystem(setStat(hurt, sys, "might", 4), sys, "nap", reg).sys.tracks.hp).toBe(5);
  });

  it("says what's wrong with the new parts", () => {
    const { sys } = setup({
      tracks: [{ id: "hp", name: "HP", max: "10" }],
      rests: [{ id: "nap", name: "Nap", restores: [{ track: "nope", amount: "1" }] }],
      rolls: [{ id: "r", name: "R", dice: "1d{@ghost}", costs: [{ track: "hp", amount: "@total" }], when: "@has_anything" }],
    });
    const problems = checkSystem(sys).join("\n");
    expect(problems).toMatch(/nope/);
    expect(problems).toMatch(/@ghost/);
    expect(problems).toMatch(/@total/);
    expect(problems).not.toMatch(/has_anything/);
  });
});
