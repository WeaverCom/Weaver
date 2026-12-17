import { describe, expect, it } from "vitest";
import {
  allTags,
  ancestors,
  canNest,
  canNestKind,
  childrenOf,
  EntryType,
  incoming,
  kindFamily,
  kindTree,
  mergeKinds,
  newEntry,
  playerView,
  removeEntry,
  revealed,
  searchEntries,
  shareableLore,
  starterTypes,
  topKinds,
  type Lore,
  type LoreEntry,
  type RevealContext,
} from "./lore";
import { layoutGraph } from "./graphLayout";
import { campaignFile, newCampaign, parseCampaignFile } from "./campaign";

const [npc] = starterTypes([{ name: "Person", icon: "user", fields: ["Role", "Secret"] }]);
const ctx = (over: Partial<RevealContext> = {}): RevealContext => ({ characters: [{ id: "mira", level: 3, roles: { home: "Waterdeep" } }], flags: {}, session: 2, entries: [], ...over });

describe("revealing the world", () => {
  it("hidden, everyone and chosen characters", () => {
    expect(revealed({ mode: "hidden" }, ctx())).toBe(false);
    expect(revealed({ mode: "everyone" }, ctx())).toBe(true);
    expect(revealed({ mode: "characters", ids: ["mira"] }, ctx())).toBe(true);
    expect(revealed({ mode: "characters", ids: ["bob"] }, ctx())).toBe(false);
  });

  it("conditions: flags, sessions, roles and levels (one character must meet all of its own)", () => {
    const rule = {
      mode: "when" as const,
      all: [
        { kind: "flag" as const, flagId: "met-baron" },
        { kind: "role" as const, roleId: "home", value: "waterdeep" },
      ],
    };
    expect(revealed(rule, ctx())).toBe(false);
    expect(revealed(rule, ctx({ flags: { "met-baron": true } }))).toBe(true);
    const two = ctx({
      characters: [
        { id: "a", level: 1, roles: { home: "Waterdeep" } },
        { id: "b", level: 5, roles: {} },
      ],
    });
    expect(
      revealed(
        {
          mode: "when",
          all: [
            { kind: "role", roleId: "home", value: "Waterdeep" },
            { kind: "level", min: 5 },
          ],
        },
        two,
      ),
    ).toBe(false);
    expect(revealed({ mode: "when", all: [{ kind: "session", min: 3 }] }, ctx())).toBe(false);
    expect(revealed({ mode: "when", all: [{ kind: "session", min: 2 }] }, ctx())).toBe(true);
    expect(revealed({ mode: "when", all: [] }, ctx())).toBe(false);
  });

  it("a player sees only revealed entries, fields and pins, and no GM notes", () => {
    const baron = { ...newEntry(npc, "Baron Vrell"), reveal: { mode: "everyone" as const }, dmNote: "vampire" };
    baron.fields[0].value = "Lord of the keep";
    baron.fields[1] = { ...baron.fields[1], value: "He is a vampire", reveal: { mode: "when", all: [{ kind: "flag", flagId: "f1" }] } };
    const crypt = { ...newEntry(npc, "The crypt"), reveal: { mode: "hidden" as const } };
    baron.pins = [{ id: "p", x: 10, y: 10, label: "Crypt", entryId: crypt.id, reveal: { mode: "inherit" } }];
    const lore: Lore = { types: [npc], entries: [baron, crypt], flags: [{ id: "f1", name: "Learned the truth", on: false }] };
    const seen = playerView(lore, ctx({ entries: lore.entries }));
    expect(seen.entries.map((e) => e.name)).toEqual(["Baron Vrell"]);
    expect(seen.entries[0].fields.map((f) => f.value)).toEqual(["Lord of the keep"]);
    expect(seen.entries[0].pins).toEqual([]);
    expect(seen.entries[0].dmNote).toBe("");
    const later = playerView(lore, ctx({ entries: lore.entries, flags: { f1: true } }));
    expect(later.entries[0].fields.map((f) => f.value)).toEqual(["Lord of the keep", "He is a vampire"]);
  });

  it("hidden things, GM notes and flag names never leave the GM's device", () => {
    const c = newCampaign("T", "5e-2024");
    const open = { ...newEntry(npc, "Innkeeper"), reveal: { mode: "everyone" as const }, dmNote: "secret note" };
    const secret = { ...newEntry(npc, "Hidden villain"), reveal: { mode: "hidden" as const } };
    c.lore = { types: [npc], entries: [open, secret], flags: [{ id: "f", name: "Villain unmasked", on: true }] };
    const text = campaignFile(c);
    expect(text).not.toContain("Hidden villain");
    expect(text).not.toContain("secret note");
    expect(text).not.toContain("Villain unmasked");
    expect(parseCampaignFile(text).lore.flags).toEqual([{ id: "f", name: "", on: true }]);
    expect(shareableLore(c.lore).entries.map((e) => e.name)).toEqual(["Innkeeper"]);
  });

  it("a whole world can be hidden for a while", () => {
    const c = newCampaign("T", "5e-2024");
    c.lore = { types: [npc], entries: [{ ...newEntry(npc, "Innkeeper"), reveal: { mode: "everyone" as const } }], flags: [] };
    expect(campaignFile({ ...c, veiled: true })).not.toContain("Innkeeper");
    expect(campaignFile(c)).toContain("Innkeeper");
  });
});

describe("places inside places, and relations", () => {
  const shown = { mode: "everyone" as const };
  const make = (name: string, parentId?: string, reveal: LoreEntry["reveal"] = shown): LoreEntry => ({ ...newEntry(npc, name), reveal, ...(parentId ? { parentId } : {}) });
  const region = make("Sword Coast");
  const city = make("Waterdeep", region.id, { mode: "hidden" });
  const tavern = make("Yawning Portal", city.id);
  const all = [region, city, tavern];

  it("walks up and down the nesting, and refuses loops", () => {
    expect(ancestors(all, tavern.id).map((e) => e.name)).toEqual(["Sword Coast", "Waterdeep"]);
    expect(childrenOf(all, undefined).map((e) => e.name)).toEqual(["Sword Coast"]);
    expect(childrenOf(all, city.id).map((e) => e.name)).toEqual(["Yawning Portal"]);
    expect(canNest(all, region.id, tavern.id)).toBe(false);
    expect(canNest(all, region.id, region.id)).toBe(false);
    expect(canNest(all, tavern.id, region.id)).toBe(true);
    const loop = [
      { ...region, parentId: tavern.id },
      { ...city, parentId: region.id },
      { ...tavern, parentId: city.id },
    ];
    expect(ancestors(loop, tavern.id)).toHaveLength(2);
  });

  it("deleting an entry moves what was inside it up, and lets go of links and pins", () => {
    const baron = {
      ...make("Baron"),
      links: [{ id: "l", to: city.id, label: "rules", reveal: { mode: "inherit" as const } }],
      pins: [{ id: "p", x: 1, y: 1, label: "", entryId: city.id, reveal: { mode: "inherit" as const } }],
    };
    const lore = removeEntry({ types: [npc], entries: [...all, baron], flags: [] }, city.id);
    expect(lore.entries.find((e) => e.id === tavern.id)?.parentId).toBe(region.id);
    const b = lore.entries.find((e) => e.id === baron.id)!;
    expect(b.links).toEqual([]);
    expect(b.pins[0].entryId).toBeUndefined();
  });

  it("players see a revealed place inside its nearest revealed parent, and only relations between revealed entries", () => {
    const baron = {
      ...make("Baron"),
      links: [
        { id: "a", to: tavern.id, label: "owns", reveal: { mode: "inherit" as const } },
        { id: "b", to: city.id, label: "rules", reveal: { mode: "inherit" as const } },
        { id: "c", to: region.id, label: "spies on", reveal: { mode: "hidden" as const } },
      ],
    };
    const lore: Lore = { types: [npc], entries: [...all, baron], flags: [] };
    const seen = playerView(lore, ctx({ entries: lore.entries }));
    expect(seen.entries.find((e) => e.id === tavern.id)?.parentId).toBe(region.id);
    expect(seen.entries.find((e) => e.id === baron.id)?.links.map((l) => l.label)).toEqual(["owns"]);
    const shared = shareableLore(lore);
    expect(shared.entries.find((e) => e.id === tavern.id)?.parentId).toBe(region.id);
    expect(shared.entries.find((e) => e.id === baron.id)?.links.map((l) => l.label)).toEqual(["owns"]);
    expect(JSON.stringify(shared)).not.toContain("spies on");
    expect(incoming(lore.entries, tavern.id).map((x) => x.from.name)).toEqual(["Baron"]);
  });

  it("party tokens and markers follow their own visibility", () => {
    const map = {
      ...make("Map"),
      pins: [
        { id: "t", x: 5, y: 5, label: "", characterId: "mira", reveal: { mode: "inherit" as const } },
        { id: "m", x: 9, y: 9, label: "Ambush", icon: "skull", tone: "madder" as const, reveal: { mode: "hidden" as const } },
      ],
    };
    const lore: Lore = { types: [npc], entries: [map], flags: [] };
    expect(playerView(lore, ctx({ entries: lore.entries })).entries[0].pins.map((p) => p.id)).toEqual(["t"]);
    expect(JSON.stringify(shareableLore(lore))).not.toContain("Ambush");
  });

  it("lays out a graph the same way every time, linked entries closer than strangers", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const edges: [string, string][] = [
      ["a", "b"],
      ["c", "d"],
    ];
    const one = layoutGraph(ids, edges);
    expect(layoutGraph(ids, edges)).toEqual(one);
    const dist = (x: string, y: string) => Math.hypot(one[x].x - one[y].x, one[x].y - one[y].y);
    expect(dist("a", "b")).toBeLessThan(dist("a", "c"));
    for (const p of Object.values(one)) expect(p.x).toBeGreaterThanOrEqual(0);
  });
});

describe("kinds and their sorts", () => {
  const kinds = starterTypes([
    { name: "Places", icon: "castle", fields: [], sorts: [{ name: "Cities", icon: "landmark", fields: [], sorts: [{ name: "Districts", icon: "building", fields: [] }] }] },
    { name: "People", icon: "user", fields: [] },
  ]);
  const [places, cities, districts, people] = kinds;

  it("nests sorts under their kind, and a filter on a kind takes in all its sorts", () => {
    expect(cities.parentTypeId).toBe(places.id);
    expect(districts.parentTypeId).toBe(cities.id);
    expect(topKinds(kinds).map((k) => k.name)).toEqual(["Places", "People"]);
    expect([...kindFamily(kinds, places.id)].sort()).toEqual([places.id, cities.id, districts.id].sort());
    expect(kindTree(kinds).map((k) => [k.type.name, k.depth])).toEqual([
      ["Places", 0],
      ["Cities", 1],
      ["Districts", 2],
      ["People", 0],
    ]);
    expect(canNestKind(kinds, places.id, districts.id)).toBe(false);
    expect(canNestKind(kinds, people.id, districts.id)).toBe(true);
  });

  it("adds missing suggested kinds without touching the GM's own", () => {
    const mine = starterTypes([{ name: "places", icon: "map", fields: ["Mine"] }]);
    const merged = mergeKinds(mine, [
      { name: "Places", icon: "castle", fields: [], sorts: [{ name: "Regions", icon: "mountain", fields: [] }] },
      { name: "Items", icon: "gem", fields: [] },
    ]);
    expect(merged.map((k) => k.name)).toEqual(["places", "Regions", "Items"]);
    expect(merged[0]).toEqual(mine[0]);
    expect(merged[1].parentTypeId).toBe(mine[0].id);
  });

  it("players get the broader kind of a sort they can see", () => {
    const tavern = { ...newEntry(districts, "Dock Ward"), reveal: { mode: "everyone" as const } };
    const seen = playerView({ types: kinds, entries: [tavern], flags: [] }, ctx({ entries: [tavern] }));
    expect(seen.types.map((k) => k.name).sort()).toEqual(["Cities", "Districts", "Places"]);
  });
});

describe("colours and tags", () => {
  it("colours travel with an entry, the GM's tags never do", () => {
    const [kind] = starterTypes([{ name: "People", icon: "user", fields: [] }]);
    const baron = { ...newEntry(kind, "Baron"), reveal: { mode: "everyone" as const }, color: "#a93a46" as const, tags: ["villain", "act 2"] };
    const lore: Lore = { types: [kind], entries: [baron], flags: [] };
    for (const seen of [shareableLore(lore), playerView(lore, ctx({ entries: lore.entries }))]) {
      expect(seen.entries[0].color).toBe("#a93a46");
      expect(seen.entries[0].tags).toEqual([]);
    }
    expect(JSON.stringify(shareableLore(lore))).not.toContain("villain");
    expect(allTags([baron, { ...baron, tags: ["act 2", "ally"] }])).toEqual(["act 2", "ally", "villain"]);
  });
});

describe("kinds shown only when zoomed in", () => {
  it("is off for kinds made before the option, and starting kinds can turn it on", () => {
    expect(EntryType.parse({ id: "k", name: "Towns" }).zoomIn).toBe(false);
    const [places, towns] = starterTypes([{ name: "Places", icon: "castle", fields: [], sorts: [{ name: "Towns", icon: "home", fields: [], zoomIn: true }] }]);
    expect(places.zoomIn).toBe(false);
    expect(towns.zoomIn).toBe(true);
  });
});

describe("searching entries", () => {
  const list = [{ name: "Faerûn" }, { name: "Waterdeep" }, { name: "Sea of Swords" }, { name: "Sword Mountains" }, { name: "Swords of the North" }];
  it("ignores case and accents, and puts names starting with the words first", () => {
    expect(searchEntries(list, "faerun").map((e) => e.name)).toEqual(["Faerûn"]);
    expect(searchEntries(list, "sword").map((e) => e.name)).toEqual(["Sword Mountains", "Swords of the North", "Sea of Swords"]);
    expect(searchEntries(list, "sea swords").map((e) => e.name)).toEqual(["Sea of Swords"]);
    expect(searchEntries(list, "  ")).toEqual([]);
  });
});
