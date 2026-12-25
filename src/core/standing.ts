/**
 * What factions and people think of the party, from -10 (sworn enemies) to 10 (devoted friends), with the deeds
 * that moved it. It sways their schemes (when the GM wants) and the prices in their shops: players only ever see
 * the final price.
 */
import type { Campaign, Scheme, Shop } from "./campaign";

const within = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
export const scoreOf = (c: Pick<Campaign, "standings">, entryId?: string): number => (entryId ? (c.standings.find((s) => s.entryId === entryId)?.score ?? 0) : 0);

export const watchStanding = (c: Campaign, entryId: string): Campaign => (c.standings.some((s) => s.entryId === entryId) ? c : { ...c, standings: [...c.standings, { entryId, score: 0, deeds: [] }] });
export const dropStanding = (c: Campaign, entryId: string): Campaign => ({ ...c, standings: c.standings.filter((s) => s.entryId !== entryId) });

/** The party did something they liked or didn't. The newest deed comes first. */
export function addDeed(c: Campaign, entryId: string, change: number, why = ""): Campaign {
  const date = c.worldCalendar?.today;
  const deed = { id: crypto.randomUUID(), change, why: why.trim().slice(0, 300), ...(date ? { date } : {}) };
  return { ...c, standings: c.standings.map((s) => (s.entryId === entryId ? { ...s, score: within(s.score + change, -10, 10), deeds: [deed, ...s.deeds].slice(0, 200) } : s)) };
}

/** How often a scheme's step works. One who hates the party tries harder; a friend drags their feet: 5 points of a hundred each. */
export const chanceOf = (c: Pick<Campaign, "standings">, s: Scheme): number => (s.swayed ? within(s.chance - scoreOf(c, s.entryId) * 5, 1, 100) : s.chance);

/** What the party pays in a shop, in percent: 5 % less for each point, 5 % more for each below zero. */
export const priceShare = (c: Pick<Campaign, "standings">, shop: Pick<Shop, "entryId">): number => 100 - scoreOf(c, shop.entryId) * 5;

/** The shop as players get it: the prices for them, without whose it is. */
export function shopForPlayers(c: Pick<Campaign, "standings">, { entryId, ...shop }: Shop): Shop {
  const share = priceShare(c, { entryId });
  return share === 100 ? shop : { ...shop, items: shop.items.map((x) => ({ ...x, priceCp: x.priceCp && Math.max(1, Math.round((x.priceCp * share) / 100)) })) };
}
