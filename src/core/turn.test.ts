import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import srd51 from "../../packs/srd-5-1/pack.json";
import { DEFAULT_GEN } from "./abilities";
import { levelUp, newCharacter, setAbilityGen } from "./character";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import { addSpell, castingSources } from "./spellcasting";
import { characterSpells, ruleIndex, timingOfCastingTime, timingOfText, turnOptions } from "./turn";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const make = (cls: string, level: number) => {
  let c = setAbilityGen(newCharacter("T"), { ...DEFAULT_GEN, method: "manual", base: { str: 16, dex: 14, con: 14, int: 16, wis: 12, cha: 12 } });
  for (let i = 0; i < level; i++) c = levelUp(c, `srd-5-2:${cls}`, reg);
  return c;
};

describe("timing from rules text", () => {
  it("reads 2024 and 2014 wording", () => {
    expect(timingOfText("As a Bonus Action, you can use it to regain Hit Points")).toBe("bonus");
    expect(timingOfText("When a creature hits you, you can take a Reaction to halve the damage.")).toBe("reaction");
    expect(timingOfText("As a Magic action, you can present your Holy Symbol")).toBe("action");
    expect(timingOfText("You can use your action to frighten creatures (2014)")).toBe("action");
    expect(timingOfText("You can use your reaction to halve the damage (2014)")).toBe("reaction");
    expect(timingOfText("Your Speed increases by 10 feet.")).toBe("passive");
  });
  it("the earliest phrase wins", () => {
    expect(timingOfText("As a Bonus Action you enter it. While it lasts, you can't take Reactions... you can take a Reaction to end it")).toBe("bonus");
  });
  it("reads spell casting times", () => {
    expect(timingOfCastingTime("1 action")).toBe("action");
    expect(timingOfCastingTime("Action")).toBe("action");
    expect(timingOfCastingTime("1 bonus action")).toBe("bonus");
    expect(timingOfCastingTime("1 reaction, which you take when you are hit")).toBe("reaction");
    expect(timingOfCastingTime("1 minute")).toBe("other");
  });
});

describe("turn options", () => {
  it("include basic actions from rule entries, attacks, and features with their counters", () => {
    const opts = turnOptions(make("fighter", 2), reg);
    expect(opts.find((o) => o.name === "Dash")).toMatchObject({ kind: "basic", timing: "action" });
    expect(opts.some((o) => o.kind === "attack")).toBe(true);
    const wind = opts.find((o) => o.name === "Second Wind")!;
    expect(wind).toMatchObject({ kind: "feature", timing: "bonus" });
    expect(wind.resource?.name).toBe("Second Wind");
  });
  it("include the character's spells, classified by casting time", () => {
    let c = make("wizard", 1);
    const src = castingSources(c, reg)[0];
    c = addSpell(c, src, "cantrip", "srd-5-2:fire-bolt", reg);
    c = addSpell(c, src, "prepared", "srd-5-2:shield", reg);
    const spells = characterSpells(c, reg);
    expect(spells.map((s) => [s.def.name, s.how])).toEqual([
      ["Fire Bolt", "cantrip"],
      ["Shield", "prepared"],
    ]);
    const opts = turnOptions(c, reg);
    expect(opts.find((o) => o.name === "Shield")?.timing).toBe("reaction");
    expect(opts.find((o) => o.name === "Fire Bolt")?.timing).toBe("action");
  });
});

describe("rule entries", () => {
  it("explain skills, actions and senses in both core packs", () => {
    for (const pack of [srd, srd51]) {
      const r = ruleIndex(ContentRegistry.from([Pack.parse(pack)]));
      expect(r.skill("Arcana")?.description).toMatch(/\w/);
      expect(r.skill("Arcana")?.ability).toBe("int");
      expect(r.action("Dash")?.description).toMatch(/\w/);
      expect(r.sense("Darkvision")?.description).toMatch(/\w/);
    }
  });
});
