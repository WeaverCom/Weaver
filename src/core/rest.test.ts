import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { levelUp, newCharacter, type Character } from "./character";
import { addEffect, longRest, setPlay, setToggle, shortRest, toggleFeatures } from "./play";
import { ContentRegistry } from "./registry";
import { endActive, stillActive } from "./rest";
import { Pack } from "./schema";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const poisoned = reg.all("condition").find((x) => x.name === "Poisoned")!.ref;
const barbarian = levelUp(newCharacter("P"), "srd-5-2:barbarian", reg);
const rage = toggleFeatures(barbarian, reg)[0].id;
const answers = (c: Character) => stillActive(c, reg).map((x) => [x.kind, x.name, x.keep]);
const concentrating = (id: string, rounds?: number) =>
  setPlay(barbarian, { concentration: `srd-5-2:${id}`, effects: rounds ? [{ id: "e", name: id, description: "", modifiers: [], rounds, spell: `srd-5-2:${id}` }] : [] });

describe("what's still active after a rest", () => {
  it("is nothing for a character with nothing on them", () => {
    expect(answers(shortRest(barbarian, reg))).toEqual([]);
    const c = longRest(barbarian, reg);
    expect(endActive(c, [])).toBe(c);
  });
  it("lists conditions, effects that haven't run out and switched-on features, and ends only what's over", () => {
    let c = setToggle(setPlay(barbarian, { conditions: [poisoned] }), rage, true);
    c = addEffect(addEffect(addEffect(c, "Curse"), "Bless", [], "", 10), "Mage Armor", [], "", 4800);
    const rested = shortRest(c, reg);
    expect(answers(rested)).toEqual([
      ["condition", "Poisoned", true],
      ["effect", "Curse", true],
      ["effect", "Mage Armor", true],
      ["switch", "Rage", false],
    ]);
    expect(stillActive(rested, reg)[2].rounds).toBe(4200);
    const after = endActive(
      rested,
      stillActive(rested, reg).filter((x) => x.name !== "Curse"),
    );
    expect(answers(after)).toEqual([["effect", "Curse", true]]);
    expect(after.log).toEqual(rested.log);
  });
  it("keeps concentration through a short rest only when the spell can last that long", () => {
    expect(answers(shortRest(concentrating("bless"), reg))).toEqual([["concentration", "Bless", false]]);
    // Tracked and long enough: one line for the spell and its effect, ended together.
    const long = shortRest(concentrating("bless", 5000), reg);
    expect(answers(long)).toEqual([["concentration", "Bless", true]]);
    const after = endActive(long, stillActive(long, reg));
    expect([after.play.concentration, after.play.effects]).toEqual([undefined, []]);
  });
  it("a long rest ends concentration, with the effect it held", () => {
    const c = longRest(concentrating("bless", 14_400), reg);
    expect([c.play.concentration, c.play.effects]).toEqual([undefined, []]);
  });
});
