import { describe, expect, it } from "vitest";
import { abilityGenOf, levelUp, newCharacter, setAbilityGen, type Character } from "./character";
import { baseForMethod } from "./abilities";
import { mergeParty, newCampaign, type Campaign } from "./campaign";

import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import { declinedChoices, doneWith, keepWorking, lockedNow, mixedEntries, mixStatus, openSections } from "./mixing";
import srd52 from "../../packs/srd-5-2/pack.json";
import srd51 from "../../packs/srd-5-1/pack.json";

const both = ContentRegistry.from([Pack.parse(srd52), Pack.parse(srd51)]);
const only2024 = both.withListing((id) => id === "srd-5-2");

describe("mixing editions", () => {
  it("lists only the character's edition but still resolves the other one", () => {
    expect(only2024.all("class").every((c) => c.packId === "srd-5-2")).toBe(true);
    expect(only2024.get("srd-5-1:wizard")?.name).toBe("Wizard");
    expect(only2024.search("wizard", "class").map((c) => c.packId)).toEqual(["srd-5-2"]);
  });

  it("finds entries from another edition, wherever the character uses them", () => {
    const c: Character = {
      ...newCharacter("Mira", "5e-2024"),
      classes: [
        { classRef: "srd-5-2:bard", level: 3 },
        { classRef: "srd-5-1:wizard", level: 1 },
      ],
      spells: [{ ref: "srd-5-1:magic-missile", source: "srd-5-1:wizard", kind: "prepared" }],
    };
    const mixed = mixedEntries(c, both);
    expect(mixed.map((m) => [m.ref, m.ruleset])).toEqual([
      ["srd-5-1:magic-missile", "5e-2014"],
      ["srd-5-1:wizard", "5e-2014"],
    ]);
    expect(mixedEntries({ ...newCharacter("Pure", "5e-2024"), classes: [{ classRef: "srd-5-2:bard", level: 1 }] }, both)).toEqual([]);
  });

  it("waits for the GM until decided", () => {
    expect(mixStatus({}, "mira", "srd-5-1:wizard")).toBe("pending");
    expect(mixStatus({ mira: { "srd-5-1:wizard": "declined" } }, "mira", "srd-5-1:wizard")).toBe("declined");
  });

  it("a declined entry reopens the step it was chosen in", () => {
    const c: Character = {
      ...newCharacter("Mira", "5e-2024"),
      classes: [
        { classRef: "srd-5-2:bard", level: 3 },
        { classRef: "srd-5-1:wizard", level: 1 },
      ],
      spells: [{ ref: "srd-5-1:magic-missile", source: "srd-5-1:wizard", kind: "prepared" }],
    };
    expect(declinedChoices(c, both, {})).toEqual([]);
    const open = declinedChoices(c, both, { [c.id]: { "srd-5-1:magic-missile": "declined", "srd-5-1:wizard": "approved" } });
    expect(open.map((o) => [o.id, o.section])).toEqual([["declined:srd-5-1:magic-missile", "spells"]]);
  });
});

describe("a locked character's step stays open until the player is done", () => {
  const base = newCampaign("K", "5e-2024");
  const strict: Campaign = { ...base, rules: { ...base.rules, lockCharacters: true, abilityMethods: ["standard-array"] } };
  const at = (c: Character, day: number): Character => ({ ...c, updatedAt: `2026-01-0${day}T00:00:00.000Z` });
  const start = at(levelUp(newCharacter("Mira", "5e-2024"), "srd-5-2:fighter", both), 1);
  const gen = abilityGenOf(start);
  const array = baseForMethod("standard-array", gen.base);
  /** The method the campaign allows, just picked. */
  const switched = at(keepWorking(start, setAbilityGen(start, { ...gen, method: "standard-array", base: array }), "abilities", both, strict), 2);
  const swapped = { ...array, str: array.dex, dex: array.str };
  const assigned = at(keepWorking(switched, setAbilityGen(switched, { ...abilityGenOf(switched), base: swapped }), "abilities", both, strict), 3);
  const party = (k: Campaign, c: Character) => mergeParty(k, [c], (ch) => openSections(ch, both, k));

  it("starts open, because the method isn't allowed, and locks when they say so", () => {
    expect(lockedNow(start, both, strict).has("abilities")).toBe(false);
    expect(switched.unfinished).toEqual(["abilities"]);
    expect(lockedNow(switched, both, strict).has("abilities")).toBe(false);
    expect(lockedNow(switched, both, strict).has("classes")).toBe(true);
    expect(assigned.unfinished).toEqual(["abilities"]);
    expect(lockedNow(doneWith(assigned, "abilities"), both, strict).has("abilities")).toBe(true);
  });

  it("opens nothing that was locked, and keeps nothing without a lock", () => {
    const valid = doneWith(assigned);
    expect(keepWorking(valid, { ...valid, name: "Mirela" }, "abilities", both, strict).unfinished).toEqual([]);
    expect(keepWorking(switched, switched, "abilities", both, base).unfinished).toEqual([]);
  });

  it("the GM's copy takes the scores given after the method", () => {
    const first = party(strict, start).campaign;
    const second = party(first, switched);
    const third = party(second.campaign, assigned);
    expect([second.kept, third.kept]).toEqual([[], []]);
    expect(third.campaign.party[0].abilityGen?.base).toEqual(swapped);
    // Once they're done, it's locked there too.
    const fourth = party(third.campaign, at(doneWith(assigned), 4));
    const late = party(fourth.campaign, at({ ...switched, unfinished: ["abilities"] }, 5));
    expect(late.kept.map((x) => x.sections)).toEqual([["abilities"]]);
    expect(late.campaign.party[0].abilityGen?.base).toEqual(swapped);
    expect(late.campaign.party[0].unfinished).toEqual([]);
  });

  it("a new level's choices can be changed until the player is done with them", () => {
    const before = at(doneWith(assigned), 4);
    const known = party(strict, before).campaign;
    const next = at({ ...levelUp(before, "srd-5-2:fighter", both), unfinished: ["skills", "customize"] }, 5);
    expect(party(known, next).campaign.party[0].unfinished).toEqual(["skills"]);
  });
});
