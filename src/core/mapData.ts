/**
 * What a map holds beyond its picture and pins (core/lore.ts): drawn regions, routes and text labels,
 * a scale for measuring distance and travel time, a battle grid, fog of war, and other levels (floors).
 * All positions are percentages of the picture (0–100 from the left / top), so they stay put whatever
 * size it's shown at. Every drawn thing has its own visibility, like fields and pins.
 */
import { z } from "zod";
import { FieldReveal, PIN_TONES } from "./reveal";

const Coord = z.number().min(0).max(100);
export const MapPoint = z.tuple([Coord, Coord]);
export type MapPoint = z.infer<typeof MapPoint>;

/** An area on the map (a district, a forest, a kingdom), optionally standing for a world entry. */
export const Region = z.object({
  id: z.string(),
  points: z.array(MapPoint).min(3).max(400),
  label: z.string().max(120).default(""),
  entryId: z.string().optional(),
  tone: z.enum(PIN_TONES).default("indigo"),
  /** Drawn only while picked: its entry's pin is clicked, or the region is chosen in the list. Keeps a busy map clear. */
  onPick: z.boolean().default(false),
  /** Locked in place: the GM can't move it by accident (it can still be picked and edited). */
  locked: z.boolean().optional(),
  reveal: FieldReveal.default({ mode: "inherit" }),
});
export type Region = z.infer<typeof Region>;

/**
 * Is a region drawn now? Always, unless it waits to be picked: then while it is selected, or while a pin
 * of the same entry is.
 */
export function regionShown(r: Pick<Region, "id" | "onPick" | "entryId">, selected: { kind: string; id: string } | undefined, pins: { id: string; entryId?: string }[]): boolean {
  if (!r.onPick) return true;
  if (selected?.kind === "region") return selected.id === r.id;
  if (selected?.kind !== "pin" || !r.entryId) return false;
  return pins.find((x) => x.id === selected.id)?.entryId === r.entryId;
}

/** A line on the map: a road, a river, the party's path. Its length shows with the map's scale. */
export const Route = z.object({
  id: z.string(),
  points: z.array(MapPoint).min(2).max(400),
  label: z.string().max(120).default(""),
  tone: z.enum(PIN_TONES).default("gold"),
  dashed: z.boolean().default(false),
  /** Locked in place: the GM can't move it by accident (it can still be picked and edited). */
  locked: z.boolean().optional(),
  reveal: FieldReveal.default({ mode: "inherit" }),
});
export type Route = z.infer<typeof Route>;

/** Words written on the map ("The Sea of Swords"). */
export const MapLabel = z.object({
  id: z.string(),
  x: Coord,
  y: Coord,
  text: z.string().min(1).max(200),
  /** Height of the letters, in % of the picture's width. */
  size: z.number().min(0.5).max(20).default(2.5),
  rotation: z.number().min(-180).max(180).default(0),
  tone: z.enum(PIN_TONES).default("ink"),
  /** Locked in place: the GM can't move it by accident (it can still be picked and edited). */
  locked: z.boolean().optional(),
  reveal: FieldReveal.default({ mode: "inherit" }),
});
export type MapLabel = z.infer<typeof MapLabel>;

/** One stroke of the fog brush: uncovers (or covers again) a circle. Strokes apply in order. */
export const FogStroke = z.object({
  op: z.enum(["reveal", "cover"]),
  x: Coord,
  y: Coord,
  /** Radius, in % of the picture's width. */
  r: z.number().min(0.1).max(100),
});
export type FogStroke = z.infer<typeof FogStroke>;

export const MapData = z.object({
  /** How far it is across the whole picture, left to right, in `unit`s (e.g. 600 miles). */
  width: z.number().positive().max(1_000_000).optional(),
  unit: z.string().max(20).default("ft"),
  /** How far the party travels in a day, in `unit`s, for travel times. */
  perDay: z.number().positive().max(100_000).optional(),
  grid: z
    .object({
      kind: z.enum(["square", "hex"]).default("square"),
      /** Cells across the picture's width. */
      cells: z.number().min(1).max(300).default(20),
      offsetX: z.number().min(-50).max(50).default(0),
      offsetY: z.number().min(-50).max(50).default(0),
      show: z.boolean().default(true),
    })
    .optional(),
  regions: z.array(Region).max(300).default([]),
  routes: z.array(Route).max(300).default([]),
  labels: z.array(MapLabel).max(300).default([]),
  /** Fog of war: when on, players see only what the strokes reveal. */
  fog: z.object({ on: z.boolean().default(false), strokes: z.array(FogStroke).max(4000).default([]) }).default({ on: false, strokes: [] }),
  /** Other maps that are levels of this one (floors of a tower, dungeon depths), in order. */
  levels: z.array(z.string()).max(40).default([]),
});
export type MapData = z.infer<typeof MapData>;

export const emptyMap = (): MapData => MapData.parse({});

/** Keeps stored coordinates short: two decimals is finer than any screen. */
export const round2 = (n: number) => Math.round(n * 100) / 100;

// ---------- geometry ----------

/** Distance between two points in `unit`s, using the picture's shape (height / width) and the map's width. */
export function distance(a: MapPoint, b: MapPoint, aspect: number, width: number): number {
  const dx = b[0] - a[0];
  const dy = (b[1] - a[1]) * aspect;
  return (Math.hypot(dx, dy) / 100) * width;
}

export function pathLength(points: MapPoint[], aspect: number, width: number): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i], aspect, width);
  return total;
}

/** "12 miles" or "12 miles · 1.5 days", for a measured length. */
export function describeLength(length: number, map: Pick<MapData, "unit" | "perDay">): { length: string; days?: number } {
  const n = length >= 100 ? Math.round(length) : Math.round(length * 10) / 10;
  return { length: `${n} ${map.unit}`, ...(map.perDay ? { days: Math.round((length / map.perDay) * 10) / 10 } : {}) };
}

/** Where to write a region's name: the average of its corners (good enough for the shapes people draw). */
export function centroid(points: MapPoint[]): MapPoint {
  const n = Math.max(1, points.length);
  return [points.reduce((s, p) => s + p[0], 0) / n, points.reduce((s, p) => s + p[1], 0) / n];
}

/** Is a point inside a polygon (even-odd rule)? */
export function insidePolygon([x, y]: MapPoint, pts: MapPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** A polygon's area (in %², enough to compare sizes). */
export function polygonArea(pts: MapPoint[]): number {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
  return Math.abs(a / 2);
}

/** A pin in the map's list, with the pins that sit inside its zone. */
export interface PinNode<P> {
  pin: P;
  children: PinNode<P>[];
  /** Pins inside, at every depth. */
  count: number;
}

/**
 * The map's pins as a tree: a pin whose entry has a region drawn (a zone) holds the pins that sit inside
 * that region, the smallest zone around each pin winning, so a town sits in its county, the county in its
 * kingdom. Worked out from where things are: move a pin out of a zone and it's no longer inside.
 */
export function pinTree<P extends { id: string; x: number; y: number; entryId?: string }>(pins: P[], regions: Pick<Region, "points" | "entryId">[]): PinNode<P>[] {
  const zones = new Map<string, MapPoint[][]>();
  for (const r of regions) if (r.entryId) zones.set(r.entryId, [...(zones.get(r.entryId) ?? []), r.points]);
  const area = (entryId: string) => Math.max(...(zones.get(entryId) ?? []).map(polygonArea));
  // A zone's pin: the first pin pointing at the zone's entry.
  const zonePin = new Map<string, P>();
  for (const p of pins) if (p.entryId && zones.has(p.entryId) && !zonePin.has(p.entryId)) zonePin.set(p.entryId, p);
  const parentOf = new Map<string, string>();
  for (const p of pins) {
    const own = p.entryId && zonePin.get(p.entryId) === p ? area(p.entryId) : 0;
    let best: P | undefined;
    let bestArea = Infinity;
    for (const [entryId, polys] of zones) {
      const host = zonePin.get(entryId);
      if (!host || host === p || entryId === p.entryId) continue;
      const a = area(entryId);
      // Only a bigger zone can hold a zone, so two zones never hold each other.
      if (a <= own || a >= bestArea || !polys.some((pts) => insidePolygon([p.x, p.y], pts))) continue;
      [best, bestArea] = [host, a];
    }
    if (best) parentOf.set(p.id, best.id);
  }
  const build = (p: P): PinNode<P> => {
    const children = pins.filter((c) => parentOf.get(c.id) === p.id).map(build);
    return { pin: p, children, count: children.reduce((n, c) => n + 1 + c.count, 0) };
  };
  return pins.filter((p) => !parentOf.has(p.id)).map(build);
}

/** The region waiting to be picked that a click at `p` lands in: the smallest, so a city wins over its kingdom. */
export function regionAt<R extends Pick<Region, "points" | "onPick">>(regions: R[], p: MapPoint): R | undefined {
  let best: R | undefined;
  let bestArea = Infinity;
  for (const r of regions) {
    if (!r.onPick || !insidePolygon(p, r.points)) continue;
    const a = polygonArea(r.points);
    if (a < bestArea) [best, bestArea] = [r, a];
  }
  return best;
}

/** Size of one grid cell in `unit`s, when the map has a width. */
export const cellSize = (map: MapData): number | undefined => (map.width && map.grid ? map.width / map.grid.cells : undefined);

/**
 * The middle of the grid cell holding a point (to snap tokens). Square grids: the square's middle.
 * Hex grids (pointy-top, cells across = hexes per row): the nearest hex centre.
 */
export function snapToGrid(p: MapPoint, grid: NonNullable<MapData["grid"]>, aspect: number): MapPoint {
  const w = 100 / grid.cells; // cell width in % of the picture's width
  // Work in "width units" on both axes so cells are true squares / hexes.
  const x = p[0] - grid.offsetX;
  const y = p[1] * aspect - grid.offsetY * aspect;
  let cx: number;
  let cy: number;
  if (grid.kind === "square") {
    cx = (Math.floor(x / w) + 0.5) * w;
    cy = (Math.floor(y / w) + 0.5) * w;
  } else {
    // Pointy-top hexes, width w: radius s = w / √3, rows 1.5·s apart, odd rows shifted half a hex.
    const s = w / Math.sqrt(3);
    const rowH = 1.5 * s;
    let best: [number, number] = [0, 0];
    let bestD = Infinity;
    const r0 = Math.round(y / rowH);
    for (let r = r0 - 1; r <= r0 + 1; r++) {
      const shift = r % 2 ? w / 2 : 0;
      const c = Math.round((x - shift) / w);
      for (let cc = c - 1; cc <= c + 1; cc++) {
        const hx = cc * w + shift;
        const hy = r * rowH;
        const d = Math.hypot(hx - x, hy - y);
        if (d < bestD) {
          bestD = d;
          best = [hx, hy];
        }
      }
    }
    [cx, cy] = best;
  }
  return [round2(Math.min(100, Math.max(0, cx + grid.offsetX))), round2(Math.min(100, Math.max(0, (cy + grid.offsetY * aspect) / aspect)))];
}

/** Drops fog strokes that later "cover" strokes make pointless, so the list doesn't grow forever. */
export function compactFog(strokes: FogStroke[], aspect = 1): FogStroke[] {
  const apart = (a: FogStroke, b: FogStroke) => Math.hypot(a.x - b.x, (a.y - b.y) * aspect);
  const out: FogStroke[] = [];
  for (const s of strokes) {
    if (s.op === "cover") {
      // A reveal entirely inside this cover is gone for good.
      for (let i = out.length - 1; i >= 0; i--) {
        const o = out[i];
        if (o.op === "reveal" && apart(o, s) + o.r <= s.r) out.splice(i, 1);
      }
      // Covering fog that nothing revealed does nothing.
      if (!out.some((o) => o.op === "reveal" && apart(o, s) < o.r + s.r)) continue;
    }
    out.push(s);
  }
  return out.slice(-4000);
}
