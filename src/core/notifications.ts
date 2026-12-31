/**
 * What's worth telling someone about their campaigns: worked out by comparing a campaign as it was with the
 * one that just arrived. Each piece of news is data, not text, so it reads in the person's language, and has
 * an id made from what it's about, so the same thing is never told twice.
 */
import { z } from "zod";
import { handoutsFor, type Campaign } from "./campaign";
import type { Character } from "./character";
import { customItems, customItemKey, mixStatus } from "./mixing";
import { itemName, offPrice, usualCp } from "./ledger";
import type { ContentRegistry } from "./registry";
import { asksFor } from "./asks";
import { planFor } from "./downtime";
import { mustAnswer } from "./lending";
import { levelRequests } from "./progress";
import { hasAnswered, nextBooking } from "./schedule";

export const NEWS_KINDS = [
  // For players
  "ask",
  "booked",
  "moved",
  "cancelled",
  "handout",
  "gift",
  "offer",
  "downtime",
  "results",
  "call",
  "share",
  // For everyone
  "soon",
  // For the GM
  "answered",
  "joined",
  "level",
  "item",
  "mix",
  "device",
  "bought",
  "sold",
  "gave",
  "coins",
  "items",
  "lent",
] as const;
export type NewsKind = (typeof NEWS_KINDS)[number];

export const News = z.object({
  id: z.string().max(300),
  kind: z.enum(NEWS_KINDS),
  at: z.string(),
  campaignId: z.string(),
  campaign: z.string(),
  /** One of this device's characters it's for: opening it goes there. */
  characterId: z.string().optional(),
  /** Who did it, or whom it's about. */
  who: z.string().optional(),
  what: z.string().optional(),
  /** When a session starts. */
  start: z.string().optional(),
  /** A level, or an amount of gold. */
  n: z.number().optional(),
  /** Deals, in copper: what was paid or received, and the usual price when this one is in the player's favour. */
  cp: z.number().optional(),
  usualCp: z.number().optional(),
  /** Who got it. */
  to: z.string().optional(),
});
export type News = z.infer<typeof News>;

/** What can be turned off together. */
export const TOPICS = {
  sessions: ["ask", "booked", "moved", "cancelled", "soon", "answered"],
  story: ["handout", "gift", "offer", "downtime", "results", "call", "share"],
  requests: ["joined", "level", "item", "mix", "device", "lent"],
  deals: ["bought", "sold", "gave", "coins", "items"],
} as const satisfies Record<string, readonly NewsKind[]>;
export type Topic = keyof typeof TOPICS;
export const topicOf = (kind: NewsKind): Topic => (Object.keys(TOPICS) as Topic[]).find((k) => (TOPICS[k] as readonly NewsKind[]).includes(kind))!;

const about = (c: Campaign, kind: NewsKind, key: string, more: Partial<News> = {}): News => ({ id: `${kind}:${key}`, kind, at: new Date().toISOString(), campaignId: c.id, campaign: c.name, ...more });

/** What's new for this person in a campaign that just arrived. `mine` are their characters in it. */
export function campaignNews(old: Campaign, next: Campaign, mine: readonly Character[], now = Date.now(), reg?: ContentRegistry): News[] {
  return next.role === "dm" ? [...gmNews(old, next, new Set(mine.map((m) => m.id))), ...dealNews(old, next, mine, reg)] : playerNews(old, next, mine, now);
}

function playerNews(old: Campaign, next: Campaign, mine: readonly Character[], now: number): News[] {
  const out: News[] = [];
  const open = new Set(old.schedule.polls.filter((p) => !p.closed).map((p) => p.id));
  for (const p of next.schedule.polls)
    if (!p.closed && !open.has(p.id) && !mine.some((m) => m.replies.some((r) => r.pollId === p.id && hasAnswered(r)))) out.push(about(next, "ask", p.id, { what: p.title }));

  const before = new Map(old.schedule.bookings.map((b) => [b.id, b]));
  for (const b of next.schedule.bookings) {
    const was = before.get(b.id);
    before.delete(b.id);
    if (Date.parse(b.start) < now || was?.start === b.start) continue;
    out.push(about(next, was ? "moved" : "booked", `${b.id}:${b.start}`, { what: b.title, start: b.start }));
  }
  for (const b of before.values()) if (Date.parse(b.start) > now) out.push(about(next, "cancelled", `${b.id}:${b.start}`, { what: b.title, start: b.start }));

  const ids = mine.map((m) => m.id);
  const read = new Set(handoutsFor(old, ids).map((h) => h.id));
  for (const h of handoutsFor(next, ids)) if (!read.has(h.id)) out.push(about(next, "handout", h.id, { what: h.title }));

  const free = next.downtime;
  if (free && !free.done && old.downtime?.id !== free.id && mine.some((m) => !planFor(free, m))) out.push(about(next, "downtime", free.id, { n: free.days }));
  if (free?.done && !(old.downtime?.id === free.id && old.downtime.done) && mine.some((m) => free.results.some((r) => r.characterId === m.id))) out.push(about(next, "results", free.id));

  for (const m of mine) {
    out.push(...giftNews(next, m));
    if (next.shareAsk && next.shareAsk.id !== old.shareAsk?.id && mustAnswer(next, m)) out.push(about(next, "share", `${next.shareAsk.id}:${m.id}`, { who: m.name }));
    const asked = new Set(old.asks.map((a) => a.id));
    for (const a of asksFor(next, m, now)) if (!asked.has(a.id)) out.push(about(next, "call", `${a.id}:${m.id}`, { characterId: m.id, who: m.name }));
    const done = new Set(m.party.answered.map((a) => a.id));
    const had = new Set(old.board.offers.map((o) => o.id));
    for (const o of next.board.offers)
      if (o.to === m.id && !had.has(o.id) && !done.has(o.id)) out.push(about(next, "offer", o.id, { characterId: m.id, who: next.board.members.find((x) => x.id === o.from)?.name ?? "" }));
  }
  return out;
}

/** Gifts from the GM this character hasn't received yet. */
export const giftNews = (c: Campaign, ch: Character): News[] =>
  c.gifts
    .filter((g) => g.characterId === ch.id && !ch.claimedGifts.includes(g.id))
    .map((g) => about(c, "gift", g.id, { characterId: ch.id, who: ch.name, ...(g.gp ? { n: g.gp } : { what: g.quantity > 1 ? `${g.name} × ${g.quantity}` : g.name }) }));

/** The GM's own characters (`own`) are left out: they know what they did. */
function gmNews(old: Campaign, next: Campaign, own: ReadonlySet<string>): News[] {
  const out: News[] = [];
  const was = new Map(old.party.map((m) => [m.id, m]));
  const asked = new Set(levelRequests(old).map((r) => `${r.character.id}:${r.level}`));
  for (const r of levelRequests(next))
    if (!own.has(r.character.id) && !asked.has(`${r.character.id}:${r.level}`)) out.push(about(next, "level", `${r.character.id}:${r.level}`, { who: r.character.name, n: r.level }));
  for (const m of next.party) {
    if (own.has(m.id)) continue;
    const before = was.get(m.id);
    if (m.lent?.campaignId === next.id && m.lent.at !== before?.lent?.at) out.push(about(next, "lent", `${m.id}:${m.lent.at}`, { who: m.name }));
    if (!before) out.push(about(next, "joined", `${next.id}:${m.id}`, { who: m.name }));
    const items = new Set((before ? customItems(before) : []).map((e) => e.id));
    for (const e of customItems(m))
      if (!items.has(e.id) && mixStatus(next.mixes, m.id, customItemKey(e.id)) === "pending") out.push(about(next, "item", `${m.id}:${e.id}`, { who: m.name, what: e.name }));
    for (const p of next.schedule.polls) {
      if (p.closed) continue;
      const said = (c: Character | undefined) => !!c?.replies.some((r) => r.pollId === p.id && hasAnswered(r));
      if (said(m) && !said(before)) out.push(about(next, "answered", `${p.id}:${m.id}`, { who: m.name }));
    }
  }
  return out;
}

/**
 * Deals the players made, and coins or items they added by hand. Every one is told, whatever the price: the GM sees
 * at once when it isn't the shelf's.
 */
export function dealNews(old: Campaign, next: Campaign, mine: readonly Character[], reg?: ContentRegistry): News[] {
  const before = new Map(old.ledger.map((e) => [e.id, e]));
  return next.ledger.flatMap((e): News[] => {
    const who = next.party.find((m) => m.id === e.characterId);
    const was = before.get(e.id);
    if (!who || e.undone || mine.some((m) => m.id === e.characterId)) return [];
    const name = itemName(e, reg);
    const what = name && (e.quantity ?? 1) > 1 ? `${name} × ${e.quantity}` : name;
    const about_ = { who: who.name, ...(what ? { what } : {}), ...(e.cp === undefined ? {} : { cp: e.cp }) };
    if (e.kind === "bought" || e.kind === "sold" || e.kind === "gave")
      return was ? [] : [about(next, e.kind, e.id, { ...about_, ...(offPrice(e, reg) ? { usualCp: usualCp(e, reg) } : {}), ...(e.to ? { to: e.to } : {}) })];
    // Spending coins or using things up is everyday play. An edit that went on growing is told again, with its total.
    const n = e.kind === "coins" ? (e.cp ?? 0) : e.kind === "items" ? (e.quantity ?? 0) : 0;
    const had = e.kind === "coins" ? (was?.cp ?? 0) : (was?.quantity ?? 0);
    if (n <= 0 || n <= had) return [];
    // Something the player wrote in already waits for the GM's decision ("item").
    if (e.kind === "items" && !e.ref && customItems(who).some((x) => x.name === e.name)) return [];
    return [about(next, e.kind as "coins" | "items", `${e.id}:${n}`, about_)];
  });
}

const HOUR = 3_600_000;
/** Reminds of the next session a day before and an hour before. */
export function reminders(campaigns: readonly Campaign[], now = Date.now()): News[] {
  return campaigns.flatMap((c) => {
    const b = nextBooking(c.schedule, now);
    const left = b ? Date.parse(b.start) - now : 0;
    if (!b || left <= 0 || left > 24 * HOUR) return [];
    return [about(c, "soon", `${b.id}:${b.start}:${left <= HOUR ? "hour" : "day"}`, { what: b.title, start: b.start })];
  });
}

export interface Box {
  /** Newest first. */
  items: (News & { read: boolean })[];
  /** Ids already told, also of cleared ones. */
  told: string[];
}
export const EMPTY_BOX: Box = { items: [], told: [] };
const KEEP = 100;

/** Puts news in the box; what was told before stays out. Returns what was really new. */
export function receive(box: Box, news: readonly News[]): { box: Box; fresh: News[] } {
  const told = new Set(box.told);
  const fresh = news.filter((n) => !told.has(n.id) && told.add(n.id));
  if (!fresh.length) return { box, fresh };
  // An hour before the session, yesterday's reminder is of no use; a moved session replaces its old date.
  const stale = (x: News) => fresh.some((n) => x.start && n.start && n.campaignId === x.campaignId && x.id.split(":")[1] === n.id.split(":")[1] && (n.kind === x.kind || n.start !== x.start));
  // An edit by hand that grew takes the place of its smaller self.
  const grown = (x: News) => (x.kind === "coins" || x.kind === "items") && fresh.some((n) => n.kind === x.kind && x.id.split(":")[1] === n.id.split(":")[1]);
  return {
    box: { items: [...fresh.map((n) => ({ ...n, read: false })).reverse(), ...box.items.filter((x) => !stale(x) && !grown(x))].slice(0, KEEP), told: [...told].slice(-1000) },
    fresh,
  };
}
