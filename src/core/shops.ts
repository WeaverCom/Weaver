/**
 * Shops the GM opens for the party. The GM writes the shelves; a player buys on their own device, which only
 * changes their character: the coins go, the item arrives, and the purchase is noted. Those notes reach everyone
 * through the GM's device (the board's `sold`), so the shelves empty for the whole party. Two players buying the
 * last one at the same moment both get it: the GM sees more sold than there was.
 */
import type { Campaign, PartyBoard, Shop, ShopDeal, ShopItem } from "./campaign";
import type { Character, Purchase, Sale } from "./character";
import { itemByName, takeOut, type Coins } from "./equipment";
import type { ContentRegistry, IndexedEntity } from "./registry";

const VALUE: [keyof Coins, number][] = [
  ["pp", 1000],
  ["gp", 100],
  ["ep", 50],
  ["sp", 10],
  ["cp", 1],
];
export const purseCp = (coins: Coins) => VALUE.reduce((n, [k, v]) => n + coins[k] * v, 0);

/** Pays a price: exact coins first, then the smallest coin that covers the rest is broken for change. Undefined when short. */
export function pay(coins: Coins, priceCp: number): Coins | undefined {
  if (purseCp(coins) < priceCp) return undefined;
  const next = { ...coins };
  let owed = priceCp;
  for (const [k, v] of VALUE) {
    const n = Math.min(next[k], Math.floor(owed / v));
    next[k] -= n;
    owed -= n * v;
  }
  if (!owed) return next;
  const [k, v] = [...VALUE].reverse().find(([coin, value]) => next[coin] > 0 && value > owed)!;
  next[k] -= 1;
  let change = v - owed;
  for (const [coin, value] of VALUE.filter(([c]) => c !== "pp" && c !== "ep")) {
    next[coin] += Math.floor(change / value);
    change %= value;
  }
  return next;
}

/** "2 gp 5 sp". Empty for nothing. */
export const priceText = (cp: number, locale = "en") =>
  VALUE.filter(([k]) => k !== "pp" && k !== "ep")
    .flatMap(([k, v]) => {
      const n = Math.floor(cp / v);
      cp -= n * v;
      return n ? [`${n.toLocaleString(locale)} ${k}`] : [];
    })
    .join(" ");

/** How many of each shelf item are sold, each purchase counted once. */
export function soldCounts(board: Pick<PartyBoard, "sold">, mine: Character[] = []): Map<string, number> {
  const all = new Map(board.sold.map((s) => [s.id, s]));
  for (const c of mine) for (const p of c.purchases) all.set(p.id, { id: p.id, item: p.item, quantity: p.quantity });
  const out = new Map<string, number>();
  for (const s of all.values()) out.set(s.item, (out.get(s.item) ?? 0) + s.quantity);
  return out;
}

/** How many are left; undefined when it never runs out. */
export const leftOnShelf = (item: ShopItem, sold: Map<string, number>): number | undefined => (item.stock === undefined ? undefined : Math.max(0, item.stock - (sold.get(item.id) ?? 0)));

/** What one costs a character: the shelf's price, less the best discount the GM gave them. */
export function priceFor(rules: Pick<Campaign["rules"], "haggling">, shop: Pick<Shop, "deals">, item: ShopItem, characterId: string): number {
  if (rules.haggling !== "gm") return item.priceCp;
  const off = Math.max(0, ...shop.deals.filter((d) => d.to === characterId && (!d.item || d.item === item.id)).map((d) => d.percent));
  // A discount never makes something free by rounding; only 100 % does.
  return off === 100 ? 0 : item.priceCp && Math.max(1, Math.round((item.priceCp * (100 - off)) / 100));
}

/** Buys for a character, at `eachCp` for one. Undefined when the purse is short or the shelf is. */
export function buy(
  ch: Character,
  shop: Shop,
  item: ShopItem,
  quantity: number,
  left: number | undefined,
  reg: ContentRegistry,
  eachCp = item.priceCp,
  now = new Date().toISOString(),
): Character | undefined {
  const n = Math.floor(quantity);
  if (n < 1 || (left !== undefined && n > left)) return undefined;
  const paidCp = Math.max(0, Math.floor(eachCp)) * n;
  const coins = pay(ch.coins, paidCp);
  if (!coins) return undefined;
  const def = item.ref ? reg.getKind(item.ref, "item") : itemByName(item.name, reg);
  const purchase: Purchase = { id: crypto.randomUUID(), shopId: shop.id, item: item.id, name: item.name, quantity: n, paidCp, at: now };
  return {
    ...ch,
    coins,
    inventory: [
      ...ch.inventory,
      {
        id: crypto.randomUUID(),
        ...(def ? { ref: def.ref } : {}),
        name: def && def.name.toLowerCase() === item.name.toLowerCase() ? "" : item.name,
        quantity: n,
        equipped: false,
        attuned: false,
        notes: item.notes,
        modifiers: [],
      },
    ],
    purchases: [...ch.purchases, purchase].slice(-2_000),
    updatedAt: now,
  };
}

/** What a shop pays for one of a carried item, in copper pieces; 0 when it isn't interested or the price isn't known. */
export function offerFor(shop: Pick<Shop, "buys">, entry: Character["inventory"][number], reg: ContentRegistry): number {
  const def = entry.ref ? reg.getKind(entry.ref, "item") : itemByName(entry.name, reg);
  return Math.floor(((def?.costCp ?? 0) * shop.buys) / 100);
}

/** Sells some of a carried item for a price each: what a shop offers, or what was agreed with someone. Undefined when there aren't that many. */
export function sellFor(ch: Character, entryId: string, quantity: number, eachCp: number, shopId?: string, now = new Date().toISOString()): Character | undefined {
  const entry = ch.inventory.find((e) => e.id === entryId);
  if (!entry || quantity < 1 || quantity > entry.quantity) return undefined;
  const gotCp = Math.max(0, Math.floor(eachCp)) * quantity;
  let owed = gotCp;
  const coins = { ...ch.coins };
  for (const [k, v] of VALUE.filter(([coin]) => coin !== "pp" && coin !== "ep")) {
    coins[k] += Math.floor(owed / v);
    owed %= v;
  }
  const sale: Sale = { id: crypto.randomUUID(), ...(shopId ? { shopId } : {}), ...(entry.ref ? { ref: entry.ref } : {}), name: entry.name, quantity, gotCp, at: now };
  return { ...ch, coins, inventory: takeOut(ch.inventory, entryId, quantity), sales: [...ch.sales, sale].slice(-200), updatedAt: now };
}

const saveShops = (c: Campaign, shops: Shop[]): Campaign => ({ ...c, shops, updatedAt: new Date().toISOString() });
export function addShop(c: Campaign, name: string): { campaign: Campaign; id: string } {
  const id = crypto.randomUUID();
  return { campaign: saveShops(c, [...c.shops, { id, name, description: "", open: false, items: [], buys: 50, deals: [] }]), id };
}
export const updateShop = (c: Campaign, id: string, patch: Partial<Omit<Shop, "id">>): Campaign =>
  saveShops(
    c,
    c.shops.map((s) => (s.id === id ? { ...s, ...patch } : s)),
  );
export const removeShop = (c: Campaign, id: string): Campaign =>
  saveShops(
    c,
    c.shops.filter((s) => s.id !== id),
  );
/** A discount for a character, instead of the one they had on the same thing. */
export const addDeal = (shop: Shop, deal: Omit<ShopDeal, "id">): ShopDeal[] => [...shop.deals.filter((d) => d.to !== deal.to || d.item !== deal.item), { ...deal, id: crypto.randomUUID() }];

/** What the party bought in a shop, newest first. */
export const salesOf = (c: Pick<Campaign, "party">, shopId: string): { who: string; purchase: Purchase }[] =>
  c.party.flatMap((ch) => ch.purchases.filter((p) => p.shopId === shopId).map((purchase) => ({ who: ch.name, purchase }))).sort((a, b) => b.purchase.at.localeCompare(a.purchase.at));

/** A pack's item on the shelf, at its own price. */
export const shelfItem = (def: IndexedEntity<"item">): ShopItem => ({ id: crypto.randomUUID(), ref: def.ref, name: def.name, notes: "", priceCp: def.costCp ?? 0 });
