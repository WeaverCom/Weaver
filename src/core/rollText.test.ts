import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import srd51 from "../../packs/srd-5-1/pack.json";
import { newCharacter } from "./character";
import { ContentRegistry } from "./registry";
import { rollHints, type RollAbout } from "./rollHints";
import { rollParts } from "./rollText";
import { Pack } from "./schema";
import { spellRoll } from "./spellRolls";

const now = ContentRegistry.from([Pack.parse(srd)]);
const old = ContentRegistry.from([Pack.parse(srd51)]);

describe("rolls in rules text", () => {
  const rolls = (text: string) => rollParts(text).filter((p) => p.dice || p.bonus !== undefined);
  it("finds dice and attack bonuses, in both editions' wording", () => {
    expect(rolls("Melee Attack Roll: +5, reach 5 ft. Hit: 6 (1d6 + 3) Slashing damage.")).toEqual([
      { text: "+5", bonus: 5, damage: "1d6 + 3" },
      { text: "1d6 + 3", dice: "1d6 + 3" },
    ]);
    expect(rolls("Melee Weapon Attack: +4 to hit, reach 5 ft. Hit: 5 (1d6+2) slashing damage.").map((r) => r.bonus ?? r.dice)).toEqual([4, "1d6 + 2"]);
  });
  it("leaves plain numbers alone and never loses text", () => {
    expect(rolls("You gain a +1 bonus to AC within 30 feet, DC 15.")).toEqual([]);
    for (const c of [...now.all("creature"), ...old.all("creature")])
      for (const a of [...c.actions, ...c.traits])
        expect(
          rollParts(a.description)
            .map((p) => p.text)
            .join(""),
        ).toBe(a.description);
  });
  it("every attack in the free rules can be rolled", () => {
    for (const reg of [now, old])
      for (const c of reg.all("creature"))
        for (const a of c.actions.filter((x) => /attack roll:|to hit\b/i.test(x.description)))
          expect(
            rolls(a.description).some((r) => r.bonus !== undefined),
            `${c.name}: ${a.name}`,
          ).toBe(true);
  });
});

describe("what a spell rolls", () => {
  const roll = (reg: ContentRegistry, name: string, slot: number, level = 5) => {
    const r = spellRoll(reg.all("spell").find((s) => s.name === name)!, { slot, level }, 3);
    return [r.attack ? "attack" : r.save, r.effect?.text, r.effect?.heals ? "heals" : r.effect?.type].filter(Boolean).join(" ");
  };
  it.each([
    ["Fireball", 3, "dex 8d6 fire"],
    ["Fireball", 5, "dex 10d6 fire"],
    ["Cure Wounds", 1, "2d8 + 3 heals"],
    ["Cure Wounds", 3, "6d8 + 3 heals"],
    ["Guiding Bolt", 2, "attack 5d6 radiant"],
    ["Inflict Wounds", 1, "con 2d10 necrotic"],
  ])("%s with a level %i slot", (name, slot, want) => {
    expect(roll(now, name as string, slot as number)).toBe(want);
  });
  it("cantrips grow with the character", () => {
    expect(roll(now, "Fire Bolt", 0, 1)).toBe("attack 1d10 fire");
    expect(roll(now, "Fire Bolt", 0, 5)).toBe("attack 2d10 fire");
    expect(roll(now, "Fire Bolt", 0, 17)).toBe("attack 4d10 fire");
    expect(roll(old, "Fire Bolt", 0, 11)).toBe("attack 3d10 fire");
  });
  it("reads the 2014 wording too", () => {
    expect(roll(old, "Fireball", 4)).toBe("dex 9d6 fire");
    expect(roll(old, "Cure Wounds", 2)).toBe("2d8 + 3 heals");
  });
  it("says nothing about spells that roll nothing", () => {
    expect(roll(now, "Mage Armor", 1)).toBe("");
  });
});

describe("what conditions do to rolls", () => {
  const hints = (reg: ContentRegistry, name: string, about: RollAbout, exhaustion = 0) => {
    const c = newCharacter("T");
    const ref = reg.all("condition").find((x) => x.name === name)?.ref;
    return rollHints({ ...c, play: { ...c.play, conditions: ref && !exhaustion ? [ref] : [], exhaustion } }, reg, about).map((h) => h.mode ?? h.minus);
  };
  it.each([
    ["2024", now],
    ["2014", old],
  ])("%s", (_, reg) => {
    expect(hints(reg, "Poisoned", { kind: "attack" })).toEqual(["disadvantage"]);
    expect(hints(reg, "Poisoned", { kind: "check" })).toEqual(["disadvantage"]);
    expect(hints(reg, "Poisoned", { kind: "save", ability: "con" })).toEqual([]);
    expect(hints(reg, "Prone", { kind: "attack" })).toEqual(["disadvantage"]);
    expect(hints(reg, "Prone", { kind: "check" })).toEqual([]);
    expect(hints(reg, "Restrained", { kind: "save", ability: "dex" })).toEqual(["disadvantage"]);
    expect(hints(reg, "Restrained", { kind: "save", ability: "wis" })).toEqual([]);
    expect(hints(reg, "Invisible", { kind: "attack" })).toEqual(["advantage"]);
    expect(hints(reg, "Frightened", { kind: "check" })).toEqual(["disadvantage"]);
    expect(hints(reg, "Blinded", { kind: "attack" })).toEqual(["disadvantage"]);
  });
  it("exhaustion, by its level", () => {
    expect(hints(now, "Exhaustion", { kind: "save", ability: "wis" }, 2)).toEqual([4]);
    expect(hints(old, "Exhaustion", { kind: "check" }, 1)).toEqual(["disadvantage"]);
    expect(hints(old, "Exhaustion", { kind: "attack" }, 1)).toEqual([]);
    expect(hints(old, "Exhaustion", { kind: "attack" }, 3)).toEqual(["disadvantage"]);
  });
});
