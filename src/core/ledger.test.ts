import { describe, expect, it } from "vitest";
import { mergeParty, newCampaign, sharedCampaign, type Campaign } from "./campaign";
import { claimGift } from "./campaignTools";
import { newCharacter, type Character, type InventoryEntry } from "./character";
import { isDeal, offPrice, usualCp } from "./ledger";
import type { LedgerEntry } from "./gmRecords";
import { campaignNews, dealNews, receive, EMPTY_BOX } from "./notifications";
import { answer, partyBoard, send, settle } from "./party";
import { consumeItem } from "./play";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import { buy, sellFor } from "./shops";
import { readFileSync } from "node:fs";

const reg = ContentRegistry.from([Pack.parse(JSON.parse(readFileSync("packs/srd-5-2/pack.json", "utf8")))]);
const purse = { pp: 0, gp: 100, ep: 0, sp: 0, cp: 0 };
const item = (id: string, more: Partial<InventoryEntry> = {}): InventoryEntry => ({ id, name: "", quantity: 1, equipped: false, attuned: false, notes: "", modifiers: [], ...more });
const hero = (id: string, more: Partial<Character> = {}): Character => ({
  ...newCharacter(id),
  id,
  name: id,
  campaignId: "c",
  coins: purse,
  updatedAt: "2026-01-01T10:00:00.000Z",
  ...more,
});
const crown = { id: "crown", ref: "srd-5-2:item-battleaxe", name: "Crown", notes: "", priceCp: 100_000_000 };
const table = (party: Character[], more: Partial<Campaign> = {}): Campaign => ({
  ...newCampaign("Tuesday", "5e-2024"),
  id: "c",
  party,
  shops: [{ id: "s", name: "The Heron", description: "", open: true, items: [crown], buys: 50, deals: [] }],
  ...more,
});
/** The character once more, saved a while later. */
let clock = Date.parse("2026-01-01T10:00:00.000Z");
const later = (c: Character, change: Partial<Character> = {}): Character => ({ ...c, ...change, updatedAt: new Date((clock += 1000)).toISOString() });
const short = (e: LedgerEntry) => [e.kind, e.name || e.ref, e.quantity, e.cp].filter((x) => x !== undefined);
const after = (c: Campaign, ...next: Character[]) => mergeParty(c, next).campaign;

describe("the GM's ledger", () => {
  it("a thing worth a million bought for next to nothing: noted with its usual price, and the GM is told", () => {
    const isla = hero("Isla");
    const old = table([isla]);
    const next = after(old, later(buy(isla, old.shops[0], crown, 1, undefined, reg, 1)!));
    expect(next.ledger.map(short)).toEqual([["bought", "Crown", 1, 1]]);
    expect(next.ledger[0]).toMatchObject({ usualCp: 100_000_000, place: "The Heron" });
    expect(offPrice(next.ledger[0])).toBe(true);
    expect(campaignNews(old, next, [])).toMatchObject([{ kind: "bought", who: "Isla", what: "Crown", cp: 1, usualCp: 100_000_000 }]);
    // Their own character is no news to the GM.
    expect(dealNews(old, next, [isla])).toEqual([]);
  });

  it("a deal at the usual price is told too, without a warning", () => {
    const isla = hero("Isla", { coins: { ...purse, gp: 1_000_000 } });
    const old = table([isla], { rules: { ...table([]).rules, haggling: "gm" } });
    old.shops[0].deals = [{ id: "d", to: "Isla", percent: 10 }];
    const next = after(old, later(buy(isla, old.shops[0], crown, 1, undefined, reg, 90_000_000)!));
    expect(offPrice(next.ledger[0])).toBe(false);
    const [news] = dealNews(old, next, []);
    expect(news.kind).toBe("bought");
    expect(news.usualCp).toBeUndefined();
  });

  it("coins and items no deal explains are noted, whatever else came with them", () => {
    const isla = hero("Isla");
    const old = table([isla]);
    const bought = buy(isla, old.shops[0], crown, 1, undefined, reg, 100)!;
    const next = after(old, later(bought, { coins: { ...bought.coins, gp: 599 }, inventory: [...bought.inventory, item("x", { name: "Vorpal sword" })] }));
    expect(next.ledger.map(short)).toEqual([
      ["bought", "Crown", 1, 100],
      ["coins", 50_000],
      ["items", "Vorpal sword", 1],
    ]);
    expect(dealNews(old, next, []).map((n) => n.kind)).toEqual(["bought", "coins", "items"]);
  });

  it("sales, with what the buyer usually gives, and one taken back", () => {
    const axe = item("a", { ref: "srd-5-2:item-battleaxe", quantity: 2 });
    const isla = hero("Isla", { inventory: [axe] });
    const old = table([isla]);
    const sold = later(sellFor(isla, "a", 1, 90_000, "s")!);
    const next = after(old, sold);
    expect(next.ledger.map((e) => [e.kind, e.ref, e.cp, e.place])).toEqual([["sold", axe.ref, 90_000, "The Heron"]]);
    expect(usualCp(next.ledger[0], reg)).toBe(Math.floor(reg.getKind(axe.ref!, "item")!.costCp! / 2));
    expect(offPrice(next.ledger[0], reg)).toBe(true);
    const back = after(next, later(sold, { inventory: isla.inventory, coins: isla.coins, sales: [] }));
    expect(back.ledger).toHaveLength(1);
    expect(back.ledger[0].undone).toBe(true);
    expect(dealNews(next, back, [])).toEqual([]);
  });

  it("what players give each other is one deal, not coins from nowhere", () => {
    const isla = hero("Isla", { inventory: [item("r", { name: "Rope", quantity: 3 })] });
    const maren = hero("Maren");
    let c = table([isla, maren]);
    const gave = later(send(send(isla, { to: "Maren", kind: "gold", gp: 40 }), { to: "Maren", kind: "item", itemId: "r", quantity: 2 }));
    c = after(c, gave);
    expect(c.ledger.map((e) => [e.kind, e.name ?? e.cp, e.to])).toEqual([
      ["gave", 4_000, "Maren"],
      ["gave", "Rope", "Maren"],
    ]);
    const [gold, rope] = partyBoard(c.party).offers;
    const took = later(answer(answer(maren, gold, true, reg), rope, false, reg));
    c = after(c, took);
    c = after(c, later(settle(gave, partyBoard(c.party))));
    expect(c.party[0].inventory.reduce((n, e) => n + e.quantity, 0)).toBe(3);
    expect(c.ledger).toHaveLength(2);
    expect(c.ledger.every(isDeal)).toBe(true);
  });

  it("the GM's gifts, starting equipment and what's used up aren't changes by hand", () => {
    const potion = "srd-5-2:item-potion-of-healing";
    const isla = hero("Isla", { inventory: [item("q", { ref: "srd-5-2:item-arrows-20" }), item("p", { ref: potion, quantity: 2 })] });
    const gifts = [
      { id: "g1", name: "Gold", quantity: 1, notes: "", characterId: "Isla", gp: 5, at: "" },
      { id: "g2", name: "Silver key", quantity: 1, notes: "", characterId: "Isla", gp: 0, at: "" },
    ];
    const old = table([isla], { gifts });
    let next = gifts.reduce((ch, g) => claimGift(ch, g, reg), isla);
    next = consumeItem(consumeItem(next, "q", reg), "p", reg);
    next = {
      ...next,
      inventory: [...next.inventory, item("s1", { name: "Lute" })],
      coins: { ...next.coins, sp: 5 },
      startingEquipment: { "srd-5-2:bard": { picks: ["a"], itemIds: ["s1"], coins: 50 } },
    };
    expect(after(old, later(next)).ledger).toEqual([]);
  });

  it("an amount typed digit by digit is one entry and one notification, and typed back it's none", () => {
    const isla = hero("Isla");
    const old = table([isla]);
    const one = after(old, later(isla, { coins: { ...purse, gp: 900 } }));
    const two = after(one, later(isla, { coins: { ...purse, gp: 9_000 } }));
    expect(two.ledger.map(short)).toEqual([["coins", 890_000]]);
    const first = receive(EMPTY_BOX, dealNews(old, one, []));
    const then = receive(first.box, dealNews(one, two, []));
    expect(then.fresh).toHaveLength(1);
    expect(then.box.items.map((n) => n.cp)).toEqual([890_000]);
    expect(after(two, later(isla)).ledger).toEqual([]);
  });

  it("renaming, splitting and moving things isn't a change; spending coins is noted but not told", () => {
    const isla = hero("Isla", { inventory: [item("r", { name: "Rope", quantity: 3 })] });
    const old = table([isla]);
    const next = after(old, later(isla, { inventory: [item("r", { name: "Rope", quantity: 1 }), item("r2", { name: "Rope", quantity: 2, inside: "bag" })], coins: { ...purse, gp: 90 } }));
    expect(next.ledger.map(short)).toEqual([["coins", -1_000]]);
    expect(dealNews(old, next, [])).toEqual([]);
    expect(after(old, later(isla, { inventory: [item("r", { name: "Old rope", quantity: 3 })] })).ledger).toEqual([]);
  });

  it("experience and adjustments are noted, and nothing of it reaches the players", () => {
    const isla = hero("Isla", { classes: [{ ...({} as Character["classes"][number]), classRef: "srd-5-2:bard", level: 3 }] });
    const next = after(table([isla]), later(isla, { xp: 300, hp: { ...isla.hp, adjust: 20 } }));
    expect(next.ledger.map((e) => e.kind)).toEqual(["xp", "adjustments"]);
    expect(sharedCampaign(next).ledger).toEqual([]);
  });

  it("a deal's time comes from the player, unless that can't be", () => {
    const isla = hero("Isla");
    const old = table([isla]);
    const past = buy(isla, old.shops[0], crown, 1, undefined, reg, 1, "2020-01-01T00:00:00.000Z")!;
    expect(after(old, later(past)).ledger[0].at > isla.updatedAt).toBe(true);
  });
});
