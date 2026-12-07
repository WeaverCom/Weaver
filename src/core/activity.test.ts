import { describe, expect, it } from "vitest";
import { Character, newCharacter } from "./character";
import { LOG_LIMIT, newEvents, switchEvents, withEvents } from "./activity";
import { damage, heal, longRest, shortRest, toggleSlot, useResource } from "./play";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import srd from "../../packs/srd-5-2/pack.json";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const wizard = (): Character => ({ ...newCharacter("Elowen"), classes: [{ classRef: "srd-5-2:wizard", level: 3 }] });
const barbarian = (): Character => ({ ...newCharacter("Thorga"), classes: [{ classRef: "srd-5-2:barbarian", level: 3 }] });

describe("what happened at the table", () => {
  it("records slots used and given back, with what's left", () => {
    let c = toggleSlot(wizard(), 1, true, reg);
    c = toggleSlot(c, 1, true, reg);
    c = toggleSlot(c, 1, false, reg);
    expect(c.log.map((e) => [e.kind, e.level, e.amount, e.left])).toEqual([
      ["slot", 1, 1, 3],
      ["slot", 1, 1, 2],
      ["slot", 1, -1, 3],
    ]);
  });

  it("records nothing when nothing changed (no slots of that level)", () => {
    expect(toggleSlot(wizard(), 9, true, reg).log).toEqual([]);
  });

  it("can stay quiet for actions recorded under another event (a cast)", () => {
    expect(toggleSlot(wizard(), 1, true, reg, { quiet: true }).log).toEqual([]);
  });

  it("records limited uses by name, damage, healing and rests", () => {
    const b = barbarian();
    const res = useResource(b, "srd-5-2:barbarian#Rage", 1, reg);
    expect(res.log.at(-1)).toMatchObject({ kind: "resource", name: "Rage", amount: 1 });
    const hurt = damage(res, 5, reg);
    expect(hurt.log.at(-1)).toMatchObject({ kind: "damage", amount: 5 });
    expect(heal(hurt, 3, reg).log.at(-1)).toMatchObject({ kind: "heal", amount: 3 });
    expect(shortRest(hurt, reg).log.at(-1)?.kind).toBe("short-rest");
    expect(longRest(hurt, reg).log.at(-1)?.kind).toBe("long-rest");
  });

  it("finds switch changes (conditions, death saves, inspiration) by comparing", () => {
    const before = wizard().play;
    const after = { ...before, conditions: ["srd-5-2:poisoned"], deathSaves: { success: 0, fail: 1 }, heroicInspiration: true };
    expect(switchEvents(before, after, () => "Poisoned").map((e) => e.kind)).toEqual(["death-save", "condition", "inspiration"]);
  });

  it("keeps only the newest events, and finds the new ones", () => {
    let c = wizard();
    for (let i = 0; i < LOG_LIMIT + 5; i++) c = withEvents(c, [{ kind: "roll", amount: i }]);
    expect(c.log).toHaveLength(LOG_LIMIT);
    expect(c.log.at(-1)?.amount).toBe(LOG_LIMIT + 4);
    const more = withEvents(c, [{ kind: "long-rest" }]);
    expect(newEvents(c.log, more.log).map((e) => e.kind)).toEqual(["long-rest"]);
  });

  it("survives a round trip through the character schema (it syncs to the GM)", () => {
    const c = toggleSlot(wizard(), 1, true, reg);
    expect(Character.parse(JSON.parse(JSON.stringify(c))).log).toEqual(c.log);
  });
});
