/**
 * Where a character is, between the GM's map and the character's notebook. A party member's pin on a map
 * puts them in the smallest drawn area (with an entry) around it, else in the map's own place; that wins
 * over what the player wrote. When the player names a place the map doesn't show them in, the GM is offered
 * to move the pin there.
 */
import type { LoreEntry, Pin } from "./lore";
import { centroid, insidePolygon, polygonArea } from "./mapData";

/** The place a character's pin puts them in, on any map of the world. */
export function mapPlaceOf(entries: LoreEntry[], characterId: string): { entryId: string; name: string; mapId: string } | undefined {
  for (const map of entries) {
    const pin = map.pins.find((p) => p.characterId === characterId);
    if (!pin) continue;
    let best: { entryId: string; area: number } | undefined;
    for (const r of map.map?.regions ?? []) {
      if (!r.entryId || !insidePolygon([pin.x, pin.y], r.points)) continue;
      const area = polygonArea(r.points);
      if (!best || area < best.area) best = { entryId: r.entryId, area };
    }
    const entryId = best?.entryId ?? map.id;
    const name = entries.find((e) => e.id === entryId)?.name;
    if (name) return { entryId, name, mapId: map.id };
  }
  return undefined;
}

/** Where on a map a place is: its pin, else the middle of its drawn area. */
export function spotOf(entries: LoreEntry[], entryId: string): { mapId: string; x: number; y: number } | undefined {
  for (const map of entries) {
    const pin = map.pins.find((p) => p.entryId === entryId);
    if (pin) return { mapId: map.id, x: pin.x, y: pin.y };
  }
  for (const map of entries) {
    const r = map.map?.regions.find((x) => x.entryId === entryId);
    if (r) {
      const [x, y] = centroid(r.points);
      return { mapId: map.id, x, y };
    }
  }
  return undefined;
}

/**
 * The world's entries with this character's pin moved to a place: off whatever map it was on, onto the map
 * that shows the place, just beside it. Undefined when no map shows the place.
 */
export function moveCharacterTo(entries: LoreEntry[], character: { id: string; name: string }, entryId: string): LoreEntry[] | undefined {
  const spot = spotOf(entries, entryId);
  if (!spot) return undefined;
  const old = entries.flatMap((e) => e.pins).find((p) => p.characterId === character.id);
  const pin: Pin = {
    ...(old ?? { id: crypto.randomUUID(), label: character.name, reveal: { mode: "inherit" as const } }),
    characterId: character.id,
    x: Math.min(100, spot.x + 1.5),
    y: Math.min(100, spot.y + 1.5),
  };
  return entries.map((e) => {
    const pins = e.pins.filter((p) => p.characterId !== character.id);
    return e.id === spot.mapId ? { ...e, pins: [...pins, pin] } : pins.length === e.pins.length ? e : { ...e, pins };
  });
}
