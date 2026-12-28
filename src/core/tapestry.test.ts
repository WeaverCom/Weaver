import { describe, expect, it } from "vitest";
import { withEvents } from "./activity";
import { Character, newCharacter } from "./character";
import { damage, heal } from "./play";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import { type Band, motifOf, weave } from "./tapestry";
import srd from "../../packs/srd-5-2/pack.json";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const fighter = (): Character => ({ ...newCharacter("Thorga"), classes: [{ classRef: "srd-5-2:fighter", level: 2 }] });
const at = (day: number, hour: number) => new Date(Date.UTC(2026, 0, day, hour)).toISOString();
const band = (b: Partial<Band> = {}): Band => ({ from: at(1, 20), to: at(1, 20), level: 1, hurt: 0, healed: 0, falls: 0, casts: 0, rolls: 0, best: 0, worst: 0, rests: 0, ...b });

describe("the tapestry", () => {
  it("has one band a session, also past midnight, and another the next evening", () => {
    const cloth = weave(
      [],
      [
        { at: at(1, 22), kind: "roll", detail: "d20 20" },
        { at: at(2, 1), kind: "roll", detail: "d20 1, advantage" },
        { at: at(2, 20), kind: "roll", detail: "1d8" },
      ],
      3,
    );
    expect(cloth.map((b) => [b.rolls, b.best, b.worst, b.level])).toEqual([
      [2, 1, 1, 3],
      [1, 0, 0, 3],
    ]);
  });

  it("is sewn as things happen in Play, and counts a fall once until they're up again", () => {
    let c = damage(fighter(), 500, reg);
    expect(c.tapestry).toHaveLength(1);
    c = damage(c, 1, reg);
    expect(c.tapestry[0].falls).toBe(1);
    c = damage(heal(c, 1, reg), 5, reg);
    expect(c.tapestry[0]).toMatchObject({ falls: 2, level: 2 });
  });

  it("starts, for a character made before it, with what's left in the log", () => {
    const { tapestry: _, ...old } = withEvents(fighter(), [{ kind: "cast" }, { kind: "cast" }]);
    expect(Character.parse({ ...old, v: 15 }).tapestry).toMatchObject([{ casts: 2 }]);
  });

  it("knows what a session was mostly about", () => {
    expect(motifOf(band({ hurt: 20, rolls: 5 }))).toBe("battle");
    expect(motifOf(band({ hurt: 20, casts: 6, level: 15 }))).toBe("magic");
    expect(motifOf(band({ rolls: 9, rests: 1 }))).toBe("dice");
    expect(motifOf(band({ rests: 2 }))).toBe("rest");
    expect(motifOf(band())).toBe("quiet");
  });
});
