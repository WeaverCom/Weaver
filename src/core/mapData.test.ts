import { describe, expect, it } from "vitest";
import { campaignFile, newCampaign, sharedCampaign } from "./campaign";
import { addCombatant, placeTokens, setBattleMap, showMap } from "./campaignTools";
import { newEntry, playerView, removeEntry, shareableLore, starterTypes, type Lore, type LoreEntry, type RevealContext } from "./lore";
import { compactFog, describeLength, distance, emptyMap, pathLength, pinTree, Region, regionAt, regionShown, snapToGrid } from "./mapData";

const [kind] = starterTypes([{ name: "Map", icon: "map", fields: [] }]);
const ctx = (entries: LoreEntry[]): RevealContext => ({ characters: [{ id: "mira", level: 3, roles: {} }], flags: {}, session: 1, entries });

describe("measuring maps", () => {
  it("measures across a picture of any shape", () => {
    // 600 miles across; a picture half as tall as it is wide.
    expect(distance([0, 0], [100, 0], 0.5, 600)).toBe(600);
    expect(distance([0, 0], [0, 100], 0.5, 600)).toBe(300);
    expect(
      pathLength(
        [
          [0, 0],
          [50, 0],
          [50, 100],
        ],
        0.5,
        600,
      ),
    ).toBe(600);
    expect(describeLength(72, { unit: "miles", perDay: 24 })).toEqual({ length: "72 miles", days: 3 });
    expect(describeLength(7.25, { unit: "ft" })).toEqual({ length: "7.3 ft" });
  });

  it("snaps tokens to the middle of a square or the nearest hex", () => {
    const square = { kind: "square" as const, cells: 10, offsetX: 0, offsetY: 0, show: true };
    expect(snapToGrid([12, 13], square, 1)).toEqual([15, 15]);
    // A wide picture: cells stay square, so rows are taller in % of the height.
    expect(snapToGrid([12, 13], square, 0.5)).toEqual([15, 10]);
    const hex = { ...square, kind: "hex" as const };
    const [x, y] = snapToGrid([1, 1], hex, 1);
    expect(x).toBe(0);
    expect(y).toBe(0);
    expect(snapToGrid([10, 0.5], hex, 1)).toEqual([10, 0]);
  });

  it("forgets fog strokes a later cover makes pointless", () => {
    const strokes = compactFog([
      { op: "reveal", x: 10, y: 10, r: 2 },
      { op: "reveal", x: 50, y: 50, r: 5 },
      { op: "cover", x: 10, y: 10, r: 5 },
      { op: "cover", x: 90, y: 90, r: 1 },
    ]);
    expect(strokes.map((s) => [s.op, s.x])).toEqual([["reveal", 50]]);
    const partly = compactFog([
      { op: "reveal", x: 50, y: 50, r: 5 },
      { op: "cover", x: 53, y: 50, r: 2 },
    ]);
    expect(partly).toHaveLength(2);
    expect(compactFog([{ op: "cover", x: 1, y: 1, r: 1 }])).toEqual([]);
  });
});

describe("what players get of a map", () => {
  const city = { ...newEntry(kind, "Bellhaven"), reveal: { mode: "everyone" as const } };
  const lair = { ...newEntry(kind, "Lair"), reveal: { mode: "hidden" as const } };
  const cellar = { ...newEntry(kind, "Cellar"), reveal: { mode: "everyone" as const } };
  const map: LoreEntry = {
    ...newEntry(kind, "Amber Coast"),
    reveal: { mode: "everyone" },
    map: {
      ...emptyMap(),
      regions: [
        {
          id: "r1",
          points: [
            [0, 0],
            [10, 0],
            [10, 10],
          ],
          label: "Lantern Quay",
          entryId: city.id,
          tone: "indigo",
          onPick: false,
          reveal: { mode: "inherit" },
        },
        {
          id: "r2",
          points: [
            [0, 0],
            [10, 0],
            [10, 10],
          ],
          label: "Cult turf",
          entryId: lair.id,
          tone: "madder",
          onPick: false,
          reveal: { mode: "hidden" },
        },
        {
          id: "r3",
          points: [
            [0, 0],
            [10, 0],
            [10, 10],
          ],
          label: "",
          entryId: lair.id,
          tone: "ink",
          onPick: false,
          reveal: { mode: "inherit" },
        },
      ],
      routes: [
        {
          id: "a",
          points: [
            [0, 0],
            [5, 5],
          ],
          label: "Secret tunnel",
          tone: "gold",
          dashed: true,
          reveal: { mode: "hidden" },
        },
      ],
      labels: [{ id: "l", x: 5, y: 5, text: "Bay of Gulls", size: 2, rotation: 0, tone: "ink", reveal: { mode: "inherit" } }],
      levels: [cellar.id, lair.id],
      fog: { on: true, strokes: [{ op: "reveal", x: 5, y: 5, r: 3 }] },
    },
  };
  const lore: Lore = { types: [kind], entries: [map, city, lair, cellar], flags: [] };

  it("keeps only what's revealed, and never links to hidden entries", () => {
    for (const seen of [playerView(lore, ctx(lore.entries)), shareableLore(lore)]) {
      const m = seen.entries.find((e) => e.id === map.id)!.map!;
      expect(m.regions.map((r) => r.id)).toEqual(["r1", "r3"]);
      expect(m.regions[1].entryId).toBeUndefined();
      expect(m.routes).toEqual([]);
      expect(m.labels.map((l) => l.text)).toEqual(["Bay of Gulls"]);
      expect(m.levels).toEqual([cellar.id]);
      expect(m.fog.strokes).toHaveLength(1);
    }
    expect(JSON.stringify(shareableLore(lore))).not.toContain("Secret tunnel");
  });

  it("deleting a level or a region's entry lets go of it", () => {
    const after = removeEntry(lore, city.id).entries.find((e) => e.id === map.id)!.map!;
    expect(after.regions[0].entryId).toBeUndefined();
    expect(removeEntry(lore, cellar.id).entries.find((e) => e.id === map.id)!.map!.levels).toEqual([lair.id]);
  });
});

describe("maps at the table", () => {
  it("shows a map, sets the fight's map and lines up the tokens", () => {
    let c = newCampaign("K", "5e-2024");
    c = addCombatant(c, { name: "Tess", characterId: "t" });
    c = addCombatant(c, { name: "Goblin" });
    c = setBattleMap(showMap(c, "map-1"), "map-1");
    c = placeTokens(c);
    expect(c.showing?.entryId).toBe("map-1");
    expect(c.combat?.mapId).toBe("map-1");
    const [tess, gob] = c.combat!.combatants;
    expect(tess.pos!.x).toBeLessThan(gob.pos!.x);
    expect(sharedCampaign({ ...c, combat: { ...c.combat!, active: true } }).combat?.combatants[1].pos).toEqual(gob.pos);
    expect(campaignFile(showMap(c, undefined))).not.toContain('"showing"');
  });
});

describe("regions that wait to be picked", () => {
  const pins = [
    { id: "p1", entryId: "bellhaven" },
    { id: "p2", entryId: "emberfall" },
  ];
  const area = { id: "r1", onPick: true, entryId: "bellhaven" };
  it("show only while their place's pin or the region itself is picked", () => {
    expect(regionShown(area, undefined, pins)).toBe(false);
    expect(regionShown(area, { kind: "pin", id: "p1" }, pins)).toBe(true);
    expect(regionShown(area, { kind: "pin", id: "p2" }, pins)).toBe(false);
    expect(regionShown(area, { kind: "region", id: "r1" }, pins)).toBe(true);
    expect(regionShown(area, { kind: "region", id: "r9" }, pins)).toBe(false);
  });
  it("regions drawn before the option always show", () => {
    expect(regionShown({ ...area, onPick: false }, undefined, pins)).toBe(true);
    expect(
      Region.parse({
        id: "x",
        points: [
          [0, 0],
          [1, 0],
          [1, 1],
        ],
      }).onPick,
    ).toBe(false);
  });
});

describe("clicking in an area", () => {
  const square = (x: number, y: number, size: number): [number, number][] => [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ];
  const kingdom = { id: "k", points: square(0, 0, 50), onPick: true };
  const city = { id: "c", points: square(10, 10, 5), onPick: true };
  const always = { id: "a", points: square(0, 0, 2), onPick: false };
  it("picks the smallest waiting area under the click", () => {
    expect(regionAt([kingdom, city], [12, 12])?.id).toBe("c");
    expect(regionAt([kingdom, city], [30, 30])?.id).toBe("k");
    expect(regionAt([kingdom, city], [70, 70])).toBeUndefined();
  });
  it("leaves areas that always show to their own clicks", () => {
    expect(regionAt([always], [1, 1])).toBeUndefined();
  });
});

describe("pins inside zones", () => {
  const square = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  const pin = (id: string, x: number, y: number, entryId?: string) => ({ id, x, y, entryId });
  const regions = [
    { points: square(0, 0, 50, 50), entryId: "north" },
    { points: square(10, 10, 20, 20), entryId: "towns" },
  ];
  it("nests each pin in the smallest zone around it, zones in bigger zones", () => {
    const pins = [pin("n", 25, 30, "north"), pin("t", 15, 15, "towns"), pin("cairn", 12, 12), pin("saltmere", 40, 40), pin("far", 80, 80)];
    const tree = pinTree(pins, regions);
    expect(tree.map((n) => n.pin.id)).toEqual(["n", "far"]);
    const north = tree[0];
    expect(north.count).toBe(3);
    expect(north.children.map((n) => n.pin.id)).toEqual(["t", "saltmere"]);
    expect(north.children[0].children.map((n) => n.pin.id)).toEqual(["cairn"]);
  });
  it("follows where a pin is: moved out of a zone, it's no longer inside", () => {
    expect(pinTree([pin("n", 25, 30, "north"), pin("x", 60, 60)], regions).map((n) => n.pin.id)).toEqual(["n", "x"]);
  });
  it("a zone without a pin holds nothing, and a zone's pin outside its own zone is still a zone", () => {
    expect(pinTree([pin("a", 15, 15)], regions)).toHaveLength(1);
    const tree = pinTree([pin("t", 90, 90, "towns"), pin("a", 15, 15)], regions);
    expect(tree.map((n) => n.pin.id)).toEqual(["t"]);
    expect(tree[0].children[0].pin.id).toBe("a");
  });
});
