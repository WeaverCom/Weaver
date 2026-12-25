import { describe, expect, it } from "vitest";
import { newEntry, starterTypes, type LoreEntry } from "./lore";
import { emptyMap } from "./mapData";
import { mapPlaceOf, moveCharacterTo } from "./whereabouts";

const [type] = starterTypes([{ name: "Place", icon: "map-pin", fields: [] }]);
const entry = (id: string, name: string, patch: Partial<LoreEntry> = {}): LoreEntry => ({ ...newEntry(type, name), id, ...patch });
const square = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

describe("whereabouts", () => {
  const coast = entry("coast", "Amber Coast", {
    image: "data:x",
    map: { ...emptyMap(), regions: [{ id: "r1", points: square(0, 0, 50, 50), label: "", entryId: "saltmere", tone: "indigo", onPick: false, reveal: { mode: "inherit" } }] },
    pins: [{ id: "p1", x: 70, y: 70, label: "", entryId: "bellhaven", reveal: { mode: "inherit" } }],
  });
  const world = [coast, entry("saltmere", "Saltmere"), entry("bellhaven", "Bellhaven")];

  it("puts a pinned character in the smallest area around the pin, else in the map's place", () => {
    const inSaltmere = world.map((e) => (e.id === "coast" ? { ...e, pins: [...e.pins, { id: "c", x: 10, y: 10, label: "Aria", characterId: "aria", reveal: { mode: "inherit" as const } }] } : e));
    expect(mapPlaceOf(inSaltmere, "aria")).toMatchObject({ entryId: "saltmere", name: "Saltmere" });
    const outside = world.map((e) => (e.id === "coast" ? { ...e, pins: [...e.pins, { id: "c", x: 90, y: 10, label: "Aria", characterId: "aria", reveal: { mode: "inherit" as const } }] } : e));
    expect(mapPlaceOf(outside, "aria")).toMatchObject({ entryId: "coast", name: "Amber Coast" });
    expect(mapPlaceOf(world, "aria")).toBeUndefined();
  });

  it("puts a character whose pin is right beside a place's pin at that place", () => {
    const at = (x: number, y: number) =>
      world.map((e) => (e.id === "coast" ? { ...e, pins: [...e.pins, { id: "c", x, y, label: "Aria", characterId: "aria", reveal: { mode: "inherit" as const } }] } : e));
    expect(mapPlaceOf(at(72, 71), "aria")).toMatchObject({ entryId: "bellhaven", name: "Bellhaven" });
    expect(mapPlaceOf(at(80, 80), "aria")).toMatchObject({ entryId: "coast" });
  });

  it("moves (or adds) the character's pin beside a place's pin or area", () => {
    const moved = moveCharacterTo(world, { id: "aria", name: "Aria" }, "bellhaven")!;
    // Moved there, it says so: the GM's "move their pin" notice goes away.
    expect(mapPlaceOf(moved, "aria")).toMatchObject({ mapId: "coast", entryId: "bellhaven" });
    const pin = moved.find((e) => e.id === "coast")!.pins.find((p) => p.characterId === "aria")!;
    expect([pin.x, pin.y]).toEqual([71.5, 71.5]);
    const again = moveCharacterTo(moved, { id: "aria", name: "Aria" }, "saltmere")!;
    expect(again.flatMap((e) => e.pins).filter((p) => p.characterId === "aria")).toHaveLength(1);
    expect(mapPlaceOf(again, "aria")?.entryId).toBe("saltmere");
    expect(moveCharacterTo(world, { id: "aria", name: "Aria" }, "nowhere")).toBeUndefined();
  });
});
