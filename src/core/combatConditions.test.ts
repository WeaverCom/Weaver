import { describe, expect, it } from "vitest";
import { newCampaign, sharedCampaign } from "./campaign";
import { addCombatant, addCondition, nextTurn, setConditions, startCombat, togglePinned } from "./campaignTools";

function fight() {
  let c = newCampaign("Test", "5e-2024");
  c = addCombatant(c, { name: "Goblin", initiative: 12, hp: 7, hpMax: 7, ac: 15 });
  c = addCombatant(c, { name: "Orc", initiative: 8 });
  return startCombat(c);
}

describe("combat conditions", () => {
  it("a timed condition wears off when its last round ends", () => {
    let c = fight();
    const [a, b] = c.combat!.combatants;
    c = addCondition(c, a.id, "Prone", 2); // round 1 + 2 rounds: ends as round 3 begins
    c = addCondition(c, b.id, "Blinded");
    expect(c.combat!.combatants[0].conditionEnds.Prone).toBe(3);
    c = nextTurn(nextTurn(c)); // round 2
    expect(c.combat!.combatants[0].conditions).toEqual(["Prone"]);
    c = nextTurn(nextTurn(c)); // round 3
    expect(c.combat!.combatants[0].conditions).toEqual([]);
    expect(c.combat!.combatants[1].conditions).toEqual(["Blinded"]);
  });
  it("editing the list forgets lengths of removed conditions", () => {
    let c = fight();
    const id = c.combat!.combatants[0].id;
    c = addCondition(c, id, "Prone", 3);
    c = setConditions(c, id, []);
    expect(c.combat!.combatants[0].conditionEnds).toEqual({});
  });
  it("older fights without the new fields still load, and notes stay with the GM", () => {
    let c = fight();
    c = { ...c, combat: { ...c.combat!, combatants: c.combat!.combatants.map((x) => ({ ...x, notes: "Hold Person" })) } };
    expect(sharedCampaign(c).combat!.combatants.every((x) => x.notes === "")).toBe(true);
  });
  it("pins toggle and stay private", () => {
    const c = togglePinned(newCampaign("T", "5e-2024"), "srd-5-2:prone");
    expect(c.pinned).toEqual(["srd-5-2:prone"]);
    expect(sharedCampaign(c).pinned).toEqual([]);
    expect(togglePinned(c, "srd-5-2:prone").pinned).toEqual([]);
  });
});
