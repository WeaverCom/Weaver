import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { accept, answerOf, answerRoll, ask, asksFor, fightWorth, turnDown } from "./asks";
import { newCampaign, sharedCampaign, sharedCombat, type Campaign } from "./campaign";
import { addCombatant, currentCombatant, nextTurn, rollInitiative, splitGold, startCombat, updateCombatant } from "./campaignTools";
import { levelUp, newCharacter } from "./character";
import { foeUses, LEGENDARY, spendUse, useOf, usesLeft } from "./foeUses";
import { currentHp } from "./play";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const hero = (name: string) => levelUp(newCharacter(name), "srd-5-2:fighter", reg);
const creature = (name: string) => reg.all("creature").find((x) => x.name === name)!;
const base = (): Campaign => newCampaign("T", "5e-2024");

describe("what the GM asks", () => {
  const a = hero("Ana");
  const b = hero("Rui");
  it("reaches only who it's for, until they answer", () => {
    const c = ask(base(), { to: [a.id], kind: "roll", what: "save:dex", dc: 14 });
    expect(asksFor(c, a)).toHaveLength(1);
    expect(asksFor(c, b)).toHaveLength(0);
    const after = answerRoll(a, c.asks[0], 17);
    expect(asksFor(c, after)).toHaveLength(0);
    expect(answerOf(c.asks[0], after)).toBe(17);
  });
  it("never tells players the number to beat", () => {
    const c = ask(base(), { to: [a.id], kind: "roll", what: "save:dex", dc: 14 });
    expect(sharedCampaign(c).asks[0]).not.toHaveProperty("dc");
  });
  it("does what's asked only when taken", () => {
    const c = ask(base(), { to: [a.id], kind: "damage", amount: 6 });
    const hp = (x: typeof a) => currentHp(x, reg).current;
    expect(hp(accept(a, c.asks[0], reg))).toBe(hp(a) - 6);
    expect(hp(accept(a, c.asks[0], reg, 3))).toBe(hp(a) - 3);
    expect(hp(turnDown(a, c.asks[0]))).toBe(hp(a));
  });
  it("conditions, XP and rests", () => {
    const at = (kind: "condition" | "xp" | "rest", what = "", amount?: number) => ask(base(), { to: [a.id], kind, what, amount }).asks[0];
    expect(accept(a, at("condition", "Poisoned"), reg).play.conditions).toEqual([reg.all("condition").find((x) => x.name === "Poisoned")!.ref]);
    expect(accept(a, at("xp", "", 50), reg).xp).toBe(50);
    const hurt = accept(a, at("condition"), reg);
    expect(currentHp(accept({ ...hurt, play: { ...hurt.play, hpCurrent: 1 } }, at("rest", "long"), reg), reg).current).toBe(currentHp(a, reg).max);
  });
  it("old rolls stop asking; XP doesn't", () => {
    const old = new Date(Date.now() - 24 * 3_600_000).toISOString();
    let c = ask(base(), { to: [a.id], kind: "roll", what: "save:dex" }, old);
    c = ask(c, { to: [a.id], kind: "xp", amount: 50 }, old);
    expect(asksFor(c, a).map((x) => x.kind)).toEqual(["xp"]);
  });
});

describe("foes in the fight", () => {
  it("a hidden foe never reaches the players, and the turn still points at the right fighter", () => {
    let c = base();
    for (const [name, initiative, hidden] of [
      ["Ana", 20],
      ["Assassin", 15, true],
      ["Goblin", 10],
    ] as [string, number, boolean?][])
      c = addCombatant(c, { name, initiative, ...(hidden ? { hidden } : {}), hp: 5, hpMax: 5, used: { x: 1 } });
    c = startCombat(c);
    const seen = () => currentCombatant(sharedCombat(c.combat!))?.name;
    expect(JSON.stringify(sharedCombat(c.combat!))).not.toContain("Assassin");
    expect(sharedCombat(c.combat!).combatants.some((x) => x.used)).toBe(false);
    expect(seen()).toBe("Ana");
    c = nextTurn(c);
    expect(seen()).toBe("Ana");
    c = nextTurn(c);
    expect(seen()).toBe("Goblin");
  });
  it("foes with the same stat block share an initiative roll", () => {
    let c = base();
    const goblin = { creatureRef: creature("Goblin Warrior").ref };
    for (const x of [{ name: "G1", ...goblin }, { name: "G2", ...goblin }, { name: "Boss" }, { name: "Ana", characterId: "a" }]) c = addCombatant(c, x);
    let n = 0;
    c = rollInitiative(
      c,
      () => ++n,
      (x) => !!x.characterId,
    );
    expect(c.combat!.combatants.map((x) => x.initiative)).toEqual([1, 1, 2, undefined]);
  });
  it("reads limited uses from the names, and gives legendary actions back each turn", () => {
    expect(useOf("Fire Breath (Recharge 5–6)")).toMatchObject({ max: 1, recharge: 5 });
    expect(useOf("Legendary Resistance (3/Day, or 4/Day in Lair)")).toMatchObject({ max: 3 });
    expect(useOf("Bite")).toBeUndefined();
    const dragon = creature("Adult Red Dragon");
    const legendary = foeUses(dragon).find((u) => u.key === LEGENDARY)!;
    let c = startCombat(addCombatant(base(), { name: "Dragon", creatureRef: dragon.ref }));
    const id = c.combat!.combatants[0].id;
    c = updateCombatant(c, id, { used: spendUse({}, legendary, 1) });
    expect(usesLeft(c.combat!.combatants[0], legendary)).toBe(legendary.max - 1);
    expect(usesLeft(nextTurn(c).combat!.combatants[0], legendary)).toBe(legendary.max);
  });
  it("counts what the fallen were worth", () => {
    let c = addCombatant(base(), { name: "G1", creatureRef: "x", hp: 0, hpMax: 7 });
    c = addCombatant(c, { name: "G2", creatureRef: "x", hp: 3, hpMax: 7 });
    expect(fightWorth(c, () => 50)).toEqual({ foes: 2, fallen: 1, total: 50 });
  });
});

describe("sharing out the gold", () => {
  it("gives everyone the same and keeps what doesn't divide", () => {
    const c = { ...newCampaign("T", "5e-2024"), stash: { gp: 100, items: [] } };
    const next = splitGold(c, ["a", "b", "c"]);
    expect(next.gifts.map((g) => [g.characterId, g.gp])).toEqual([
      ["a", 33],
      ["b", 33],
      ["c", 33],
    ]);
    expect(next.stash.gp).toBe(1);
    expect(splitGold({ ...c, stash: { gp: 2, items: [] } }, ["a", "b", "c"]).gifts).toEqual([]);
  });
});
