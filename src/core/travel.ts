/**
 * The road, a day at a time: how far it is on a map with a scale, then each day's weather and what the party meets.
 * Days pass in the world's calendar as they travel, so schemes move on too, and at the end their pins on the map
 * are where they arrived.
 */
import type { Campaign } from "./campaign";
import type { Character } from "./character";
import type { Roller } from "./dice";
import type { Journey } from "./gmRecords";
import { passTime, weatherOn } from "./livingWorld";
import type { LoreEntry } from "./lore";
import { distance, type MapPoint, pathLength } from "./mapData";
import type { ContentRegistry } from "./registry";
import { allTables, rollTable } from "./tables";
import { moveCharacterTo } from "./whereabouts";
import { addWorldDays } from "./worldCalendar";

/** Maps one can measure on: a picture that says how wide it is. */
export const travelMaps = (entries: LoreEntry[]): LoreEntry[] => entries.filter((e) => e.image && e.map?.width);

export interface Place {
  id: string;
  name: string;
  at: MapPoint;
  entryId?: string;
}
/** The named places pinned on a map (not the party's own pins). */
export const placesOn = (map: LoreEntry, entries: LoreEntry[]): Place[] =>
  map.pins
    .filter((p) => !p.characterId)
    .flatMap((p): Place[] => {
      const name = p.label || entries.find((e) => e.id === p.entryId)?.name;
      return name ? [{ id: p.id, name, at: [p.x, p.y], ...(p.entryId ? { entryId: p.entryId } : {}) }] : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name));

/** How long a way is, in the map's own unit: along a drawn route, or straight. `aspect`: the picture's height / width. */
export function wayLength(map: LoreEntry, way: { from: Place; to: Place } | { route: string }, aspect: number): number | undefined {
  const width = map.map?.width;
  if (!width) return undefined;
  if (!("route" in way)) return distance(way.from.at, way.to.at, aspect, width);
  const route = map.map?.routes.find((r) => r.id === way.route);
  return route && pathLength(route.points, aspect, width);
}
export const daysFor = (length: number, perDay: number): number => Math.min(1_000, Math.max(1, Math.ceil(Math.round((length / perDay) * 100) / 100)));

/** Days of food the party carries, counted by name ("Rations"): one feeds one for a day. */
export const foodCarried = (party: Character[], reg: ContentRegistry): number =>
  party.reduce((n, c) => n + c.inventory.filter((e) => /\brations?\b/i.test(e.name || (e.ref ? (reg.get(e.ref)?.name ?? "") : ""))).reduce((k, e) => k + e.quantity, 0), 0);

export const arrived = (j: Journey) => j.log.length >= j.days;

/** One day on the road. */
export function travelDay(c: Campaign, reg: ContentRegistry, roll: Roller): Campaign {
  const j = c.journey;
  if (!j || arrived(j)) return c;
  const cal = c.worldCalendar;
  let next = cal ? passTime(c, addWorldDays(cal, cal.today, 1), reg, roll) : c;
  const date = next.worldCalendar?.today;
  const weather = next.worldCalendar && date && weatherOn(next.worldCalendar, next.living, date);
  const table = j.chance > 0 && roll(100) <= j.chance ? allTables(c, reg).find((x) => x.key === j.table) : undefined;
  const met = table && rollTable(table, reg, roll).filter((r) => r.text || r.gp);
  const journey: Journey = { ...j, log: [...j.log, { ...(date ? { date } : {}), ...(weather ? { weather } : {}), ...(met?.length ? { met } : {}) }] };
  next = { ...next, journey };
  if (arrived(journey) && j.toId) {
    const entries = c.party.filter((p) => p.status === "active").reduce((list, p) => moveCharacterTo(list, p, j.toId!) ?? list, next.lore.entries);
    next = { ...next, lore: { ...next.lore, entries } };
  }
  return next;
}

/** Day after day, until they meet something or arrive. */
export function travelOn(c: Campaign, reg: ContentRegistry, roll: Roller): Campaign {
  let next = c;
  while (next.journey && !arrived(next.journey)) {
    next = travelDay(next, reg, roll);
    if (next.journey?.log.at(-1)?.met) break;
  }
  return next;
}
