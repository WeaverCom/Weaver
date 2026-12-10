import { describe, expect, it } from "vitest";
import tiny from "../../examples/packs/tiny-heroes/pack.json";
import { validatePack } from "./authoring";
import { newCharacter, type Character } from "./character";
import { evalFormula, formulaNames } from "./formula";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import {
  adjustTrack,
  checkUse,
  initiativeFor,
  payUse,
  useInfo,
  levelText,
  rankBudgetFor,
  setRank,
  checkEffects,
  checkSystem,
  dropFeature,
  findSystem,
  groupSlots,
  levelForXp,
  pickFeature,
  restSystem,
  rollSpecs,
  sectionsOf,
  setField,
  setLevel,
  setStat,
  statBudgetFor,
  statProblems,
  stepsOf,
  systemCombat,
  systemModel,
  systemProblems,
  systemValues,
  tableSummary,
  trackStates,
} from "./system";
import { performRoll } from "./systemRoll";

describe("formulas", () => {
  it("do arithmetic with names, functions and precedence", () => {
    expect(evalFormula("2 + 3 * 4")).toEqual({ ok: true, value: 14 });
    expect(evalFormula("(2 + 3) * 4")).toEqual({ ok: true, value: 20 });
    expect(evalFormula("10 + @agility", { agility: 3 })).toEqual({ ok: true, value: 13 });
    expect(evalFormula("floor(@might / 2) + max(1, @luck)", { might: 5, luck: 0 })).toEqual({ ok: true, value: 3 });
    expect(evalFormula("mod(@str)", { str: 17 })).toEqual({ ok: true, value: 3 });
    expect(evalFormula("-@a + 5", { a: 2 })).toEqual({ ok: true, value: 3 });
    expect(evalFormula("7 / 2")).toEqual({ ok: true, value: 3 });
    expect(evalFormula("@h <= 2", { h: 2 })).toEqual({ ok: true, value: 1 });
    expect(evalFormula("@h > 2 && @h < 9", { h: 5 })).toEqual({ ok: true, value: 1 });
    expect(evalFormula("@a == 1 || @b != 0", { a: 0, b: 0 })).toEqual({ ok: true, value: 0 });
    expect(evalFormula("!@a + 1", { a: 0 })).toEqual({ ok: true, value: 2 });
  });
  it("never run code and report problems instead of throwing", () => {
    for (const bad of ["alert(1)", "process.exit()", "@x +", "(1 + 2", "1 / 0", "@missing", "constructor", "1 + * 2", "a".repeat(300), "[1]"]) {
      const r = evalFormula(bad, {});
      expect(r.ok, bad).toBe(false);
    }
    expect(formulaNames("@a + @b * @a")).toEqual(["a", "b"]);
  });
});

describe("a homebrew system that isn't 5e", () => {
  const pack = Pack.parse(tiny);
  const reg = ContentRegistry.from([pack]);
  const sys = findSystem(reg)!;
  const hero = (): Character => ({ ...newCharacter("Pip", "tiny-heroes") });

  it("loads from a pack and passes the author check", () => {
    expect(sys.name).toBe("Tiny Heroes");
    expect(checkSystem(sys)).toEqual([]);
    expect(validatePack(tiny, []).errors).toEqual([]);
  });
  it("works out derived numbers and tracks from the stats", () => {
    let c = setStat(setStat(hero(), sys, "brawn", 2), sys, "wits", 3);
    const { vars, derived } = systemValues(c, sys);
    expect(vars.brawn).toBe(2);
    expect(derived.find((d) => d.id === "defense")!.value).toBe(10);
    expect(derived.find((d) => d.id === "carry")!.value).toBe(8);
    const health = trackStates(c, sys).find((t) => t.id === "health")!;
    expect(health).toMatchObject({ max: 10, current: 10 });
    c = adjustTrack(c, sys, "health", -4);
    expect(trackStates(c, sys).find((t) => t.id === "health")!.current).toBe(6);
    expect(trackStates(adjustTrack(c, sys, "health", -99), sys).find((t) => t.id === "health")!.current).toBe(0);
    expect(trackStates(adjustTrack(c, sys, "health", 99), sys).find((t) => t.id === "health")!.current).toBe(10);
  });
  it("rests refill only the tracks that come back after them", () => {
    let c = adjustTrack(adjustTrack(hero(), sys, "health", -3), sys, "luck", -2);
    c = restSystem(c, sys, "night");
    const t = (id: string) => trackStates(c, sys).find((x) => x.id === id)!.current;
    expect(t("health")).toBe(6);
    expect(t("luck")).toBe(1);
    c = restSystem(c, sys, "dawn");
    expect(t("luck")).toBe(3);
  });
  it("builds roll text from the dice and the bonus", () => {
    const c = setStat(hero(), sys, "charm", 2);
    expect(rollSpecs(c, sys).find((r) => r.id === "charm_roll")).toMatchObject({ text: "2d6+2", bonus: 2 });
    expect(rollSpecs(hero(), sys).find((r) => r.id === "charm_roll")!.text).toBe("2d6");
  });
  it("keeps stats within their limits and checks the point budget", () => {
    let c = setStat(hero(), sys, "brawn", 99);
    expect(c.sys.stats.brawn).toBe(3);
    expect(statProblems(c, sys).join()).toMatch(/2 stat points left/);
    c = setStat(setStat(c, sys, "wits", 2), sys, "charm", 0);
    expect(statProblems(c, sys)).toEqual([]);
    expect(statProblems(setStat(c, sys, "charm", 3), sys).join()).toMatch(/spent 8/);
  });
  it("takes features from a group, up to the count", () => {
    let c = hero();
    const slot = groupSlots(c, sys, reg)[0];
    expect(slot).toMatchObject({ id: "perks", count: 2 });
    expect(slot.options.map((o) => o.name).sort()).toEqual(["Never give up", "Silver tongue", "Sneaky", "Tinkerer", "Tough as boots"]);
    c = pickFeature(c, sys, reg, "perks", "tiny-heroes:sneaky");
    c = pickFeature(c, sys, reg, "perks", "tiny-heroes:tough");
    expect(() => pickFeature(c, sys, reg, "perks", "tiny-heroes:tinkerer")).toThrow(/already took 2/);
    expect(() => pickFeature(c, sys, reg, "perks", "tiny-heroes:nothing")).toThrow();
    expect(systemProblems(setStat(setStat(setStat(c, sys, "brawn", 2), sys, "wits", 2), sys, "charm", 1), sys, reg)).toEqual([]);
    expect(groupSlots(dropFeature(c, "perks", "tiny-heroes:sneaky"), sys, reg)[0].picked).toEqual(["tiny-heroes:tough"]);
  });
  it("catches authoring mistakes in formulas", () => {
    const bad = {
      ...sys,
      derived: [
        { id: "a", name: "A", formula: "@b + 1", description: "" },
        { id: "b", name: "B", formula: "@a + 1", description: "" },
        { id: "c", name: "C", formula: "@nothing", description: "" },
        { id: "d", name: "D", formula: "alert(1)", description: "" },
      ],
    };
    const problems = checkSystem(bad).join("\n");
    expect(problems).toMatch(/loop/);
    expect(problems).toMatch(/@nothing/);
    expect(problems).toMatch(/Derived "D"/);
  });
});

describe("effects, fields, rolls, levels and layout of a system", () => {
  const pack = Pack.parse(tiny);
  const reg = ContentRegistry.from([pack]);
  const sys = findSystem(reg)!;
  const hero = (): Character => ({ ...newCharacter("Pip", "tiny-heroes") });
  const take = (c: Character, id: string) => pickFeature(c, sys, reg, "perks", `tiny-heroes:${id}`);

  it("features, equipped items and conditions change the numbers, and say why", () => {
    let c = setStat(hero(), sys, "wits", 2);
    c = take(c, "tough");
    expect(trackStates(c, sys, reg).find((t) => t.id === "health")!.max).toBe(8);
    c = take(c, "tinkerer");
    expect(systemModel(c, sys, reg).vars.wits).toBe(3);
    expect(systemModel(c, sys, reg).derived.find((d) => d.id === "defense")!.value).toBe(10);
    // An item adds only while equipped.
    const lid = reg.all("item").find((i) => i.name === "Pot-lid shield")!;
    const entry = { id: "i1", ref: lid.ref, name: "", quantity: 1, equipped: false, attuned: false, notes: "", modifiers: [] };
    expect(systemModel({ ...c, inventory: [entry] }, sys, reg).derived.find((d) => d.id === "defense")!.value).toBe(10);
    const worn = systemModel({ ...c, inventory: [{ ...entry, equipped: true }] }, sys, reg);
    expect(worn.derived.find((d) => d.id === "defense")!.value).toBe(11);
    expect(worn.applied.some((a) => a.source === "Pot-lid shield" && a.target === "derived:defense")).toBe(true);
    // A condition lowers rolls.
    const scared = { ...c, play: { ...c.play, conditions: ["tiny-heroes:scared"] } };
    expect(rollSpecs(scared, sys, reg).find((r) => r.id === "wits_roll")!.bonus).toBe(rollSpecs(c, sys, reg).find((r) => r.id === "wits_roll")!.bonus - 1);
  });
  it("an effect with a condition applies only while it holds", () => {
    let c = take(setStat(hero(), sys, "brawn", 2), "never-give-up");
    const bonus = (x: Character) => rollSpecs(x, sys, reg).find((r) => r.id === "brawn_roll")!.bonus;
    expect(bonus(c)).toBe(2);
    c = adjustTrack(c, sys, "health", -8, reg);
    expect(trackStates(c, sys, reg).find((t) => t.id === "health")!.current).toBe(2);
    expect(bonus(c)).toBe(3);
  });
  it("the player's own fields are kept within what they allow, and formulas can read them", () => {
    let c = setField(hero(), sys, "marbles", 99);
    expect(c.sys.values.marbles).toBe(10);
    expect(setField(c, sys, "snack", "Pizza").sys.values.snack).toBe("");
    expect(setField(c, sys, "snack", "Pie").sys.values.snack).toBe("Pie");
    c = setStat(c, sys, "wits", 1);
    expect(systemModel(c, sys, reg).derived.find((d) => d.id === "defense")!.value).toBe(8);
    expect(systemModel(setField(c, sys, "ready", true), sys, reg).derived.find((d) => d.id === "defense")!.value).toBe(9);
  });
  it("a sum roll gives a result band", () => {
    const spec = rollSpecs(setStat(hero(), sys, "charm", 2), sys, reg).find((r) => r.id === "charm_roll")!;
    const fixed = (n: number) => () => n;
    expect(performRoll(spec, fixed(4)).outcome?.label).toBe("Success");
    expect(performRoll(spec, fixed(4)).total).toBe(10);
    expect(performRoll(spec, fixed(2)).outcome?.label).toBe("Trouble");
    expect(performRoll(spec, fixed(3)).outcome?.label).toBe("Success, with a cost");
  });
  it("advantage keeps the better of two rolls", () => {
    const spec = rollSpecs(hero(), sys, reg).find((r) => r.id === "wits_roll")!;
    const seq = [1, 1, 6, 6];
    let i = 0;
    const r = performRoll(spec, () => seq[i++], "advantage");
    expect(r.total).toBe(12);
    expect(r.other?.total).toBe(2);
    i = 0;
    expect(performRoll(spec, () => seq[i++], "disadvantage").total).toBe(2);
  });
  it("a dice pool counts successes, and sixes explode", () => {
    const spec = rollSpecs(setStat(hero(), sys, "brawn", 2), sys, reg).find((r) => r.id === "scrap")!;
    expect(spec.pool).toMatchObject({ count: 3, die: 6, successAt: 5 });
    const seq = [6, 2, 5, 3];
    let i = 0;
    const r = performRoll(spec, () => seq[i++]);
    expect(r.dice).toEqual([6, 2, 5, 3]);
    expect(r.total).toBe(2);
    expect(r.outcome?.label).toBe("Knockout");
  });
  it("roll-under succeeds on a low enough roll", () => {
    const spec = rollSpecs(setStat(hero(), sys, "wits", 2), sys, reg).find((r) => r.id === "dodge")!;
    expect(spec.target).toBe(14);
    expect(performRoll(spec, () => 14).success).toBe(true);
    expect(performRoll(spec, () => 15).success).toBe(false);
  });
  it("levels add budgets and picks, and XP is worth a level", () => {
    let c = hero();
    expect(statBudgetFor(c, sys)).toBe(5);
    c = setLevel(c, sys, 3);
    expect(groupSlots(c, sys, reg)[0].count).toBe(3);
    c = setLevel(c, sys, 5);
    expect(statBudgetFor(c, sys)).toBe(6);
    expect(setLevel(c, sys, 99).sys.level).toBe(5);
    expect([levelForXp(sys, 0), levelForXp(sys, 10), levelForXp(sys, 44), levelForXp(sys, 500)]).toEqual([1, 2, 3, 5]);
  });
  it("lays itself out from data: steps, pages, summary and combat", () => {
    expect(stepsOf(sys).map((s) => s.id)).toEqual(["stats", "perks", "about"]);
    expect(sectionsOf(sys).map((s) => s.name)).toEqual(["Hero", "About", "Gear", "Story"]);
    const c = setStat(hero(), sys, "wits", 2);
    expect(tableSummary(c, sys, reg).map((v) => `${v.name} ${v.value}`)).toEqual(["Health 6/6", "Defense 9", "Luck 3/3"]);
    expect(systemCombat(c, sys, reg)).toEqual({ hp: 6, hpMax: 6, ac: 9, initiative: 2 });
    expect(sectionsOf({ ...sys, sections: [] }).length).toBeGreaterThan(0);
  });
  it("catches mistakes in effects and layout references", () => {
    expect(
      checkEffects(
        "Feat",
        [
          { target: "stat:nothing", value: "1" },
          { target: "roll:wits_roll", value: "@missing" },
          { target: "track:health", value: "1 +", when: "@health <= " },
        ],
        sys,
      ).join("\n"),
    ).toMatch(/stat:nothing[\s\S]*@missing[\s\S]*ends too soon/);
    const bad = {
      ...sys,
      sections: [{ id: "x", name: "X", widgets: [{ id: "w", kind: "stats" as const, ids: ["nope"], text: "" }] }],
      steps: [{ id: "s", name: "S", description: "", kind: "group" as const, ids: ["nogroup"] }],
      tableSummary: ["ghost"],
      combat: { health: "nohealth" },
    };
    const problems = checkSystem(bad).join("\n");
    expect(problems).toMatch(/"nope" isn't one of the stats/);
    expect(problems).toMatch(/needs a feature group id/);
    expect(problems).toMatch(/Party table: "ghost"/);
    expect(problems).toMatch(/"nohealth" isn't a track/);
  });
});

describe("a different game shaped like a d20 skill system (generic, not any one book)", () => {
  /** Five attributes, dice-pool skill tests (best die of N), classes that change pools, trained skills. */
  const mk = () => {
    const stats = ["agi", "str", "int", "pre", "vig"].map((id) => ({ id, name: id.toUpperCase(), description: "", min: 0, max: 5, default: 1 }));
    const base = {
      kind: "system",
      id: "skill-d20",
      name: "Skill d20",
      description: "",
      tags: [],
      statMethod: "pool",
      statArray: [],
      statBudget: 9,
      statBudgetFormula: undefined,
      stats,
      derived: [{ id: "defense", name: "Defense", formula: "10 + @agi", description: "" }],
      rests: [],
      groups: [],
      fields: [{ id: "klass", name: "Class", type: "choice", options: ["Fighter", "Specialist", "Occultist"], min: 0, max: 10, description: "" }],
      tracks: [
        { id: "hp", name: "HP", max: "choose(@klass_index, 20, 16, 12) + @vig + (@level - 1) * (choose(@klass_index, 4, 3, 2) + @vig)", start: "full", style: "number", description: "" },
        { id: "effort", name: "Effort", max: "choose(@klass_index, 2, 3, 4) + @pre", start: "full", style: "number", description: "" },
      ],
      rolls: [],
      skills: ["acrobatics", "athletics", "occultism"].map((id, i) => ({ id, name: id, stat: ["agi", "str", "int"][i], description: "" })),
      skillRanks: { max: 3, budget: 0, budgetFormula: "choose(@klass_index, 3, 5, 4) + @int" },
      skillRoll: {
        mode: "best",
        dice: "1d20",
        bonus: "@rank * 5",
        best: { count: "@stat", die: 20, keep: "highest", zeroRule: true },
        askTarget: true,
        explode: false,
        advantage: "none",
        outcomes: [],
        description: "",
      },
      levels: { max: 20, xp: [], gains: [], display: { step: 5, unit: "%" } },
      sections: [],
      steps: [],
      labels: {},
      combat: {},
      tableSummary: [],
      uses: ["story"],
    };
    return Pack.parse({
      manifest: {
        schemaVersion: 1,
        id: "skill-d20",
        name: "Skill d20",
        version: "1.0.0",
        description: "",
        authors: [],
        license: "CC0-1.0",
        ruleset: "skill-d20",
        compatibleWith: [],
        dependencies: {},
      },
      content: [base],
    });
  };
  const reg = ContentRegistry.from([mk()]);
  const sys = findSystem(reg)!;
  const hero = (): Character => ({ ...newCharacter("Kit", "skill-d20") });

  it("passes the author check", () => {
    expect(checkSystem(sys)).toEqual([]);
  });
  it("a choice changes pools and budgets through choose()", () => {
    let c = setStat(hero(), sys, "vig", 2);
    expect(trackStates(c, sys, reg).find((t) => t.id === "hp")!.max).toBe(0 + 2); // no class yet: choose() gives 0, plus VIG
    c = setField(c, sys, "klass", "Fighter");
    expect(trackStates(c, sys, reg).find((t) => t.id === "hp")!.max).toBe(22);
    c = setLevel(c, sys, 3);
    expect(trackStates(c, sys, reg).find((t) => t.id === "hp")!.max).toBe(22 + 2 * (4 + 2));
    expect(trackStates(setField(c, sys, "klass", "Occultist"), sys, reg).find((t) => t.id === "effort")!.max).toBe(4 + 1);
    expect(rankBudgetFor(setField(setStat(c, sys, "int", 3), sys, "klass", "Specialist"), sys)).toBe(5 + 3);
  });
  it("the level shows as a percentage when the system says so", () => {
    expect(levelText(sys, 5)).toBe("25%");
  });
  it("every skill gets a roll: N dice, best one counts, zero means two and the lowest", () => {
    const c = setRank(setStat(hero(), sys, "str", 3), sys, "athletics", 2);
    const spec = rollSpecs(c, sys, reg).find((r) => r.id === "skill_athletics")!;
    expect(spec).toMatchObject({ mode: "best", bonus: 10, best: { count: 3, die: 20, keep: "highest" } });
    const seq = [4, 17, 9];
    let i = 0;
    const r = performRoll(spec, () => seq[i++]);
    expect(r).toMatchObject({ kept: 17, total: 27 });
    // Attribute 0: roll two dice, keep the lowest.
    const zero = rollSpecs(setStat(c, sys, "str", 0), sys, reg).find((x) => x.id === "skill_athletics")!;
    const two = [15, 6];
    i = 0;
    expect(performRoll(zero, () => two[i++]).kept).toBe(6);
    expect(rollSpecs(c, sys, reg).filter((x) => x.id.startsWith("skill_")).length).toBe(3);
  });
  it("compares a roll with a difficulty when one is given", () => {
    const c = setStat(hero(), sys, "agi", 2);
    const spec = rollSpecs(c, sys, reg).find((r) => r.id === "skill_acrobatics")!;
    expect(spec.askTarget).toBe(true);
    expect(performRoll(spec, () => 12, undefined, 12)).toMatchObject({ dc: 12, passed: true });
    expect(performRoll(spec, () => 11, undefined, 12).passed).toBe(false);
    expect(performRoll(spec, () => 11).passed).toBeUndefined();
  });
  it("effects can target a skill's roll", () => {
    expect(
      checkEffects(
        "Feat",
        [
          { target: "roll:skill_athletics", value: "5" },
          { target: "rank:athletics", value: "1" },
        ],
        sys,
      ),
    ).toEqual([]);
    expect(checkEffects("Feat", [{ target: "roll:skill_nothing", value: "5" }], sys).join()).toMatch(/isn't in the system/);
  });
});

describe("using features that cost something, and rolling initiative", () => {
  const sys0 = Pack.parse(tiny);
  const withUse = {
    ...sys0,
    content: [
      ...sys0.content.map((e) => (e.kind === "system" ? { ...e, combat: { ...e.combat, initiativeRoll: "wits_roll" } } : e)),
      {
        kind: "feat",
        id: "bonk",
        name: "Bonk",
        category: "perk",
        description: "",
        tags: [],
        systemEffects: [],
        systemUse: {
          costs: [
            { track: "luck", amount: "1", label: "Luck" },
            { track: "health", amount: "@brawn + 1" },
          ],
          roll: "brawn_roll",
          dc: "8 + @wits",
          note: "Smash.",
        },
      },
    ],
  };
  const reg = ContentRegistry.from([Pack.parse(withUse)]);
  const sys = findSystem(reg)!;
  const hero = (): Character => ({ ...newCharacter("Pip", "tiny-heroes") });

  it("shows what it costs and whether it can be paid", () => {
    const c = setStat(setStat(hero(), sys, "brawn", 2), sys, "wits", 1);
    const info = useInfo(c, sys, reg, "tiny-heroes:bonk")!;
    expect(info.costs).toEqual([expect.objectContaining({ track: "luck", amount: 1, current: 3 }), expect.objectContaining({ track: "health", amount: 3, current: 10 })]);
    expect(info).toMatchObject({ affordable: true, roll: "brawn_roll", dc: 9, note: "Smash." });
    expect(useInfo(c, sys, reg, "tiny-heroes:sneaky")).toBeUndefined();
  });
  it("paying spends every cost, and refuses when a track is short", () => {
    let c = setStat(hero(), sys, "brawn", 2);
    const paid = payUse(c, sys, reg, "tiny-heroes:bonk");
    const t = (x: Character, id: string) => trackStates(x, sys, reg).find((y) => y.id === id)!.current;
    expect([t(paid.character, "luck"), t(paid.character, "health")]).toEqual([2, 7]);
    c = adjustTrack(c, sys, "luck", -3, reg);
    expect(() => payUse(c, sys, reg, "tiny-heroes:bonk")).toThrow(/Not enough Luck/);
    expect(useInfo(c, sys, reg, "tiny-heroes:bonk")!.affordable).toBe(false);
  });
  it("catches a cost on something that isn't a track", () => {
    expect(checkUse("Feat", { costs: [{ track: "mana", amount: "1" }], roll: "nope", dc: "@ghost", note: "" }, sys).join("\n")).toMatch(/"mana" isn't a track[\s\S]*"nope" isn't a roll[\s\S]*@ghost/);
    expect(checkUse("Feat", { costs: [{ track: "luck", amount: "1" }], note: "" }, sys)).toEqual([]);
  });
  it("initiative uses the system's own roll when it names one", () => {
    const c = setStat(hero(), sys, "wits", 2);
    // wits_roll is 2d6 + @wits: fixed dice of 3 and 3 plus 2.
    expect(initiativeFor(c, sys, reg, () => 3)).toBe(8);
    const plain = ContentRegistry.from([Pack.parse(tiny)]);
    const sys2 = findSystem(plain)!;
    expect(initiativeFor(c, sys2, plain, () => 10)).toBe(10 + 2);
  });
});

describe("only the system of the ruleset being played is used", () => {
  const dnd = ContentRegistry.from([Pack.parse(tiny), Pack.parse(JSON.parse(JSON.stringify(tiny)))].slice(0, 1));
  it("a 5e character doesn't get a game system just because another edition's packs are on screen", () => {
    expect(findSystem(dnd, "5e-2024")).toBeUndefined();
    expect(findSystem(dnd, "tiny-heroes")?.name).toBe("Tiny Heroes");
    expect(findSystem(dnd)?.name).toBe("Tiny Heroes");
  });
  it("packs saved before newer fields existed still work", () => {
    const old = JSON.parse(JSON.stringify(tiny));
    for (const e of old.content) delete e.systemEffects;
    const reg = ContentRegistry.from([Pack.parse(old)]);
    const sys = findSystem(reg, "tiny-heroes")!;
    expect(() => trackStates({ ...newCharacter("P", "tiny-heroes") }, sys, reg)).not.toThrow();
    // Even an entry that never went through the schema doesn't break the maths.
    const raw = {
      ...reg,
      getKind: (r: string, k: string) => {
        const e = reg.getKind(r as never, k as never) as { systemEffects?: unknown } | undefined;
        if (e) delete e.systemEffects;
        return e;
      },
    } as unknown as ContentRegistry;
    const c = pickFeature(newCharacter("P", "tiny-heroes"), sys, reg, "perks", "tiny-heroes:sneaky");
    expect(() => systemValues(c, sys, raw)).not.toThrow();
  });
});
