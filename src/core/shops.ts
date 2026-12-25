/**
 * Shops the GM opens for the party. The GM writes the shelves; a player buys on their own device, which only
 * changes their character: the coins go, the item arrives, and the purchase is noted. Those notes reach everyone
 * through the GM's device (the board's `sold`), so the shelves empty for the whole party. Two players buying the
 * last one at the same moment both get it: the GM sees more sold than there was.
 */
import type { Campaign, PartyBoard, Shop, ShopItem } from "./campaign";
import type { Character, Purchase } from "./character";
import { itemByName, type Coins } from "./equipment";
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
export const priceText = (cp: number) =>
  VALUE.filter(([k]) => k !== "pp" && k !== "ep")
    .flatMap(([k, v]) => {
      const n = Math.floor(cp / v);
      cp -= n * v;
      return n ? [`${n} ${k}`] : [];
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

/** Buys for a character. Undefined when the purse is short or the shelf is. */
export function buy(ch: Character, shop: Shop, item: ShopItem, quantity: number, left: number | undefined, reg: ContentRegistry, now = new Date().toISOString()): Character | undefined {
  const n = Math.floor(quantity);
  if (n < 1 || (left !== undefined && n > left)) return undefined;
  const paidCp = item.priceCp * n;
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

/** Sells one of a carried item. Undefined when it can't be sold here. */
export function sell(ch: Character, shop: Shop, entryId: string, reg: ContentRegistry, now = new Date().toISOString()): Character | undefined {
  const entry = ch.inventory.find((e) => e.id === entryId);
  let owed = entry && entry.quantity > 0 ? offerFor(shop, entry, reg) : 0;
  if (!entry || !owed) return undefined;
  const coins = { ...ch.coins };
  for (const [k, v] of VALUE.filter(([coin]) => coin !== "pp" && coin !== "ep")) {
    coins[k] += Math.floor(owed / v);
    owed %= v;
  }
  const inventory =
    entry.quantity > 1
      ? ch.inventory.map((e) => (e.id === entryId ? { ...e, quantity: e.quantity - 1 } : e))
      : ch.inventory.filter((e) => e.id !== entryId).map((e) => (e.inside === entryId ? { ...e, inside: undefined } : e));
  return { ...ch, coins, inventory, updatedAt: now };
}

const saveShops = (c: Campaign, shops: Shop[]): Campaign => ({ ...c, shops, updatedAt: new Date().toISOString() });
export function addShop(c: Campaign, name: string): { campaign: Campaign; id: string } {
  const id = crypto.randomUUID();
  return { campaign: saveShops(c, [...c.shops, { id, name, description: "", open: false, items: [], buys: 50 }]), id };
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
/** A pack's item on the shelf, at its own price. */
export const shelfItem = (def: IndexedEntity<"item">): ShopItem => ({ id: crypto.randomUUID(), ref: def.ref, name: def.name, notes: "", priceCp: def.costCp ?? 0 });
