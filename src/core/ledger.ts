/**
 * The GM's ledger: what players buy, sell and give each other, and what changed on their characters outside any
 * deal. The GM's own device writes it, each time a newer copy of a character arrives, by comparing it with the copy
 * the party had. Deals explain part of what changed in the purse and the inventory; whatever they don't explain is
 * noted as changed by hand, so nothing depends on the player's Weaver telling.
 */
import type { Campaign } from "./campaign";
import { totalLevel, type Character, type Offer } from "./character";
import type { LedgerEntry } from "./gmRecords";
import { nameFromRef, type ContentRegistry } from "./registry";
import { priceFor, purseCp } from "./shops";
import { shopForPlayers } from "./standing";

type Table = Pick<Campaign, "party" | "gifts" | "shops" | "rules" | "standings" | "ledger">;
type Carried = Pick<Character["inventory"][number], "id" | "ref" | "name">;

/** How many entries are kept. */
const KEEP = 500;
/** Coins and numbers are typed digit by digit, and each may arrive alone: edits this close are one. */
const SAME_EDIT_MS = 10 * 60_000;
/** Someone who isn't a shop gives about half, as the sell dialog suggests. */
const USUAL_SHARE = 50;

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
const keyOf = (e: { ref?: string; name?: string }) => e.ref ?? `~${slug(e.name ?? "")}`;

interface Moved {
  ref?: string;
  name?: string;
  n: number;
}

/** How many more or fewer of each thing it carries. Moving, splitting and renaming something changes nothing. */
function carriedChange(old: Character, next: Character): Map<string, Moved> {
  const was = new Map<string, Carried>(old.inventory.map((e) => [e.id, e]));
  const out = new Map<string, Moved>();
  const add = (key: string, e: Carried, n: number) => out.set(key, { ref: e.ref, name: e.name, n: (out.get(key)?.n ?? 0) + n });
  for (const e of old.inventory) add(keyOf(e), e, -e.quantity);
  for (const e of next.inventory) {
    const before = was.get(e.id);
    add(before && !before.ref && !e.ref ? keyOf(before) : keyOf(e), e, e.quantity);
  }
  return out;
}

/** What changed on a character, deals first. */
export function changes(c: Table, old: Character, next: Character, now = new Date().toISOString()): LedgerEntry[] {
  const out: LedgerEntry[] = [];
  // When the player's device says it happened, if that can be: a clock set back would hide it down the list.
  const when = (at: string) => (at >= old.updatedAt && at <= now ? at : now);
  const entry = (e: Omit<LedgerEntry, "characterId" | "at"> & { at?: string }) => out.push({ ...e, at: when(e.at ?? now), characterId: next.id });

  let coins = purseCp(next.coins) - purseCp(old.coins);
  const moved = carriedChange(old, next);
  const arrived = next.inventory.filter((e) => !old.inventory.some((x) => x.id === e.id));
  /** Takes what a deal accounts for out of what changed. */
  const explain = (x: { ref?: string; name?: string }, n: number) => {
    const keys = [x.ref, `~${slug(x.name ?? "")}`].filter((k): k is string => !!k && moved.has(k));
    // The buyer's Weaver may know by name an item the deal only names.
    const found = keys[0] ?? (n > 0 ? arrived.map(keyOf).find((k) => moved.get(k)?.n === n) : undefined);
    if (found) moved.set(found, { ...moved.get(found)!, n: moved.get(found)!.n - n });
  };
  const fresh = <T extends { id: string }>(before: T[], after: T[]) => after.filter((x) => !before.some((y) => y.id === x.id));

  for (const p of fresh(old.purchases, next.purchases)) {
    const shop = c.shops.find((s) => s.id === p.shopId);
    const item = shop && shopForPlayers(c, shop).items.find((x) => x.id === p.item);
    coins += p.paidCp;
    explain({ ref: item?.ref, name: p.name }, p.quantity);
    entry({
      id: p.id,
      kind: "bought",
      at: p.at,
      ref: item?.ref,
      name: p.name,
      quantity: p.quantity,
      cp: p.paidCp,
      usualCp: item && priceFor(c.rules, shop, item, next.id) * p.quantity,
      place: shop?.name,
    });
  }
  for (const s of fresh(old.sales, next.sales)) {
    const shop = c.shops.find((x) => x.id === s.shopId);
    coins -= s.gotCp;
    explain(s, -s.quantity);
    entry({ id: s.id, kind: "sold", at: s.at, ref: s.ref, name: s.name, quantity: s.quantity, cp: s.gotCp, share: shop ? shop.buys : USUAL_SHARE, place: shop?.name });
  }
  // Undone in Play. Sales older than the first one kept only fell off the list.
  for (const s of fresh(next.sales, old.sales)) {
    if (next.sales.length && s.at < next.sales[0].at) continue;
    coins += s.gotCp;
    explain(s, s.quantity);
    entry({ id: s.id, kind: "sold", ref: s.ref, name: s.name, quantity: s.quantity, cp: s.gotCp, undone: true });
  }

  const nameOf = (id: string) => c.party.find((p) => p.id === id)?.name;
  const handed = (o: Offer, way: 1 | -1) => {
    if (o.gp) coins -= way * o.gp * 100;
    if (o.item) explain(o.item, way * o.item.quantity);
  };
  for (const o of fresh(old.party.outbox, next.party.outbox)) {
    if (!o.item && !o.gp) continue;
    handed(o, -1);
    entry({ id: o.id, kind: "gave", at: o.at, ...(o.item ? { ref: o.item.ref, name: o.item.name, quantity: o.item.quantity } : { cp: (o.gp ?? 0) * 100 }), to: nameOf(o.to) });
  }
  // Turned down: it came back.
  for (const o of fresh(next.party.outbox, old.party.outbox)) if (c.party.find((p) => p.id === o.to)?.party.answered.some((a) => a.id === o.id && !a.accepted)) handed(o, 1);
  const offers = c.party.flatMap((p) => p.party.outbox.filter((o) => o.to === next.id));
  for (const a of fresh(old.party.answered, next.party.answered)) {
    const o = a.accepted && offers.find((x) => x.id === a.id);
    if (o) handed(o, 1);
  }

  for (const g of c.gifts) {
    if (g.characterId !== next.id || old.claimedGifts.includes(g.id) || !next.claimedGifts.includes(g.id)) continue;
    coins -= g.gp * 100;
    if (!g.gp) explain(g, g.quantity);
  }
  // Starting equipment, taken or given back.
  const started = (from: Character, to: Character, way: 1 | -1) => {
    for (const [ref, x] of Object.entries(to.startingEquipment)) {
      if (from.startingEquipment[ref]) continue;
      coins -= way * x.coins;
      for (const e of to.inventory) if (x.itemIds.includes(e.id)) explain(e, way * e.quantity);
    }
  };
  started(old, next, 1);
  started(next, old, -1);
  // Used up at the table, which the log already says. Opening a bundle turns it into loose ones.
  for (const e of fresh(old.log, next.log)) {
    if (e.kind !== "resource" || (e.amount ?? 0) < 1) continue;
    const key = [e.ref, `~${slug(e.name ?? "")}`].find((k) => k && moved.get(k)?.n);
    if (!key) continue;
    const x = moved.get(key)!;
    const bundle = x.n > 0 && [...moved.entries()].find(([k, y]) => k !== key && y.n < 0);
    if (bundle) {
      moved.set(bundle[0], { ...bundle[1], n: bundle[1].n + 1 });
      moved.set(key, { ...x, n: 0 });
    } else if (x.n < 0) moved.set(key, { ...x, n: x.n + 1 });
  }

  if (coins) entry({ id: crypto.randomUUID(), kind: "coins", cp: coins });
  for (const { ref, name, n } of moved.values()) if (n) entry({ id: crypto.randomUUID(), kind: "items", ref, name, quantity: n });

  const before = totalLevel(old);
  if (totalLevel(next) !== before) entry({ id: crypto.randomUUID(), kind: "level", from: before, now: totalLevel(next) });
  if (next.xp !== old.xp) entry({ id: crypto.randomUUID(), kind: "xp", from: old.xp, now: next.xp });
  // A character still being made changes all the time.
  if (before) {
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    // Going up a level may raise them; the level is noted already.
    if (totalLevel(next) === before && !same(old.abilityScores, next.abilityScores)) entry({ id: crypto.randomUUID(), kind: "abilities" });
    const own = (x: Character) => [{ ...x.custom, notes: "" }, x.hp.adjust];
    if (!same(own(old), own(next))) entry({ id: crypto.randomUUID(), kind: "adjustments" });
  }
  return out;
}

const DEALS: readonly LedgerEntry["kind"][] = ["bought", "sold", "gave"];
export const isDeal = (e: LedgerEntry) => DEALS.includes(e.kind);

/** Two edits by hand as one; undefined when the second took the first back. */
function joined(a: LedgerEntry, b: LedgerEntry): LedgerEntry | undefined {
  const e: LedgerEntry = { ...a, at: b.at };
  if (a.kind === "coins") e.cp = (a.cp ?? 0) + (b.cp ?? 0);
  if (a.kind === "items") e.quantity = (a.quantity ?? 0) + (b.quantity ?? 0);
  if (a.kind === "level" || a.kind === "xp") e.now = b.now;
  return e.cp === 0 || e.quantity === 0 || (e.now !== undefined && e.now === e.from) ? undefined : e;
}

/** The ledger with what a newer copy of a character changed, newest last. */
export function withChanges(c: Table, old: Character, next: Character, now = new Date().toISOString()): LedgerEntry[] {
  const found = changes(c, old, next, now);
  if (!found.length) return c.ledger;
  let out = [...c.ledger];
  for (const e of found) {
    const known = out.findIndex((x) => x.id === e.id);
    if (known >= 0) {
      if (e.undone) out[known] = { ...out[known], undone: true };
      continue;
    }
    const near = isDeal(e)
      ? undefined
      : [...out].reverse().find((x) => x.characterId === e.characterId && x.kind === e.kind && (e.kind !== "items" || keyOf(x) === keyOf(e)) && Date.parse(e.at) - Date.parse(x.at) < SAME_EDIT_MS);
    if (!near) out.push(e);
    else {
      const one = joined(near, e);
      out = out.flatMap((x) => (x !== near ? [x] : one ? [one] : []));
    }
  }
  return out.slice(-KEEP);
}

/** What it usually goes for, in copper; undefined when nobody can say. */
export function usualCp(e: LedgerEntry, reg?: ContentRegistry): number | undefined {
  if (e.kind === "bought") return e.usualCp;
  const cost = e.kind === "sold" && e.ref ? reg?.getKind(e.ref, "item")?.costCp : undefined;
  return cost === undefined ? undefined : Math.floor((cost * (e.share ?? USUAL_SHARE)) / 100) * (e.quantity ?? 1);
}

/** A price in the player's favour: less than usual to buy, or more than usual to sell. */
export function offPrice(e: LedgerEntry, reg?: ContentRegistry): boolean {
  const usual = usualCp(e, reg);
  if (usual === undefined || e.cp === undefined) return false;
  return e.kind === "bought" ? e.cp < usual : e.cp > usual;
}

/** The name the item carries, else its pack's. */
export const itemName = (e: Pick<LedgerEntry, "ref" | "name">, reg?: ContentRegistry): string => e.name || (e.ref ? (reg?.get(e.ref)?.name ?? nameFromRef(e.ref.replace(":item-", ":"))) : "");
