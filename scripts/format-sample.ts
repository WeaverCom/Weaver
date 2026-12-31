// Writes a set of sample files with the code of a Weaver source tree, for the tests that check every saved
// format still opens (src/core/versions.test.ts): a backup, a character file, a campaign file, a GM transfer
// file and a pack, as <prefix>-backup.json, -characters.json, -campaign.json, -transfer.json, -pack.json.
//
//   npm run format-sample -- <prefix>                 this tree: "latest" (current formats) or, on a release,
//                                                     src/core/fixtures/formats/weaver-<version>
//   npm run format-sample -- <prefix> <source tree>   an older release checked out elsewhere (git archive <tag>)
//
// Ids, keys and dates are fixed and the "random" choices seeded, so the same code writes the same files.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const [prefixArg, rootArg] = process.argv.slice(2);
if (!prefixArg) {
  console.error("usage: npm run format-sample -- <prefix> [source tree]");
  process.exit(1);
}
const root = resolve(rootArg ?? new URL("..", import.meta.url).pathname);
const prefix = resolve(prefixArg);

const { newCharacter } = await import(`${root}/src/core/character.ts`);
const { quickStart } = await import(`${root}/src/core/quickstart.ts`);
const { ContentRegistry } = await import(`${root}/src/core/registry.ts`);
const { Pack } = await import(`${root}/src/core/schema.ts`);
const { newCampaign, campaignFile } = await import(`${root}/src/core/campaign.ts`);
const { makeBackup } = await import(`${root}/src/core/backup.ts`);
const { exportCharacters } = await import(`${root}/src/core/exchange.ts`);
const { makeTransfer } = await import(`${root}/src/core/handover.ts`);

let seed = 7;
const rand = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const AT = "2026-12-01T10:00:00.000Z";
const KEY = "a".repeat(64);
// biome-ignore lint/suspicious/noExplicitAny: records from whichever release's code made them
const fixed = (x: any) => ({ ...x, createdAt: AT, updatedAt: AT });

const packs = [];
const characters = [];
for (const [ruleset, pack, cls, name] of [
  ["5e-2024", "srd-5-2", "wizard", "Aria Vell"],
  ["5e-2014", "srd-5-1", "fighter", "Brom Ironhand"],
] as const) {
  const p = Pack.parse(JSON.parse(readFileSync(`${root}/packs/${pack}/pack.json`, "utf8")));
  packs.push(p);
  let c = quickStart(newCharacter(name, ruleset), `${pack}:${cls}`, ContentRegistry.from([p]), rand);
  c = { ...c, name, story: { ...c.story, backstory: "Grew up by the river.", personality: "Curious." } };
  characters.push(fixed(c));
}
// What the first campaign tools keep. Releases before them don't know these fields.
characters[0] = {
  ...characters[0],
  purchases: [{ id: "buy-1", shopId: "shop-1", item: "shelf-1", name: "Rope", quantity: 1, paidCp: 100, at: AT }],
  sales: [{ id: "sale-1", shopId: "shop-1", name: "Old boots", quantity: 1, gotCp: 40, at: AT }],
  unfinished: ["abilities"],
  tapestry: [{ from: AT, to: AT, level: 1, hurt: 9, healed: 4, falls: 1, casts: 2, rolls: 5, best: 1, worst: 0, rests: 1 }],
  asked: [{ id: "ask-1", result: 14 }],
  limits: [{ id: "limit-1", text: "Spiders", kind: "line" }],
  lent: { campaignId: "fixture0-campaign", ask: "share-1", yes: true, of: "mark", license: "CC-BY-4.0", at: AT },
  masteries: { picks: [{ weapon: "Dagger", source: "feat:sample" }], optional: false },
  downtime: [{ id: "free-1", activity: "Craft", note: "A bow" }],
  story: { ...characters[0].story, backgroundPlace: { entryId: "bell-1", name: "Bellmouth", language: "Tidespeech" } },
};
const base = newCampaign("Fixture campaign", "5e-2024");
const day = { year: 12, month: 1, day: 2 };
const campaign = fixed({
  ...base,
  rules: {
    ...base.rules,
    startingLanguages: ["rare"],
    haggling: "gm",
    entries: {
      "srd-5-2:druid": { rule: "banned", kind: "class", name: "Druid" },
      "srd-5-2:evoker": { rule: "required", kind: "subclass", name: "Evoker", classRef: "srd-5-2:wizard" },
    },
  },
  id: "fixture0-campaign",
  party: characters.slice(0, 1),
  tables: [{ id: "table-1", name: "Weather", category: "weather", dice: "1d2", rows: [1, 2].map((from) => ({ from, weight: 1, text: from === 1 ? "Rain" : "Sun" })) }],
  shops: [
    {
      id: "shop-1",
      name: "The Copper Heron",
      description: "",
      open: true,
      items: [{ id: "shelf-1", name: "Rope", notes: "", priceCp: 100, stock: 3 }],
      buys: 50,
      deals: [{ id: "deal-1", to: characters[0].id, item: "shelf-1", percent: 20 }],
    },
  ],
  worldCalendar: {
    months: [{ name: "Rainfall", days: 30 }],
    weekdays: [],
    moons: [{ name: "Moon", cycle: 29.5, offset: 0 }],
    era: "AR",
    today: day,
    events: [{ id: "event-1", date: day, title: "The siege", notes: "", yearly: false, shared: true }],
  },
  asks: [{ id: "ask-1", at: AT, to: [characters[0].id], kind: "roll", what: "save:dex", dc: 13 }],
  combat: {
    active: true,
    round: 2,
    turn: 0,
    combatants: [
      {
        id: "wolf-1",
        name: "Wolf",
        initiative: 12,
        creatureRef: "srd-5-2:creature-wolf",
        hp: 4,
        hpMax: 11,
        ac: 12,
        conditions: ["Prone"],
        conditionEnds: { Prone: 3 },
        notes: "",
        hidden: true,
        used: { legendary: 1 },
      },
    ],
  },
  rolls: [{ id: "roll-1", at: AT, label: "Ambush", total: 11, detail: "", secret: true }],
  zero: { tone: "Grim", expectations: "", limits: [] },
  shareAsk: { id: "share-1", at: AT, to: [characters[0].id], license: "CC-BY-4.0" },
  lore: {
    types: [{ id: "place", name: "Places", icon: "castle", fields: [], zoomIn: false }],
    entries: [{ id: "bell-1", typeId: "place", name: "Bellmouth", fields: [], pins: [], links: [], tags: [], language: "Tidespeech", reveal: { mode: "everyone" }, dmNote: "" }],
    flags: [],
  },
  prep: { entryIds: ["bell-1"], todo: [{ id: "todo-1", text: "Draw the crypt", done: true }] },
  rumours: [{ id: "rumour-1", text: "The bell rang.", truth: "partly", date: day, told: true }],
  standings: [{ entryId: "bell-1", score: -3, deeds: [{ id: "deed-1", change: -3, why: "Broke the bell", date: day }] }],
  secrets: [{ id: "secret-1", title: "Who rang it", entryId: "bell-1", solved: false, clues: [{ id: "clue-1", text: "Wet footprints", entryId: "bell-1", state: "found" }] }],
  journey: { from: "Mill", to: "Coast", toId: "bell-1", days: 3, chance: 20, table: "table-1", log: [{ date: day, weather: "Rain", met: [{ table: "Weather", text: "Rain", quantity: 1, gp: 0 }] }] },
  downtime: { id: "free-1", days: 5, start: day, activities: ["Craft"], done: true, results: [{ characterId: characters[0].id, text: "A fine bow.", gp: 3 }] },
  ledger: [{ id: "buy-1", at: AT, characterId: characters[0].id, kind: "bought", name: "Rope", quantity: 1, cp: 50, usualCp: 80, place: "The Copper Heron" }],
  encounters: [
    {
      id: "fight-1",
      name: "The bridge",
      notes: "",
      party: true,
      members: [{ id: "foe-1", name: "Wolf", count: 2, notes: "", joins: 3 }],
      events: [{ id: "event-1", round: 2, every: 2, text: "The bridge sways" }],
    },
  ],
  scenes: [{ id: "scene-1", title: "The mill", read: "Rain on the wheel.", notes: "She lies.", entryIds: ["bell-1"], encounterIds: ["fight-1"], handoutIds: [], done: true }],
  sessions: [{ id: "session-1", date: "2026-12-01", title: "Session 1", notes: "They met.", worldDate: day, recap: "They met." }],
  tactics: [{ key: "srd-5-2:creature-wolf", opening: "Circle them.", next: "Bite the smallest.", hurt: "Run.", hurtAt: 40 }],
  living: {
    schemes: [{ id: "scheme-1", name: "The drowned bell", entryId: "bell-1", steps: ["Find the bell", "Ring it"], done: 1, every: 7, chance: 75, paused: false, swayed: true, last: day }],
    setbacks: [{ schemeId: "scheme-1", date: day }],
    weatherTable: "table-1",
    weather: [{ date: day, text: "Rain" }],
    since: { year: 12, month: 1, day: 1 },
  },
});

/** Random ids (characters, inventory entries…) become numbered ones, the same each time, references kept. */
const ids = new Map<string, string>();
const steady = (text: string) =>
  text
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, (id) => {
      if (!ids.has(id)) ids.set(id, `00000000-0000-4000-8000-${String(ids.size + 1).padStart(12, "0")}`);
      return ids.get(id) as string;
    })
    .replace(/"(exportedAt|createdAt|updatedAt)": "[^"]*"/g, `"$1": "${AT}"`);
const write = (kind: string, text: string) => {
  writeFileSync(`${prefix}-${kind}.json`, `${steady(text.trimEnd())}\n`);
  console.log(`wrote ${prefix}-${kind}.json`);
};

write("backup", JSON.stringify(makeBackup(characters, [campaign], []), null, 2));
write(
  "characters",
  JSON.stringify(
    exportCharacters(
      characters,
      packs.map((p) => ({ manifest: p.manifest })),
    ),
    null,
    2,
  ),
);
write("campaign", campaignFile(campaign));
write("transfer", await makeTransfer({ ...campaign, role: "dm" }, "co-dm", KEY, { publicKey: KEY, secretKey: KEY }));
write("pack", readFileSync(`${root}/examples/packs/tiny-heroes/pack.json`, "utf8"));
