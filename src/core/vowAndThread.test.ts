/** The second game that comes with Weaver (packs/vow-and-thread): it can be played from the first step to the last. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Character, newCharacter } from "./character";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import {
  addGoal,
  checkEffects,
  checkSystem,
  checkUse,
  findSystem,
  groupSlots,
  markGoal,
  pickFeature,
  rollSpecs,
  setStat,
  setTrack,
  settleRoll,
  systemModel,
  systemProblems,
  throwRoll,
  trackStates,
  type SystemEntry,
} from "./system";

const raw = JSON.parse(readFileSync(join(import.meta.dirname, "../../packs/vow-and-thread/pack.json"), "utf8"));
const pack = Pack.parse(raw);
const reg = ContentRegistry.from([pack]);
const sys = findSystem(reg, "vow-and-thread") as SystemEntry;
const ref = (id: string) => `vow-and-thread:${id}`;

/** Dice that come up as said, the last one over and over. */
const dice = (...faces: number[]) => {
  let i = 0;
  return () => faces[Math.min(i++, faces.length - 1)];
};
const track = (c: Character, id: string) => trackStates(c, sys, reg).find((x) => x.id === id)!.current;

function hero(): Character {
  let c = newCharacter("Wren", "vow-and-thread");
  for (const [id, n] of Object.entries({ edge: 1, heart: 2, iron: 3, shadow: 1, wits: 2 })) c = setStat(c, sys, id, n);
  for (const id of ["shield", "hedge-healer", "red-knots"]) c = pickFeature(c, sys, reg, "start", ref(id));
  return c;
}
/** Makes a roll with these dice (yours first, then the two against you) and takes the result. */
function roll(c: Character, id: string, faces: number[], opts: Parameters<typeof throwRoll>[5] & { burn?: boolean; options?: number[] } = {}) {
  const thrown = throwRoll(c, sys, reg, id, dice(...faces), opts)!;
  return { ...settleRoll(thrown, sys, reg, opts), thrown };
}

describe("Vow and Thread", () => {
  it("has no mistakes in its rules", () => {
    expect(checkSystem(sys)).toEqual([]);
    for (const e of pack.content) {
      if (e.kind === "feat" || e.kind === "condition") expect(checkEffects(e.name, e.systemEffects, sys)).toEqual([]);
      if (e.kind === "feat" && e.systemUse) expect(checkUse(e.name, e.systemUse, sys)).toEqual([]);
    }
  });

  it("says nothing the format doesn't know, which would be dropped without a word", () => {
    const lost = (a: unknown, b: unknown, at: string): string[] =>
      a && typeof a === "object" ? Object.entries(a).flatMap(([k, v]) => (b && typeof b === "object" && k in b ? lost(v, (b as Record<string, unknown>)[k], `${at}.${k}`) : [`${at}.${k}`])) : [];
    expect(lost(raw, pack, "pack")).toEqual([]);
  });

  it("carries the credit its licence asks for, in the pack, in the game and in the notices", () => {
    const credit =
      "This work is based on Ironsworn (found at www.ironswornrpg.com), created by Shawn Tomkin, and licensed for our use under the Creative Commons Attribution 4.0 International License (https://creativecommons.org/licenses/by/4.0/).";
    expect(pack.manifest.license).toBe("CC-BY-4.0");
    expect(pack.manifest.attribution).toContain(credit);
    expect(reg.getKind(ref("licence"), "rule")?.description).toContain(credit);
    expect(readFileSync(join(import.meta.dirname, "../../THIRD_PARTY_NOTICES.md"), "utf8").replace(/\s+/g, " ")).toContain(credit);
  });

  it("makes a hero in a few choices", () => {
    expect(systemProblems(newCharacter("Nobody", "vow-and-thread"), sys, reg).length).toBeGreaterThan(0);
    const c = hero();
    expect(systemProblems(c, sys, reg)).toEqual([]);
    expect(trackStates(c, sys, reg).map((x) => [x.id, x.current])).toEqual([
      ["health", 5],
      ["spirit", 5],
      ["supply", 5],
      ["momentum", 2],
      ["experience", 0],
      ["bonds", 3],
    ]);
    // What's learned on the road comes with experience.
    expect(groupSlots(c, sys, reg).map((g) => g.id)).toEqual(["start"]);
  });

  it("rolls a die and a stat against two dice, one by one", () => {
    const c = hero();
    // Iron 3 + 4 = 7: beats 6 and 2, one of 7 and 2 (a tie isn't enough), neither 7 nor 9.
    expect(roll(c, "face_danger", [4, 6, 2], { way: 2 }).report).toMatchObject({ total: 7, value: 2, outcome: { label: "Strong hit" } });
    expect(roll(c, "face_danger", [4, 7, 2], { way: 2 }).report.outcome?.label).toBe("Weak hit");
    expect(roll(c, "face_danger", [4, 7, 9], { way: 2 }).report.outcome?.label).toBe("Miss");
    expect(roll(c, "face_danger", [4, 5, 5], { way: 2 }).report.match).toBe(true);
    // Never more than 10.
    expect(roll(c, "face_danger", [6, 10, 10], { way: 2, add: 5 }).report).toMatchObject({ total: 10, value: 0 });
    expect(track(roll(c, "face_danger", [4, 6, 2], { way: 2 }).character, "momentum")).toBe(3);
  });

  it("lets the player choose what a weak hit costs, once", () => {
    const { character } = roll(hero(), "face_danger", [4, 7, 2], { way: 2, options: [3, 0] });
    expect(track(character, "supply")).toBe(4);
    expect(track(character, "momentum")).toBe(2);
  });

  it("spends momentum only when that beats more dice, and sets it back", () => {
    const c = setTrack(hero(), sys, "momentum", 8, reg);
    const t = throwRoll(c, sys, reg, "face_danger", dice(1, 7, 9), { way: 0 })!;
    expect(t.report.outcome?.label).toBe("Miss");
    expect(t.burned?.outcome?.label).toBe("Weak hit");
    const done = settleRoll(t, sys, reg, { burn: true });
    expect(track(done.character, "momentum")).toBe(2);
    expect(throwRoll(c, sys, reg, "face_danger", dice(1, 8, 9), { way: 0 })!.burned).toBeUndefined();
  });

  it("turns momentum below 0 against the die that shows the same", () => {
    const c = setTrack(hero(), sys, "momentum", -4, reg);
    expect(track(c, "momentum")).toBe(-4);
    expect(roll(c, "face_danger", [4, 2, 6], { way: 2 }).report.total).toBe(3);
    expect(roll(c, "face_danger", [5, 2, 6], { way: 2 }).report.total).toBe(8);
    expect(track(setTrack(c, sys, "momentum", -20, reg), "momentum")).toBe(-6);
  });

  it("hurts first and rolls after, and what health can't lose costs momentum", () => {
    // 2 harm: health 3 left, the same as Iron.
    const a = roll(hero(), "endure_harm", [1, 10, 1], { way: 2 });
    expect(track(a.character, "health")).toBe(3);
    const low = setTrack(hero(), sys, "health", 1, reg);
    const b = roll(low, "endure_harm", [1, 10, 10], { way: 3, options: [0] });
    // 3 harm at 1 health: 2 come off momentum, and a miss takes one more.
    expect(track(b.character, "health")).toBe(0);
    expect(track(b.character, "momentum")).toBe(-1);
    expect(b.character.play.conditions).toEqual([ref("wounded")]);
    // A burden: less momentum to have, and to go back to.
    expect(systemModel(b.character, sys, reg).vars).toMatchObject({ burdens: 1, momentum_max: 9, fresh_start: 1 });
    // Wounded: health doesn't come back until it's treated.
    expect(track(setTrack(b.character, sys, "health", 3, reg), "health")).toBe(0);
    const healed = roll(b.character, "heal", [6, 1, 1]);
    expect(healed.character.play.conditions).toEqual([]);
    expect(track(healed.character, "health")).toBe(2);
  });

  it("keeps a vow from the oath to the experience, and learns from it", () => {
    let { character: c, id } = addGoal(hero(), sys, "vow", { name: "Bring her home", rank: 2 });
    c = roll(c, "swear_vow", [6, 1, 2], { goal: id }).character;
    expect(track(c, "momentum")).toBe(4);
    for (let i = 0; i < 4; i++) c = roll(c, "milestone", [], { goal: id }).character;
    expect(c.sys.goals[0].ticks).toBe(32);
    const done = roll(c, "fulfill_vow", [3, 7], { goal: id });
    expect(done.report).toMatchObject({ total: 8, value: 2 });
    expect(done.character.sys.goals[0].ended).toBe("Kept");
    expect(track(done.character, "experience")).toBe(2);
    expect(groupSlots(done.character, sys, reg).find((g) => g.id === "learned")).toMatchObject({ count: 2, used: 0 });
    // Better at a talent it has, for 2; not at one it doesn't.
    const learned = pickFeature(done.character, sys, reg, "learned", ref("shield-2"));
    expect(groupSlots(learned, sys, reg).find((g) => g.id === "learned")).toMatchObject({ used: 2 });
    expect(() => pickFeature(done.character, sys, reg, "learned", ref("archer-2"))).toThrow();
  });

  it("starts a vow over with one box and a harder rank when it comes undone", () => {
    let { character: c, id } = addGoal(hero(), sys, "vow", { name: "Bring her home", rank: 2 });
    c = markGoal(c, sys, id, 3);
    const again = roll(c, "fulfill_vow", [9, 9], { goal: id, options: [0] }).character.sys.goals[0];
    expect(again).toMatchObject({ ticks: 4, rank: 3 });
    expect(again.ended).toBeUndefined();
    const dropped = roll(c, "fulfill_vow", [9, 9], { goal: id, options: [1] }).character;
    expect(dropped.sys.goals[0].ended).toBe("Forsaken");
    expect(track(dropped, "spirit")).toBe(3);
  });

  it("fights: who's in control decides what can be done", () => {
    let { character: c, id } = addGoal(hero(), sys, "fight", { name: "A sellsword", rank: 2 });
    const open = () => rollSpecs(c, sys, reg, id).flatMap((r) => (r.on === "fight" && !r.hidden ? [r.id] : []));
    expect(open()).toEqual(["enter_fray", "clash", "turn_tide", "foe_does"]);
    c = roll(c, "enter_fray", [6, 1, 2], { goal: id, way: 0 }).character;
    expect(open()).toEqual(["enter_fray", "strike", "end_fight"]);
    c = roll(c, "strike", [6, 1, 2], { goal: id, way: 0 }).character;
    // A real weapon does 2, and a strong hit 1 more: 3 marks of 2 boxes.
    expect(c.sys.goals[0]).toMatchObject({ ticks: 24, flag: true });
    c = roll(c, "strike", [6, 10, 2], { goal: id, way: 0 }).character;
    expect(c.sys.goals[0]).toMatchObject({ ticks: 40, flag: false });
    // Their blow is as hard as they are.
    expect(track(roll(c, "endure_harm", [6, 1, 1], { goal: id, way: 0 }).character, "health")).toBe(3);
    c = roll(c, "turn_tide", [], { goal: id }).character;
    expect(roll(c, "end_fight", [9, 4], { goal: id }).character.sys.goals[0].ended).toBe("Won");
  });

  it("answers yes or no by how likely a yes is", () => {
    const c = hero();
    expect(roll(c, "ask", [75], { way: 1 }).report.outcome?.label).toBe("Yes");
    expect(roll(c, "ask", [76], { way: 1 }).report.outcome?.label).toBe("No");
  });

  it("every roll, every way and every choice works, for someone well and someone at the edge", () => {
    const well = hero();
    const edge = [
      ["health", 0],
      ["spirit", 0],
      ["supply", 0],
      ["momentum", -6],
    ].reduce((c, [id, n]) => setTrack(c, sys, id as string, n as number, reg), well);
    for (const who of [well, edge]) {
      for (const r of sys.rolls) {
        const made = r.on ? addGoal(who, sys, r.on, { name: "It", rank: 5 }) : { character: who, id: undefined };
        for (const way of r.ways?.length ? r.ways.keys() : [undefined]) {
          // One throw for each result a table has; for the rest, a strong hit, a weak one and a miss.
          const table = r.dice === "1d100";
          for (const faces of table
            ? r.mode === "under"
              ? [[1], [100]]
              : r.outcomes.map((o) => [o.min!])
            : [
                [1, 1],
                [1, 10],
                [10, 10],
              ].map((x) => (r.dice.trim() ? [6, ...x] : x))) {
            const thrown = throwRoll(made.character, sys, reg, r.id, dice(...faces, 5), { way, goal: made.id })!;
            expect(thrown.spec.error, r.name).toBeUndefined();
            if (r.mode !== "action") expect(thrown.report.outcome, `${r.name} on ${faces}`).toBeDefined();
            for (const o of [undefined, ...(thrown.report.outcome?.options ?? []).keys()]) {
              const done = settleRoll(thrown, sys, reg, { options: o === undefined ? [] : [o] });
              expect(Character.safeParse(done.character).success, r.name).toBe(true);
            }
          }
        }
      }
    }
  }, 30_000);

  it("fits what people read at a glance", () => {
    for (const r of sys.rolls) for (const o of r.outcomes) expect(o.description.length, `${r.name}: ${o.label}`).toBeLessThan(130);
    for (const f of reg.all("feat")) expect(f.description.length, f.name).toBeLessThan(260);
  });
});
