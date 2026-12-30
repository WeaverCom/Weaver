import { describe, expect, it } from "vitest";
import {
  applyMoves,
  areaInText,
  areasOf,
  battleDistance,
  battleScale,
  caughtIn,
  fighterOf,
  inArea,
  layArea,
  mayMove,
  moveSelf,
  myWaitingHits,
  refuseHit,
  sendHit,
  takeHit,
  toMap,
  waitingHits,
  withOwnActs,
} from "./battle";
import type { BattleArea } from "./battleRecords";
import { type Campaign, mergeParty, newCampaign, sharedCampaign } from "./campaign";
import { addCombatant, endCombat, nextTurn, setBattleMap, startCombat, updateCombatant } from "./campaignTools";
import { type Character, newCharacter } from "./character";
import { emptyMap } from "./mapData";

const at = (s: number) => new Date(Date.now() + s * 1000).toISOString();

/** Ana's Isla (20) and Rui's Corvin (10) against a cultist (15) and one the players don't know of (5), on a map. */
function table() {
  const isla: Character = { ...newCharacter("Isla", "srd-5.2"), updatedAt: at(-100) };
  const corvin: Character = { ...newCharacter("Corvin", "srd-5.2"), updatedAt: at(-100) };
  let c: Campaign = { ...newCampaign("Bell", "srd-5.2"), party: [isla, corvin].map((p) => ({ ...p })) };
  c = { ...c, party: c.party.map((p) => ({ ...p, campaignId: c.id })) };
  c = addCombatant(c, { name: "Isla", characterId: isla.id, initiative: 20, pos: { x: 10, y: 10 } });
  c = addCombatant(c, { name: "Cultist", initiative: 15, hp: 9, hpMax: 9, pos: { x: 30, y: 10 } });
  c = addCombatant(c, { name: "Corvin", characterId: corvin.id, initiative: 10, pos: { x: 10, y: 20 } });
  c = addCombatant(c, { name: "Lurker", initiative: 5, hp: 20, hpMax: 20, hidden: true, pos: { x: 32, y: 10 } });
  c = startCombat(setBattleMap(c, "map"));
  const id = (name: string) => c.combat!.combatants.find((x) => x.name === name)!.id;
  return { c, isla: c.party[0], corvin: c.party[1], id };
}
const arrives = (c: Campaign, ch: Character) => mergeParty(c, [ch]).campaign;
const pos = (c: Campaign, name: string) => c.combat!.combatants.find((x) => x.name === name)!.pos;

describe("players move their own token", () => {
  it("in their turn, and the last move of a turn that just passed still counts", () => {
    const { c, isla, corvin, id } = table();
    expect(mayMove(c, id("Isla"))).toBe(true);
    expect(mayMove(c, id("Corvin"))).toBe(false);
    const moved = arrives(c, moveSelf(isla, id("Isla"), { x: 12, y: 14 }, at(1)));
    expect(pos(moved, "Isla")).toEqual({ x: 12, y: 14 });
    expect(pos(arrives(nextTurn(c), moveSelf(isla, id("Isla"), { x: 12, y: 14 }, at(1))), "Isla")).toEqual({ x: 12, y: 14 });
    // Not Corvin's turn: the token stays, and the move isn't kept for later.
    const early = arrives(c, moveSelf(corvin, id("Corvin"), { x: 50, y: 50 }, at(1)));
    expect(pos(early, "Corvin")).toEqual({ x: 10, y: 20 });
    expect(pos(applyMoves(nextTurn(nextTurn(early))), "Corvin")).toEqual({ x: 10, y: 20 });
  });

  it("whenever they like, or never, when the GM says so", () => {
    const { c, corvin, id } = table();
    const rules = (tokenMoves: "free" | "off") => ({ ...c, rules: { ...c.rules, tokenMoves } });
    const move = moveSelf(corvin, id("Corvin"), { x: 50, y: 50 }, at(1));
    expect(pos(arrives(rules("free"), move), "Corvin")).toEqual({ x: 50, y: 50 });
    expect(pos(arrives(rules("off"), move), "Corvin")).toEqual({ x: 10, y: 20 });
  });

  it("only their own, and each move once: the GM's own move after it stays", () => {
    const { c, isla, id } = table();
    const cheat = moveSelf(isla, id("Cultist"), { x: 1, y: 1 }, at(1));
    expect(pos(arrives(c, cheat), "Cultist")).toEqual({ x: 30, y: 10 });
    const first = moveSelf(isla, id("Isla"), { x: 12, y: 14 }, at(1));
    let next = arrives(c, first);
    next = updateCombatant(next, id("Isla"), { pos: { x: 80, y: 80 } });
    // Something else on her sheet changes, or she undoes something: an old move doesn't move her again.
    next = arrives(next, { ...first, xp: 5, updatedAt: at(2) });
    expect(pos(next, "Isla")).toEqual({ x: 80, y: 80 });
  });

  it("shows on their own screen at once, until the GM's device answers", () => {
    const { c, isla, id } = table();
    const shared = sharedCampaign(c).combat!;
    const move = moveSelf(isla, id("Isla"), { x: 12, y: 14 });
    expect(fighterOf(withOwnActs(shared, [move]), isla.id)!.pos).toEqual({ x: 12, y: 14 });
    const refused = { ...shared, combatants: shared.combatants.map((x) => (x.characterId === isla.id ? { ...x, moved: move.battle.move!.at } : x)) };
    expect(fighterOf(withOwnActs(refused, [move]), isla.id)!.pos).toEqual({ x: 10, y: 10 });
  });
});

describe("areas", () => {
  const area = (a: Partial<BattleArea>): BattleArea => ({ id: "a", who: "w", mapId: "map", shape: "circle", x: 50, y: 50, size: 10, wide: 2, angle: 0, name: "", ...a });

  it("catch who stands in them, whatever the picture's shape", () => {
    expect(inArea(area({}), { x: 59, y: 50 }, 1)).toBe(true);
    expect(inArea(area({}), { x: 61, y: 50 }, 1)).toBe(false);
    // Twice as tall as wide: 6% down is 12 of the width.
    expect(inArea(area({}), { x: 50, y: 56 }, 2)).toBe(false);
    expect(inArea(area({ shape: "square" }), { x: 54, y: 46 }, 1)).toBe(true);
    expect(inArea(area({ shape: "square" }), { x: 56, y: 50 }, 1)).toBe(false);
    const cone = area({ shape: "cone" });
    expect(inArea(cone, { x: 58, y: 53 }, 1)).toBe(true);
    expect(inArea(cone, { x: 52, y: 53 }, 1)).toBe(false);
    expect(inArea(cone, { x: 45, y: 50 }, 1)).toBe(false);
    // Whoever breathes it isn't in it.
    expect(inArea(cone, { x: 50, y: 50 }, 1)).toBe(false);
    expect(inArea(area({ shape: "cone", angle: 90 }), { x: 50, y: 58 }, 1)).toBe(true);
    expect(inArea(area({ shape: "line", size: 30 }), { x: 75, y: 50.9 }, 1)).toBe(true);
    expect(inArea(area({ shape: "line", size: 30 }), { x: 75, y: 52 }, 1)).toBe(false);
  });

  it("reach everyone through the GM's device, and end with the fight", () => {
    const { c, isla, id } = table();
    const fire = area({ id: "fire", who: id("Isla"), x: 30, y: 10, size: 5 });
    const laid = arrives(c, layArea(isla, fire, at(1)));
    expect(areasOf(laid)).toEqual([fire]);
    expect(sharedCampaign(laid).combat!.areas).toEqual([fire]);
    // Players count only who they can see.
    expect(caughtIn(fire, sharedCampaign(laid).combat!, 1).map((x) => x.name)).toEqual(["Cultist"]);
    const again = startCombat(endCombat(laid));
    expect(areasOf(again)).toEqual([]);
    // One laid for someone else's fighter, or on another map, isn't shown.
    expect(areasOf(arrives(c, layArea(isla, { ...fire, who: id("Corvin") }, at(1))))).toEqual([]);
    expect(areasOf(arrives(c, layArea(isla, { ...fire, mapId: "other" }, at(1))))).toEqual([]);
  });

  it("are read from what a spell says, in both editions' words", () => {
    expect(areaInText("Each creature in a 20-foot-radius sphere centered on that point")).toEqual({ shape: "circle", size: 20 });
    expect(areaInText("Each creature in a 15-foot cone must make")).toEqual({ shape: "cone", size: 15 });
    expect(areaInText("A stroke of lightning forming a line 100 feet long and 5 feet wide blasts out")).toEqual({ shape: "line", size: 100, wide: 5 });
    expect(areaInText("a 15-foot Cube originating from you")).toEqual({ shape: "square", size: 15 });
    expect(areaInText("a 5-foot-wide, 60-foot-long Line")).toEqual({ shape: "line", size: 60, wide: 5 });
    expect(areaInText("in a 15-foot Emanation originating from you")).toEqual({ shape: "circle", size: 15 });
    expect(areaInText("a 10-foot-radius, 40-foot-high cylinder")).toEqual({ shape: "circle", size: 10 });
    expect(areaInText("You need no line of sight. One creature takes 3d6 damage.")).toBeUndefined();
  });

  it("are as big as the map says", () => {
    const grid = { kind: "square" as const, cells: 20, offsetX: 0, offsetY: 0, show: true };
    expect(toMap(20, battleScale({ ...emptyMap(), grid }))).toBe(20);
    expect(toMap(20, battleScale({ ...emptyMap(), width: 200 }))).toBe(10);
    expect(battleScale({ ...emptyMap(), width: 30, unit: "m" }).foot).toBe(0.3);
    // Six squares over and two down is thirty feet, as on a board.
    expect(battleDistance({ x: 2.5, y: 2.5 }, { x: 32.5, y: 12.5 }, { ...emptyMap(), grid }, 1)).toBe(30);
  });
});

describe("damage players send", () => {
  it("waits for the GM, who takes all, half or none for each", () => {
    const { c, isla, corvin, id } = table();
    const sent = sendHit(isla, { who: id("Isla"), to: [id("Cultist"), id("Corvin")], amount: 7, heals: false, what: "Fire" }, c.combat, at(1));
    const got = arrives(c, sent);
    const [w] = waitingHits(got);
    expect([w.by.name, w.to.map((x) => x.name)]).toEqual(["Isla", ["Cultist", "Corvin"]]);
    expect(fighterOf(got.combat, corvin.id)!.hp).toBeUndefined();
    const taken = takeHit(got, w, { [id("Cultist")]: 0.5 }, () => true);
    expect(taken.combat!.combatants.find((x) => x.name === "Cultist")!.hp).toBe(6);
    // Corvin's player is asked, like for any damage from the GM.
    expect(taken.asks.at(-1)).toMatchObject({ to: [corvin.id], kind: "damage", amount: 7 });
    expect(waitingHits(taken)).toEqual([]);
    expect(myWaitingHits(sharedCampaign(taken), sent)).toEqual([]);
    // The same character arriving again doesn't bring it back.
    expect(waitingHits(arrives(taken, { ...sent, xp: 1, updatedAt: at(3) }))).toEqual([]);
  });

  it("can be turned down, never shows hidden foes, and never tells players a foe's hit points", () => {
    const { c, isla, id } = table();
    const got = arrives(c, sendHit(isla, { who: id("Isla"), to: [id("Cultist")], amount: 100, heals: false, what: "" }, c.combat, at(1)));
    const no = refuseHit(got, waitingHits(got)[0].hit.id);
    expect(no.combat!.combatants.find((x) => x.name === "Cultist")!.hp).toBe(9);
    expect(waitingHits(no)).toEqual([]);
    const seen = JSON.stringify(sharedCampaign(got).combat);
    expect(seen).not.toContain("Lurker");
    expect(seen).not.toContain('"hp":9');
  });

  it("counts only from their own fighter", () => {
    const { c, isla, id } = table();
    expect(waitingHits(arrives(c, sendHit(isla, { who: id("Corvin"), to: [id("Cultist")], amount: 5, heals: false, what: "" }, c.combat, at(1))))).toEqual([]);
  });
});
