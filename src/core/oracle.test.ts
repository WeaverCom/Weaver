import { describe, expect, it } from "vitest";
import srd51 from "../../packs/srd-5-1/pack.json";
import srd52 from "../../packs/srd-5-2/pack.json";
import { areaInText, battleDistance } from "./battle";
import { Campaign, campaignFile, type Combatant, newCampaign, parseCampaignFile, sharedCampaign } from "./campaign";
import { draftFight, fightLevels, foeKinds } from "./fightDraft";
import { attacksOf, foeTurn, type Ground, readBlast, readStrike, type Standing, walkTo } from "./foeTurn";
import { answerFor, askOracle, closeSession, draftScene, draftVillain, drawPerson, finishScene, foilVillain, letTimePass, ODDS, type Odds, playScene, tellText } from "./oracle";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import { currentScene } from "./scenes";
import { suggestTactic } from "./tactics";
import { newWorldCalendar } from "./worldCalendar";

const reg = ContentRegistry.from([Pack.parse(srd52)]);
const reg14 = ContentRegistry.from([Pack.parse(srd51)]);
const creature = (name: string, r = reg) => r.all("creature").find((x) => x.name === name)!;
const seeded = (seed: number) => {
  let s = seed;
  return (die: number) => {
    s = (s * 48271) % 2147483647;
    return (s % die) + 1;
  };
};
const first = () => 1;
const last = (die: number) => die;
const calendar = () =>
  newWorldCalendar(
    "even",
    (n) => `M${n}`,
    (n) => `D${n}`,
    "Moon",
  );
const solo = (): Campaign => ({ ...newCampaign("Alone", "5e-2024"), worldCalendar: calendar(), story: { on: true, tension: 1, lines: [] } });

describe("the oracle", () => {
  it("says yes as often as the odds say", () => {
    for (const odds of Object.keys(ODDS) as Odds[]) {
      const all = Array.from({ length: 100 }, (_, i) => answerFor(odds, i + 1));
      expect(all.filter((a) => a.startsWith("yes"))).toHaveLength(ODDS[odds]);
      // Every shade of an answer can come up.
      expect(new Set(all).size).toBe(6);
    }
    expect(answerFor("even", 1)).toBe("yesAnd");
    expect(answerFor("even", 50)).toBe("yesBut");
    expect(answerFor("even", 51)).toBe("noBut");
    expect(answerFor("even", 100)).toBe("noAnd");
  });
  it("brings a twist sooner the longer there was none, and starts over after one", () => {
    let c = askOracle(solo(), "Is it locked?", "even", reg, last);
    expect(c.story.lines.map((l) => [l.kind, l.asked])).toEqual([["answer", "Is it locked?"]]);
    expect(c.story.tension).toBe(2);
    for (let i = 0; i < 9; i++) c = askOracle(c, "", "even", reg, last);
    expect(c.story.tension).toBe(5);
    c = askOracle(c, "", "even", reg, first);
    expect(c.story.lines.at(-1)?.kind).toBe("twist");
    expect(c.story.tension).toBe(1);
  });
  it("uses the campaign's own tables where there are some", () => {
    const c = { ...solo(), tables: [{ id: "p", name: "Locals", category: "person", rows: [{ text: "Old Mira", weight: 1 }] }] };
    expect(drawPerson(c, reg, first)).toBe("Old Mira");
    expect(drawPerson(solo(), reg, first)).toMatch(/Wants/);
  });
  it("plays a scene next, and lets the world move on when it's over", () => {
    let c = solo();
    const draft = draftScene(c, reg, first);
    expect(draft.title && draft.read).toBeTruthy();
    c = playScene(c, draft);
    expect(currentScene(c)?.title).toBe(draft.title);
    c = draftVillain(c, first);
    expect(c.living.schemes[0]).toMatchObject({ secret: true, done: 1 });
    c = finishScene(c, currentScene(c), 3, reg, first);
    expect(currentScene(c)).toBeUndefined();
    expect(c.living.schemes[0].done).toBe(2);
    expect(c.story.lines.map((l) => l.kind)).toEqual(["scene", "villain", "villain"]);
    expect(c.story.lines.at(-1)?.text).toBe(c.living.schemes[0].steps[1]);
    // A few hours change nothing.
    expect(finishScene(c, undefined, 0, reg, first)).toBe(c);
  });
  it("beats a villain back, for good in the end", () => {
    let c = letTimePass(draftVillain(solo(), first), 3, reg, first);
    const { id } = c.living.schemes[0];
    c = foilVillain(c, id);
    expect(c.living.schemes[0].done).toBe(1);
    c = foilVillain(c, id);
    expect(c.living.schemes).toEqual([]);
  });
  it("never gives away what only a GM knows in a scene it draws", () => {
    const c = solo();
    const entry = { ...Campaign.parse({ ...c, lore: { types: [{ id: "t", name: "Place" }], entries: [{ id: "e", typeId: "t", name: "The secret crypt" }], flags: [] } }) };
    for (let i = 1; i < 40; i++) expect(draftScene(entry, reg, seeded(i)).read).not.toContain("crypt");
  });
  it("ends a session on a clean page, with what was played in its notes", () => {
    const c = closeSession(tellText(askOracle(playScene(solo(), { title: "The mill", read: "", entryIds: [] }), "Is it open?", "even", reg, last), "We go in."), "Session 1", "2026-12-30");
    expect(c.story.lines).toEqual([]);
    expect(c.sessions[0].notes).toBe("**The mill**\n\n- Is it open? No, and it gets worse.\n- We go in.");
  });
  it("shares the story with the other players only when nobody is the GM", () => {
    const c = tellText(draftVillain(solo(), first), "We go in.");
    expect(sharedCampaign(c).story.lines).toHaveLength(2);
    expect(sharedCampaign(c).living.schemes).toEqual([]);
    expect(sharedCampaign({ ...c, story: { ...c.story, on: false } }).story.lines).toEqual([]);
    expect(parseCampaignFile(campaignFile(c)).story.on).toBe(true);
  });
});

describe("a fight made up on the spot", () => {
  it("stays within what the party can take, at every hardness and size", () => {
    expect(fightLevels(reg)).toEqual(["Low", "Moderate", "High"]);
    const worth = (ref: string) => {
      const g = reg.all("rule").find((r) => r.fightGuide)!.fightGuide!;
      return g.worth[reg.getKind(ref, "creature")!.cr];
    };
    const guide = reg.all("rule").find((r) => r.fightGuide)!.fightGuide!;
    for (const levels of [[1], [1, 1, 1, 1], [5, 5], [11, 11, 12], [20, 20, 20, 20, 20]])
      for (let hard = 0; hard < 3; hard++)
        for (let seed = 1; seed < 30; seed++) {
          const foes = draftFight(reg, levels, hard, seeded(seed))!;
          const budget = levels.reduce((n, l) => n + guide.levels[hard].perCharacter[l - 1], 0);
          const sum = foes.reduce((n, m) => n + worth(m.creatureRef!) * m.count, 0);
          expect(sum).toBeGreaterThan(0);
          expect(sum).toBeLessThanOrEqual(budget);
          expect(foes.reduce((n, m) => n + m.count, 0)).toBeLessThanOrEqual(Math.min(8, levels.length * 2));
        }
  });
  it("keeps to one kind when asked, and to nothing without numbers", () => {
    expect(foeKinds(reg)).toContain("Undead");
    const foes = draftFight(reg, [3, 3, 3], 1, seeded(3), "Undead")!;
    expect(creature(foes[0].name).creatureType).toMatch(/Undead/);
    expect(draftFight(reg14, [3], 0, first)).toBeUndefined();
    expect(draftFight(reg, [], 0, first)).toBeUndefined();
  });
});

describe("a foe's own turn", () => {
  it("reads nearly every attack of both editions", () => {
    for (const r of [reg, reg14]) {
      const attacks = r.all("creature").flatMap((m) => m.actions.filter((a) => /attack roll:/i.test(a.description) && /damage/i.test(a.description)));
      const read = attacks.filter((a) => readStrike(a));
      expect(read.length / attacks.length).toBeGreaterThan(0.97);
      for (const a of read) {
        const s = readStrike(a)!;
        expect(s.reach || s.range, a.description).toBeTruthy();
      }
    }
  });
  it("counts only the damage every hit does", () => {
    const s = readStrike(creature("Goblin Warrior").actions[0])!;
    expect(s).toMatchObject({ bonus: 4, reach: 5 });
    expect(s.damage).toHaveLength(1);
    expect(readStrike(creature("Young Red Dragon").actions[1])!.damage.map((d) => d.type)).toEqual(["slashing", "fire"]);
  });
  it("reads a breath in both wordings", () => {
    for (const r of [reg, reg14]) {
      const p = creature("Young Red Dragon", r).actions.find((a) => a.name.startsWith("Fire Breath"))!;
      expect(readBlast(p)).toMatchObject({ ability: "dex", dc: 17, half: true, area: { shape: "cone", size: 30 } });
      expect(areaInText(p.description)?.size).toBe(30);
    }
  });
  it("makes as many attacks as its Multiattack says", () => {
    const of = (name: string, r = reg) => {
      const def = creature(name, r);
      const strikes = def.actions.flatMap((a) => readStrike(a) ?? []);
      return attacksOf(def, strikes[0], strikes).map((s) => s.name);
    };
    expect(of("Young Red Dragon")).toEqual(["Rend", "Rend", "Rend"]);
    expect(of("Young Red Dragon", reg14)).toEqual(["Bite", "Claw", "Claw"]);
    expect(of("Lich")).toHaveLength(3);
    expect(of("Wolf")).toEqual(["Bite"]);
  });

  const ground: Ground = { map: { width: undefined, unit: "ft", grid: { kind: "square", cells: 20, offsetX: 0, offsetY: 0 } } as Ground["map"], aspect: 1 };
  const spot = (cx: number, cy: number) => ({ x: cx * 5 + 2.5, y: cy * 5 + 2.5 });
  const fighter = (name: string, x: Partial<Combatant> = {}): Combatant => {
    const m = creature(name);
    return { id: name, name, creatureRef: m.ref, hp: m.hp.average, hpMax: m.hp.average, ac: m.ac, conditions: [], conditionEnds: {}, notes: "", ...x };
  };
  const hero = (id: string, x: Partial<Standing> = {}): Standing => ({ id, name: id, characterId: id, hp: 20, ac: 15, ...x });
  const run = (foe: Combatant, others: Standing[], roll: (d: number) => number, more: Partial<Parameters<typeof foeTurn>[0]> = {}) => {
    const def = reg.getKind(foe.creatureRef!, "creature")!;
    return foeTurn({ foe, def, plan: suggestTactic(def, reg), combat: { round: 1 }, others: [...others, foe], ...more }, reg, roll);
  };

  it("walks up to the nearest hero and hits", () => {
    const wolf = fighter("Wolf", { pos: spot(2, 2) });
    const turn = run(wolf, [hero("Ana", { pos: spot(8, 2) }), hero("Rui", { pos: spot(15, 15) })], () => 15, { ground });
    expect(turn.targets).toEqual(["Ana"]);
    expect(turn.move).toMatchObject({ ...spot(7, 2), far: 25 });
    expect(turn.blows).toHaveLength(1);
    expect(turn.blows[0]).toMatchObject({ total: 19, hit: true, critical: false });
    expect(turn.damage).toBe(turn.blows[0].damage);
  });
  it("runs closer when nobody is in reach, never past its double speed", () => {
    const wolf = fighter("Wolf", { pos: spot(0, 0) });
    const turn = run(wolf, [hero("Ana", { pos: spot(19, 0) })], () => 15, { ground });
    expect(turn).toMatchObject({ short: true, blows: [], damage: 0, move: { far: 80 } });
  });
  it("never stands on somebody", () => {
    const taken = [spot(7, 2), spot(7, 1), spot(7, 3)];
    const to = walkTo(spot(2, 2), spot(8, 2), 5, 40, ground, [...taken, spot(8, 2)]);
    expect(taken).not.toContainEqual(to);
    expect(battleDistance(to, spot(8, 2), ground.map, 1)).toBeLessThanOrEqual(5);
  });
  it("breathes fire while it can, and gets it back on a good roll", () => {
    const dragon = fighter("Young Red Dragon");
    const breath = run(dragon, [hero("Ana")], () => 3);
    expect(breath).toMatchObject({ action: "Fire Breath (Recharge 5–6)", save: { ability: "dex", dc: 17, half: true }, damage: 48 });
    const spent = { ...dragon, used: breath.used };
    expect(run(spent, [hero("Ana")], () => 3).action).toBe("Rend");
    expect(run(spent, [hero("Ana")], () => 6)).toMatchObject({ back: "Fire Breath (Recharge 5–6)" });
  });
  it("misses on a 1, doubles its dice on a 20", () => {
    expect(run(fighter("Wolf"), [hero("Ana", { ac: 1 })], first).damage).toBe(0);
    const crit = run(fighter("Wolf"), [hero("Ana", { ac: 30 })], last);
    expect(crit.blows[0]).toMatchObject({ critical: true, hit: true, damage: 14 });
  });
  it("goes for whom it's told, and leaves the fallen alone", () => {
    const party = [hero("Ana", { hp: 0 }), hero("Rui"), hero("Eva")];
    expect(run(fighter("Wolf"), party, first).targets).toEqual(["Rui"]);
    expect(run(fighter("Wolf"), party, first, { target: "Eva" }).targets).toEqual(["Eva"]);
  });
  it("has something to say for a foe it knows nothing about", () => {
    const turn = foeTurn({ foe: fighter("Wolf", { creatureRef: undefined }), combat: { round: 1 }, others: [hero("Ana")] }, reg, first);
    expect(turn.text).toBeTruthy();
    expect(turn.damage).toBe(0);
  });
  it("gives every creature of both editions a turn, on a map and off it", () => {
    for (const r of [reg, reg14])
      for (const def of r.all("creature"))
        for (const g of [undefined, ground]) {
          const foe: Combatant = { id: "x", name: def.name, creatureRef: def.ref, hp: 1, hpMax: def.hp.average, conditions: [], conditionEnds: {}, notes: "", pos: spot(3, 3) };
          const turn = foeTurn(
            { foe, def, plan: suggestTactic(def, r), combat: { round: 2 }, others: [hero("Ana", { pos: spot(12, 9) }), hero("Rui", { pos: spot(4, 4) }), foe], ground: g },
            r,
            seeded(def.name.length + 7),
          );
          expect(turn.action || turn.text || turn.short, def.name).toBeTruthy();
          expect(Number.isFinite(turn.damage)).toBe(true);
          if (turn.move) expect(turn.move.x >= 0 && turn.move.x <= 100 && turn.move.y >= 0 && turn.move.y <= 100).toBe(true);
        }
  });
});
