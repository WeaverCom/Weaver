import { describe, expect, it } from "vitest";
import srd51 from "../../packs/srd-5-1/pack.json";
import srd52 from "../../packs/srd-5-2/pack.json";
import embers from "../../examples/packs/college-of-embers/pack.json";
import heroes from "../../examples/packs/tiny-heroes/pack.json";
import starters from "../../examples/packs/table-starters/pack.json";
import { newManifest, template } from "./authoring";
import { resultsText, resultsToFight, resultsToLoot } from "./bridge";
import { joinCampaign, newCampaign, parseCampaignFile, campaignFile, sharedCampaign, type Campaign, type Shop } from "./campaign";
import { type Character, newCharacter } from "./character";
import { withEvents } from "./activity";
import { benchPack } from "./testBench";
import { difficulty } from "./difficulty";
import { keepsake } from "./keepsake";
import { ContentRegistry } from "./registry";
import { addGmRoll, rollFeed } from "./rollLog";
import { type EntityInput, Pack } from "./schema";
import { addDeal, buy, leftOnShelf, offerFor, pay, priceFor, purseCp, salesOf, sellFor, soldCounts } from "./shops";
import { addEntry, allTables, editRows, rollTable, rowsFromText, tableGaps, tableFromCampaign, textFromRows } from "./tables";
import { addWorldDays, dateOf, dayNumber, eventsOn, moonPhase, newWorldCalendar, timeline, weekdayIndex, worldDateText } from "./worldCalendar";

const packs = { srd51: Pack.parse(srd51), srd52: Pack.parse(srd52), embers: Pack.parse(embers), heroes: Pack.parse(heroes), starters: Pack.parse(starters) };
const reg = ContentRegistry.from([packs.srd52, packs.starters]);
const reg14 = ContentRegistry.from([packs.srd51]);
const seq =
  (...values: number[]) =>
  () =>
    values.shift() ?? 1;
const campaign = (patch: Partial<Campaign> = {}): Campaign => ({ ...newCampaign("Test", "5e-2024"), ...patch });
const hero = (name: string, patch: Partial<Character> = {}): Character => ({ ...newCharacter(name), ...patch });

describe("random tables", () => {
  const table = (key: string) => allTables({ tables: [] }, reg).find((t) => t.key === `table-starters:${key}`)!;
  it("finds the row by the dice, rolls dice in it, and follows it to another table", () => {
    // d20 = 20, 3d6 = 1+2+3 gold, then the first of eight odd things.
    const r = rollTable(table("pockets"), reg, seq(20, 1, 2, 3, 1));
    expect(r).toMatchObject([
      { text: "A small locked box", gp: 6, rolled: 20 },
      { text: "A compass that points at the nearest cat", table: "Odd things" },
    ]);
    expect(rollTable(table("weather"), reg, seq(12, 2, 3))[0].text).toBe("Fog thick enough to hide a house at 5 paces");
  });
  it("gives each row its share by weight", () => {
    const t = { key: "x", name: "x", category: "other", rows: rowsFromText("3x Goblins\nA wolf").rows };
    expect([1, 2, 3, 4].map((n) => rollTable(t, reg, () => n)[0].text)).toEqual(["Goblins", "Goblins", "Goblins", "A wolf"]);
  });
  it("never goes round for ever", () => {
    const loop = Pack.parse({ manifest: { ...newManifest("loop", "Loop"), dependencies: {} }, content: [{ ...template("table", "a"), rows: [{ text: "again", table: "a", times: "3" }] }] });
    const r = ContentRegistry.from([loop]);
    expect(rollTable(allTables({ tables: [] }, r)[0], r, () => 1).length).toBeLessThanOrEqual(100);
  });
  it("reads a table typed as text, and writes it back", () => {
    const numbered = rowsFromText("1-3 Nothing\n4: 12 gp\n5-6. A ring");
    expect(numbered.dice).toBe("1d6");
    expect(textFromRows(numbered)).toBe("1-3 Nothing\n4 12 gp\n5-6 A ring");
    // Counted things aren't numbers on the dice.
    expect(rowsFromText("1 goblin\n4 wolves").dice).toBeUndefined();
    expect(textFromRows(rowsFromText("3x Goblins\nA wolf"))).toBe("3x Goblins\nA wolf");
  });
  it("says which numbers are missing or taken twice", () => {
    expect(tableGaps({ dice: "1d6", rows: rowsFromText("1-3: a\n3-4: b").rows })).toEqual({ missing: [5, 6], twice: [3] });
    expect(tableGaps({ dice: "nonsense", rows: [] })).toBe("dice");
    for (const t of allTables({ tables: [] }, reg)) expect(tableGaps(t), t.name).toBeUndefined();
  });
  it("sends results to the loot and to a prepared fight", () => {
    const own = tableFromCampaign({ id: "t", name: "Hoard", category: "loot", rows: rowsFromText("Potion of Healing").rows });
    const loot = resultsToLoot(campaign(), [...rollTable(own, reg, () => 1), { table: "", text: "1,200 gp", quantity: 1, gp: 0 }, { table: "", text: "", quantity: 1, gp: 5 }], reg);
    expect(loot.stash.gp).toBe(1205);
    expect(loot.stash.items).toMatchObject([{ quantity: 1 }]);
    const wolf = reg.all("creature").find((c) => c.name === "Wolf")!;
    const results = [{ table: "", text: "Wolf", ref: wolf.ref, quantity: 3, gp: 0 }];
    expect(resultsToFight(campaign(), results, "Wolves", reg).campaign.encounters[0].members).toMatchObject([{ name: "Wolf", count: 3, creatureRef: wolf.ref }]);
    expect(resultsText(results)).toBe("3 × Wolf");
  });
});

describe("how hard a fight is", () => {
  const member = (r: ContentRegistry, name: string, count: number) => ({ id: name, name, count, notes: "", creatureRef: r.all("creature").find((c) => c.name === name)!.ref });
  it("follows the SRD's own examples", () => {
    // SRD 5.2.1, example 1: four level 1 characters, low difficulty is 200 XP: one Bugbear Warrior.
    const one = difficulty({ members: [member(reg, "Bugbear Warrior", 1)] }, [1, 1, 1, 1], reg)!;
    expect(one).toMatchObject({ total: 200, reached: 0, budgets: [{ points: 200 }, { points: 300 }, { points: 400 }] });
    // Example 2: five level 3 characters, moderate is 1,125 XP: 2 Druids and 9 Stirges.
    expect(difficulty({ members: [member(reg, "Druid", 2), member(reg, "Stirge", 9)] }, [3, 3, 3, 3, 3], reg)).toMatchObject({ total: 1125, reached: 1 });
  });
  it("counts what it knows, and only judges with a guide and a party", () => {
    const d = difficulty({ members: [member(reg, "Stirge", 1), { id: "x", name: "Someone", count: 1, notes: "" }] }, [5], reg)!;
    expect(d).toMatchObject({ total: 25, reached: -1, unknown: ["Someone"] });
    expect(difficulty({ members: [member(reg14, "Wolf", 2)] }, [1, 1], reg14)).toMatchObject({ total: 100, budgets: [] });
    expect(difficulty({ members: [member(reg, "Stirge", 1)] }, [], reg)!.reached).toBeUndefined();
    expect(difficulty({ members: [member(reg, "Stirge", 1)] }, [1], ContentRegistry.from([]))).toBeUndefined();
  });
});

describe("the world's calendar", () => {
  const cal = {
    ...newWorldCalendar(
      "ordinary",
      (n) => `M${n}`,
      (n) => `D${n}`,
      "Moon",
    ),
    era: "AR",
  };
  it("counts days both ways, across years and before year 0", () => {
    for (const n of [0, 58, 59, 364, 365, 100_000, -1, -366]) expect(dayNumber(cal, dateOf(cal, n))).toBe(n);
    expect(addWorldDays(cal, { year: 3, month: 12, day: 31 }, 1)).toEqual({ year: 4, month: 1, day: 1 });
    expect(weekdayIndex(cal, dateOf(cal, -1))).toBe(6);
    expect(worldDateText(cal, { year: 12, month: 2, day: 31 })).toBe("28 M2, 12 AR");
  });
  it("has each moon full and new once a cycle", () => {
    const even = newWorldCalendar("even", String, String, "Moon");
    const phases = Array.from({ length: 30 }, (_, n) => moonPhase(even, even.moons[0], dateOf(even, n)));
    expect(phases.filter((p) => p === "full")).toHaveLength(1);
    expect(phases.filter((p) => p === "new")).toHaveLength(1);
  });
  it("brings holidays back every year and keeps them off the timeline; players get only what's shared", () => {
    const event = { notes: "", shared: false, yearly: false };
    const full = {
      ...cal,
      events: [
        { ...event, id: "h", title: "Harvest", date: { year: 1, month: 9, day: 1 }, yearly: true, shared: true },
        { ...event, id: "s", title: "The secret pact", date: { year: 2, month: 1, day: 5 } },
      ],
    };
    expect(eventsOn(full, { year: 700, month: 9, day: 1 })).toHaveLength(1);
    expect(timeline(full, [{ id: "x", title: "Session 1", notes: "", worldDate: { year: 1, month: 1, day: 1 } }]).map((m) => m.title)).toEqual(["Session 1", "The secret pact"]);
    const c = campaign({ worldCalendar: full });
    expect(JSON.stringify(sharedCampaign(c))).not.toContain("secret pact");
    expect(sharedCampaign({ ...c, veiled: true }).worldCalendar?.events).toEqual([]);
  });
});

describe("shops", () => {
  const item = { id: "i", name: "Rope", notes: "", priceCp: 250, stock: 3 };
  const shop: Shop = { id: "s", name: "Shop", description: "", open: true, items: [item], buys: 50, deals: [] };
  const purse = { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 };
  it("sells for its share of the price, some or all of a stack", () => {
    const def = reg.all("item").find((x) => x.costCp && x.costCp >= 1_000)!;
    const it_ = { id: "e", ref: def.ref, name: "", quantity: 2, equipped: false, attuned: false, notes: "", modifiers: [] };
    const seller = hero("Ann", { coins: purse, inventory: [it_, { ...it_, id: "own", ref: undefined, name: "A strange key", inside: "e" }] });
    expect(offerFor(shop, seller.inventory[0], reg)).toBe(Math.floor(def.costCp! / 2));
    expect(offerFor(shop, seller.inventory[1], reg)).toBe(0);
    expect(offerFor({ buys: 0 }, seller.inventory[0], reg)).toBe(0);
    const one = sellFor(seller, "e", 1, 150)!;
    expect(purseCp(one.coins)).toBe(150);
    expect(one.inventory[0].quantity).toBe(1);
    const both = sellFor(seller, "e", 2, 150)!;
    expect(purseCp(both.coins)).toBe(300);
    // What was packed in it is carried loose.
    expect(both.inventory).toMatchObject([{ id: "own", inside: undefined }]);
    expect(sellFor(seller, "e", 3, 150)).toBeUndefined();
    expect(sellFor(seller, "gone", 1, 150)).toBeUndefined();
  });
  it("pays exactly and gives change", () => {
    for (const [coins, price] of [
      [{ ...purse, pp: 1 }, 250],
      [{ ...purse, gp: 2, sp: 4, cp: 9 }, 231],
      [{ ...purse, ep: 1, gp: 1, cp: 5 }, 60],
      [{ ...purse, gp: 5 }, 500],
    ] as const) {
      const left = pay(coins, price)!;
      expect(purseCp(left)).toBe(purseCp(coins) - price);
      expect(Object.values(left).every((n) => n >= 0 && Number.isInteger(n))).toBe(true);
    }
    expect(pay({ ...purse, gp: 2 }, 201)).toBeUndefined();
  });
  it("moves coins and item, and empties the shelf for everyone, counting each purchase once", () => {
    const rich = hero("Ann", { coins: { ...purse, gp: 10 } });
    const after = buy(rich, shop, item, 2, 3, reg)!;
    expect(purseCp(after.coins)).toBe(500);
    expect(after.inventory.at(-1)).toMatchObject({ quantity: 2 });
    const c = campaign({ party: [after], shops: [shop, { ...shop, id: "closed", name: "Hidden den", open: false }] });
    const shared = sharedCampaign(c);
    expect(leftOnShelf(item, soldCounts(shared.board, [after]))).toBe(1);
    expect(leftOnShelf(item, soldCounts(shared.board))).toBe(1);
    expect(shared.shops.map((s) => s.id)).toEqual(["s"]);
    expect(buy(after, shop, item, 2, 1, reg)).toBeUndefined();
    expect(buy(hero("Bob"), shop, item, 1, 3, reg)).toBeUndefined();
  });
  it("sells for the price agreed, and the GM sees what was paid", () => {
    const after = buy(hero("Ann", { coins: { ...purse, gp: 2 } }), shop, item, 2, 3, reg, 90)!;
    expect(purseCp(after.coins)).toBe(20);
    expect(salesOf({ party: [after] }, "s")).toMatchObject([{ who: "Ann", purchase: { quantity: 2, paidCp: 180 } }]);
    expect(salesOf({ party: [after] }, "elsewhere")).toEqual([]);
    expect(buy(after, shop, item, 1, 1, reg, 21)).toBeUndefined();
  });
  it("gives the GM's best discount, to its character only, and only when the GM is the one who gives them", () => {
    const gm = { haggling: "gm" } as const;
    const deals = [
      { id: "a", to: "ann", percent: 10 },
      { id: "b", to: "ann", item: "i", percent: 25 },
    ];
    const cheap = { ...shop, deals };
    const other = { ...item, id: "j", priceCp: 1 };
    expect(priceFor(gm, cheap, item, "ann")).toBe(188);
    expect(priceFor(gm, cheap, { ...item, id: "j" }, "ann")).toBe(225);
    expect(priceFor(gm, cheap, item, "bob")).toBe(250);
    expect(priceFor({ haggling: "players" }, cheap, item, "ann")).toBe(250);
    expect(priceFor(gm, { deals: [{ id: "c", to: "ann", percent: 90 }] }, other, "ann")).toBe(1);
    expect(priceFor(gm, { deals: [{ id: "c", to: "ann", percent: 100 }] }, other, "ann")).toBe(0);
    // A new discount on the same thing takes the old one's place.
    expect(addDeal(cheap, { to: "ann", percent: 50 }).map((d) => [d.item, d.percent])).toEqual([
      ["i", 25],
      [undefined, 50],
    ]);
    // It reaches the players with the shop.
    expect(sharedCampaign(campaign({ shops: [cheap] })).shops[0].deals).toEqual(deals);
  });
});

describe("rolls, session zero and what stays with the GM", () => {
  const ann = withEvents(hero("Ann", { limits: [{ id: "l", text: "Spiders", kind: "line" }] }), [{ kind: "roll", name: "Stealth", amount: 17, detail: "d20 15" }]);
  const base = addGmRoll(addGmRoll(campaign({ party: [ann] }), { label: "Ambush", total: 19, detail: "", secret: true }), { label: "Weather", total: 4, detail: "", secret: false });
  it("shares rolls only when the GM turned it on, and never the secret ones", () => {
    expect(sharedCampaign(base).board.rolls).toEqual([]);
    expect(sharedCampaign(base).rolls).toEqual([]);
    const on = sharedCampaign({ ...base, rules: { ...base.rules, shareRolls: true } });
    expect(
      rollFeed(on, [])
        .map((r) => r.label)
        .sort(),
    ).toEqual(["Stealth", "Weather"]);
    expect(rollFeed(on, [ann]).filter((r) => r.label === "Stealth")).toHaveLength(1);
    expect(rollFeed(base)).toHaveLength(3);
  });
  it("keeps private limits, the GM's tables and what the display shows out of the shared file", () => {
    const c = campaign({
      ...base,
      tables: [{ id: "t", name: "Traitors", category: "other", rows: [] }],
      display: { show: "handout", id: "h", label: "Doom" },
      zero: { tone: "Grim", expectations: "", limits: [{ id: "a", text: "Torture", kind: "veil" }] },
    });
    const file = campaignFile(c);
    for (const secret of ["Spiders", "Traitors", "Doom", "Ambush"]) expect(file).not.toContain(secret);
    const joined = joinCampaign({ ...parseCampaignFile(file), zero: { tone: "", expectations: "", limits: [] } }, parseCampaignFile(file));
    expect(joined.zero).toMatchObject({ tone: "Grim", limits: [{ text: "Torture" }] });
  });
});

describe("the keepsake book", () => {
  it("holds what was written, in order, and nothing empty", () => {
    const c = hero("Ann");
    const page = { kind: "text" as const, text: "", entries: [] };
    const told: Character = {
      ...c,
      story: { ...c.story, backstory: "Born at sea." },
      notebook: {
        pages: [
          { ...page, id: "q", title: "Quests", text: "- [ ] " },
          {
            ...page,
            id: "l",
            kind: "log",
            title: "Log",
            entries: [
              { id: "2", date: "2026-02-01", text: "Then the cave." },
              { id: "1", date: "2026-01-01", text: "First the inn." },
            ],
          },
        ],
      },
    };
    const book = keepsake(told);
    expect(book.map((x) => x.title)).toEqual(["Story", "Log"]);
    expect(book[1].parts.map((p) => p.text)).toEqual(["First the inn.", "Then the cave."]);
    expect(keepsake(c)).toEqual([]);
  });
});

describe("the test bench", () => {
  const make = (id: string, content: EntityInput[]) => Pack.parse({ manifest: { ...newManifest(id, id) }, content });
  it("finds nothing wrong with packs that work", () => {
    expect(benchPack(packs.embers, [packs.srd52]).flatMap((r) => r.levels.flatMap((l) => l.problems))).toEqual([]);
    expect(benchPack(packs.embers, [packs.srd52])[0].levels.map((l) => l.level)).toEqual([1, 5, 11, 20]);
    expect(benchPack(packs.heroes, []).flatMap((r) => r.levels.flatMap((l) => l.problems))).toEqual([]);
    for (const [srd, name] of [
      [packs.srd52, "2024"],
      [packs.srd51, "2014"],
    ] as const)
      expect(
        benchPack(srd, []).flatMap((r) => r.levels.flatMap((l) => l.problems.map((p) => `${r.name} ${l.level}: ${p}`))),
        name,
      ).toEqual([]);
  });
  it("shows a choice that nothing fits", () => {
    const bad = template("subclass", "path", { classRef: "srd-5-2:fighter" }) as Extract<EntityInput, { kind: "subclass" }>;
    const pack = make("bad", [{ ...bad, optionalFeatureProgression: [{ name: "Dance steps", featureTypes: ["NOPE"], known: Array(20).fill(2) }] } as EntityInput]);
    const [run] = benchPack(pack, [packs.srd52]);
    expect(run.levels[0].problems).toEqual([]);
    expect(run.levels[1].problems.join()).toContain("Dance steps");
  });
});

describe("a compendium entry in a table", () => {
  const sword = { kind: "item" as const, ref: "p:item-sword", name: "Sword" };
  it("is a row that keeps its entry when the text is typed on", () => {
    const { rows, dice } = addEntry({ rows: [{ weight: 1, text: "Rats" }] }, sword);
    expect([rows[1], dice]).toEqual([{ weight: 1, text: "#[Sword]", ref: "p:item-sword" }, undefined]);
    expect(editRows(rows, "Rats\n3x #[Sword]\nBats").rows[1]).toEqual({ weight: 3, text: "#[Sword]", ref: "p:item-sword" });
  });
  it("takes the next number, and the die grows; a table is one to roll on", () => {
    const next = addEntry(rowsFromText("1-3 Nothing\n4 Rats"), { kind: "table", ref: "p:table-loot", name: "Loot" });
    expect(next.dice).toBe("1d5");
    expect(next.rows[2]).toEqual({ weight: 1, text: "#[Loot]", table: "p:table-loot", from: 5 });
    expect(tableGaps(next)).toBeUndefined();
    expect(addEntry({ dice: "2d6", rows: [] }, sword).dice).toBe("2d6");
  });
  const typed = (text: string) => ({ key: "x", name: "x", category: "other", rows: rowsFromText(text).rows });
  it("knows an entry typed as a reference, and how many", () => {
    const wolf = reg.all("creature").find((e) => e.name === "Wolf")!;
    const r = rollTable(typed("{2d4} #[Wolf]"), reg, seq(1, 2, 3));
    expect(r).toEqual([{ table: "x", text: "#[Wolf]", quantity: 5, gp: 0, ref: wolf.ref }]);
    expect(resultsToFight(campaign(), r, "Den", reg).campaign.encounters[0].members).toMatchObject([{ creatureRef: wolf.ref, count: 5 }]);
    // Among other words it's a link, not the result itself.
    expect(rollTable(typed("Tracks of a #[Wolf]"), reg, seq(1))[0]).toMatchObject({ text: "Tracks of a #[Wolf]", quantity: 1 });
    expect(rollTable(typed("Tracks of a #[Wolf]"), reg, seq(1))[0].ref).toBeUndefined();
  });
  it("rolls on a table typed as a reference, as often as it says", () => {
    const r = rollTable(typed("2 #[Odd things]"), reg, () => 1);
    expect(r.map((x) => x.table)).toEqual(["Odd things", "Odd things"]);
  });
  it("reaches the loot without the markup", () => {
    const next = resultsToLoot(campaign(), [{ table: "x", text: "A map to @[Bellhaven]", quantity: 1, gp: 0 }], reg);
    expect(next.stash.items[0].name).toBe("A map to Bellhaven");
  });
});
