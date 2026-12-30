/**
 * The map itself: the picture, zoomable and movable, with everything drawn on it (regions, routes,
 * labels, the battle grid, fog of war), pins, and the fight's tokens. The tool in hand decides what a
 * click or a drag does: look around, select and move things, drop pins, draw, paint fog, or measure.
 */
import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Layers as LayersIcon, MapPin, Maximize, Minus, Plus } from "lucide-react";
import type { Combatant } from "../../core/campaign";
import { areaCorners, battleDistance, battleScale, fromSelf } from "../../core/battle";
import type { BattleArea } from "../../core/battleRecords";
import { ancestors, type LoreEntry, type Pin, type PinTone } from "../../core/lore";
import { declutter } from "./declutter";
import { centroid, compactFog, describeLength, distance, pathLength, regionAt, regionShown, round2, snapToGrid, type FogStroke, type MapData, type MapPoint } from "../../core/mapData";
import { Button, cx } from "../kit";
import { type PartyFace, Portrait } from "../Portrait";
import { colorValue, iconOf, onColorValue, TONE_CLASS } from "./icons";
import { usePanZoom } from "./panZoom";
import { t, tn } from "@/i18n";

export type Tool = "look" | "select" | "pin" | "region" | "route" | "label" | "reveal" | "cover" | "measure";
export type Selection = { kind: "pin" | "region" | "route" | "label" | "token"; id: string };
export interface Layers {
  places: boolean;
  party: boolean;
  markers: boolean;
  regions: boolean;
  routes: boolean;
  labels: boolean;
  grid: boolean;
  tokens: boolean;
  fog: boolean;
}
export const ALL_LAYERS: Layers = { places: true, party: true, markers: true, regions: true, routes: true, labels: true, grid: true, tokens: true, fog: true };

/** Stroke and fill colours per tone, as CSS variables every palette defines. */
export const TONE_VAR: Record<PinTone, string> = { indigo: "var(--indigo)", gold: "var(--gold-fill)", madder: "var(--madder)", moss: "var(--moss)", ink: "var(--ink)" };

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

const pinKind = (p: Pin) => (p.characterId ? "party" : p.icon ? "markers" : "places");

/** How far in (times the whole-map scale) the view must be before pins of "only when zoomed in" kinds show. */
export const DETAIL_ZOOM = 2.5;

/** Is this point uncovered by the fog strokes (they apply in order)? */
export function inFogClear(x: number, y: number, strokes: FogStroke[], aspect: number): boolean {
  let clear = false;
  for (const s of strokes) if (Math.hypot(x - s.x, (y - s.y) * aspect) <= s.r) clear = s.op === "reveal";
  return clear;
}

/** One pin's look: a party token, a coloured marker, or the classic map pin (with a stack when it opens another map). */
function PinMark({ pin, target, partyName, face, selected }: { pin: Pin; target?: LoreEntry; partyName?: string; face?: PartyFace; selected?: boolean }) {
  const ring = selected ? "ring-3 ring-indigo ring-offset-1 ring-offset-surface" : "ring-2 ring-surface";
  // A party member with a portrait: their framed portrait, like everywhere else they show.
  if (pin.characterId && face?.look) return <Portrait look={face.look} size="token" className={cx(selected && "rounded-full ring-3 ring-indigo ring-offset-1 ring-offset-surface")} />;
  if (pin.characterId)
    return <span className={cx("grid size-8 place-items-center rounded-full bg-gold-fill text-xs font-bold text-on-gold shadow", ring)}>{initials(partyName ?? pin.label ?? "?") || "?"}</span>;
  if (pin.icon) {
    const Icon = iconOf(pin.icon);
    return (
      <span className={cx("grid size-8 place-items-center rounded-full shadow", TONE_CLASS[pin.tone ?? "indigo"], ring)}>
        <Icon className="size-4" />
      </span>
    );
  }
  return (
    <span className="relative block">
      {/* The entry's own colour, when it has one (gold while selected, as always). */}
      <MapPin
        className={cx("size-8 drop-shadow", selected ? "fill-gold text-ink" : "fill-indigo text-on-indigo")}
        style={!selected && target?.color ? { fill: colorValue(target.color), color: onColorValue(target.color) } : undefined}
      />
      {target?.image && (
        <span className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-surface text-indigo shadow-xs">
          <LayersIcon className="size-3" />
        </span>
      )}
    </span>
  );
}

type Drag =
  /** `fixed`: picked but not moved (locked in place, or a pin clicked while looking around). */
  | { kind: "pin" | "label" | "token"; id: string; x: number; y: number; moved: boolean; fixed?: boolean }
  | { kind: "area"; id: string; x: number; y: number; angle: number; from: MapPoint; moved: boolean }
  | { kind: "vertex"; shape: "region" | "route"; id: string; index: number; x: number; y: number; moved: boolean }
  | { kind: "fog"; strokes: FogStroke[] };

export interface StageProps {
  entry: LoreEntry;
  map: MapData;
  entries: LoreEntry[];
  party: PartyFace[];
  /** The GM sees hidden things through the fog; players don't see past it. */
  gm: boolean;
  tool: Tool;
  /** Fog brush radius, in % of the picture's width. */
  brush: number;
  layers: Layers;
  selected?: Selection;
  onSelect: (s: Selection | undefined) => void;
  /** Changes to the entry's pins or map (the GM only). */
  onChange?: (patch: Partial<Pick<LoreEntry, "pins" | "map">>) => void;
  onAddPin?: (x: number, y: number) => void;
  onAddLabel?: (x: number, y: number) => void;
  /** Points of the region or route being drawn. */
  draft: MapPoint[];
  onDraft: (points: MapPoint[]) => void;
  onFinishDraft: () => void;
  tokens: Combatant[];
  currentToken?: string;
  onMoveToken?: (id: string, pos: { x: number; y: number }) => void;
  /** A player's own tokens they may move now. The GM moves every one. */
  movable?: ReadonlySet<string>;
  /** How far a token may go, to compare what a drag covers with. */
  reach?: number;
  /** A player choosing who they hit: a tap on a token, and those chosen so far. */
  onPickToken?: (id: string) => void;
  targets?: ReadonlySet<string>;
  /** Spells' areas on the map, and the one this player moves. */
  areas?: BattleArea[];
  ownArea?: string;
  onMoveArea?: (id: string, to: Pick<BattleArea, "x" | "y" | "angle">) => void;
  /** Looking: a pin or region was clicked. */
  onOpenPin: (pin: Pin) => void;
  onOpenEntry: (id: string) => void;
  /** Bumped to centre the view on a point. */
  focus?: { x: number; y: number; n: number; zoom?: boolean | number };
  /** The picture's shape, once known (height / width). */
  onAspect?: (aspect: number) => void;
  /** Kinds whose pins show only when zoomed in. */
  zoomInKinds?: ReadonlySet<string>;
  className?: string;
}

export function MapStage(p: StageProps) {
  const { entry, map, gm, tool, layers } = p;
  const pz = usePanZoom({ min: 0.05, max: 12 });
  const layer = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const aspect = size.w ? size.h / size.w : 1;
  const H = 100 * aspect;
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hover, setHover] = useState<MapPoint | null>(null);
  const [measure, setMeasure] = useState<MapPoint[]>([]);
  const { fit, setView } = pz;
  const editing = gm && !!p.onChange;

  useEffect(() => {
    if (size.w) fit(size.w, size.h);
  }, [size, fit]);
  useEffect(() => {
    if (size.w) p.onAspect?.(aspect);
  }, [aspect, size.w, p.onAspect]);
  // Centre on something picked in the side list or found by a search (zooming in close enough to see the towns).
  useEffect(() => {
    const f = p.focus;
    const r = pz.box.current?.getBoundingClientRect();
    if (!f || !r || !size.w) return;
    const whole = Math.min(r.width / size.w, r.height / size.h) * 0.95;
    setView((v) => {
      const s = f.zoom ? Math.min(12, Math.max(v.s, whole * (typeof f.zoom === "number" ? f.zoom : DETAIL_ZOOM * 1.3))) : v.s;
      return { s, x: r.width / 2 - (f.x / 100) * size.w * s, y: r.height / 2 - (f.y / 100) * size.h * s };
    });
  }, [p.focus, size, setView, pz.box]);
  useEffect(() => {
    if (tool !== "measure") setMeasure([]);
  }, [tool]);

  const at = (clientX: number, clientY: number): MapPoint => {
    const r = layer.current!.getBoundingClientRect();
    return [round2(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100))), round2(Math.min(100, Math.max(0, ((clientY - r.top) / r.height) * 100)))];
  };
  /** Screen pixels to drawing units (% of width), for handles that keep their size when zooming. */
  const unit = (px: number) => (size.w ? (px / (size.w * pz.view.s)) * 100 : 1);
  // Only the GM can see through (switch off) the fog.
  const fogged = map.fog.on && (layers.fog || !gm);
  const hiddenByFog = (x: number, y: number) => !gm && map.fog.on && !inFogClear(x, y, map.fog.strokes, aspect);
  const setMap = (patch: Partial<MapData>) => p.onChange?.({ map: { ...map, ...patch } });

  // ---------- pointer work on the picture ----------

  const down = (e: ReactPointerEvent) => {
    if (!editing || (tool !== "reveal" && tool !== "cover")) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = at(e.clientX, e.clientY);
    setDrag({ kind: "fog", strokes: [{ op: tool, x, y, r: p.brush }] });
  };
  const move = (e: ReactPointerEvent) => {
    const pt = at(e.clientX, e.clientY);
    if (tool === "measure" || tool === "region" || tool === "route" || tool === "reveal" || tool === "cover") setHover(pt);
    if (!drag) return;
    if (drag.kind === "fog") {
      const last = drag.strokes[drag.strokes.length - 1];
      if (Math.hypot(pt[0] - last.x, (pt[1] - last.y) * aspect) > p.brush / 3) setDrag({ kind: "fog", strokes: [...drag.strokes, { op: last.op, x: pt[0], y: pt[1], r: p.brush }] });
      return;
    }
    if (drag.kind === "area") {
      const a = p.areas?.find((k) => k.id === drag.id);
      if (!a) return;
      // A cone or a line turns around whoever makes it; the others go where they're dragged.
      const next = fromSelf(a)
        ? { angle: Math.round((Math.atan2((pt[1] - a.y) * aspect, pt[0] - a.x) * 180) / Math.PI) }
        : { x: round2(Math.min(100, Math.max(0, a.x + pt[0] - drag.from[0]))), y: round2(Math.min(100, Math.max(0, a.y + pt[1] - drag.from[1]))) };
      return setDrag({ ...drag, ...next, moved: true });
    }
    if ("fixed" in drag && drag.fixed) return;
    const moved = drag.moved || Math.abs(pt[0] - drag.x) + Math.abs(pt[1] - drag.y) > 0.3;
    setDrag({ ...drag, x: pt[0], y: pt[1], moved });
  };
  const up = () => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    if (d.kind === "fog") return setMap({ fog: { ...map.fog, on: true, strokes: compactFog([...map.fog.strokes, ...d.strokes], aspect) } });
    if (d.kind === "area") return d.moved ? p.onMoveArea?.(d.id, { x: d.x, y: d.y, angle: d.angle }) : undefined;
    if (!d.moved) {
      if (d.kind === "vertex") return;
      if (d.kind === "token" && p.onPickToken) return p.onPickToken(d.id);
      if (d.kind === "pin") {
        const pin = entry.pins.find((x) => x.id === d.id);
        if (pin && tool === "look") p.onOpenPin(pin);
        else p.onSelect({ kind: "pin", id: d.id });
        return;
      }
      return p.onSelect({ kind: d.kind, id: d.id });
    }
    if (d.kind === "pin") p.onChange?.({ pins: entry.pins.map((x) => (x.id === d.id ? { ...x, x: d.x, y: d.y } : x)) });
    if (d.kind === "label") setMap({ labels: map.labels.map((l) => (l.id === d.id ? { ...l, x: d.x, y: d.y } : l)) });
    if (d.kind === "token") {
      const [x, y] = map.grid ? snapToGrid([d.x, d.y], map.grid, aspect) : [d.x, d.y];
      p.onMoveToken?.(d.id, { x, y });
    }
    if (d.kind === "vertex") {
      const list = d.shape === "region" ? map.regions : map.routes;
      const next = list.map((s) => (s.id === d.id ? { ...s, points: s.points.map((q, i) => (i === d.index ? ([d.x, d.y] as MapPoint) : q)) } : s));
      setMap(d.shape === "region" ? { regions: next as MapData["regions"] } : { routes: next as MapData["routes"] });
    }
  };
  const click = (e: ReactMouseEvent) => {
    if (pz.dragged.current) return;
    const pt = at(e.clientX, e.clientY);
    if (tool === "measure") return setMeasure((m) => (m.length >= 2 ? [pt] : [...m, pt]));
    if (tool === "look") return pickArea(pt);
    if (!editing) return;
    if (tool === "select") return p.onSelect(undefined);
    if (tool === "pin") return p.onAddPin?.(pt[0], pt[1]);
    if (tool === "label") return p.onAddLabel?.(pt[0], pt[1]);
    if (tool === "region" || tool === "route") return p.onDraft([...p.draft, pt]);
  };
  /**
   * Starts dragging something movable (GM, select tool; tokens with any tool but drawing ones). Something
   * locked in place is only picked.
   */
  const grab = (e: ReactPointerEvent, kind: "pin" | "label" | "token", id: string, x: number, y: number, locked?: boolean) => {
    const movable = kind === "token" && !editing ? tool === "look" && !!p.movable?.has(id) : editing && (tool === "select" || (kind === "token" && tool === "look"));
    // A player taps whoever they hit, also when there's nothing to move.
    const picks = kind === "token" && tool === "look" && !!p.onPickToken;
    if (!movable && !picks && !(kind === "pin" && tool === "look")) return;
    e.stopPropagation();
    const canMove = movable && !locked;
    if (canMove) e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ kind, id, x, y, moved: false, fixed: !canMove });
  };
  /**
   * Looking: a click on the map picks the area under it that waits to be picked (the smallest), shown with its
   * place's pin selected; a click outside every such area puts them away again.
   */
  const pickArea = (pt: MapPoint) => {
    const r = regionAt(visibleRegions, pt);
    if (!r) return p.selected && p.onSelect(undefined);
    const pin = r.entryId ? entry.pins.find((x) => x.entryId === r.entryId && !hiddenByFog(x.x, x.y)) : undefined;
    if (pin) p.onOpenPin(pin);
    else p.onSelect({ kind: "region", id: r.id });
  };
  const pickShape = (e: ReactMouseEvent, kind: "region" | "route" | "label", id: string, entryId?: string) => {
    // A shown area that waits to be picked lets the click through, to pick what's under it.
    if (tool === "look" && kind === "region" && map.regions.find((x) => x.id === id)?.onPick) return;
    if (tool === "select" && editing) {
      e.stopPropagation();
      p.onSelect({ kind, id });
    } else if (tool === "look" && entryId) {
      e.stopPropagation();
      p.onOpenEntry(entryId);
    }
  };

  /** The areas as they are now, with the one in hand where it's being dragged. */
  const areas = (p.areas ?? []).map((a) => (drag?.kind === "area" && drag.id === a.id ? { ...a, x: drag.x, y: drag.y, angle: drag.angle } : a));
  /** A token on its way: how far from where it stood. */
  const walking = drag?.kind === "token" && drag.moved ? p.tokens.find((x) => x.id === drag.id && x.pos) : undefined;
  const walk = (() => {
    if (!walking?.pos || drag?.kind !== "token") return undefined;
    const [x, y] = map.grid ? snapToGrid([drag.x, drag.y], map.grid, aspect) : [drag.x, drag.y];
    return { from: walking.pos, to: { x, y }, far: battleDistance(walking.pos, { x, y }, map, aspect) };
  })();
  const fogStrokes = drag?.kind === "fog" ? [...map.fog.strokes, ...drag.strokes] : map.fog.strokes;
  const posOf = (kind: string, id: string, x: number, y: number) => (drag && drag.kind === kind && "id" in drag && drag.id === id ? { x: drag.x, y: drag.y } : { x, y });
  const pointsOf = (shape: "region" | "route", id: string, pts: MapPoint[]) =>
    drag?.kind === "vertex" && drag.shape === shape && drag.id === id ? pts.map((q, i) => (i === drag.index ? ([drag.x, drag.y] as MapPoint) : q)) : pts;
  const svgPts = (pts: MapPoint[]) => pts.map(([x, y]) => `${x},${y * aspect}`).join(" ");
  const sel = p.selected;
  const cell = map.grid ? 100 / map.grid.cells : 0;
  /** Tokens fill a grid cell (growing with the zoom) when there's a grid, else keep a fixed size on screen. */
  const cellPx = map.grid && size.w ? (size.w * cell) / 100 : 0;
  const lengthText = (pts: MapPoint[]) => {
    if (!map.width || pts.length < 2) return "";
    const d = describeLength(pathLength(pts, aspect, map.width), map);
    return d.days !== undefined ? t("{length}, {days} days", { length: d.length, days: d.days }) : d.length;
  };
  const measuring = tool === "measure" && measure.length ? (measure.length === 1 && hover ? [measure[0], hover] : measure) : [];
  const gridId = `grid-${entry.id}`;
  const fogId = `fog-${entry.id}`;
  const hexS = cell / Math.sqrt(3);
  const hexPath = (cx: number, cy: number) =>
    `M${cx},${cy - hexS} L${cx + cell / 2},${cy - hexS / 2} L${cx + cell / 2},${cy + hexS / 2} L${cx},${cy + hexS} L${cx - cell / 2},${cy + hexS / 2} L${cx - cell / 2},${cy - hexS / 2} Z`;

  const visibleRegions = layers.regions ? map.regions.filter((r) => !hiddenByFog(...centroid(r.points))) : [];
  /** Pins of "only when zoomed in" kinds wait until the view is close enough, unless one is picked. */
  const near = pz.view.s >= pz.whole * DETAIL_ZOOM;
  const detail = (pin: Pin) => {
    if (near || !p.zoomInKinds?.size || !pin.entryId || (sel?.kind === "pin" && sel.id === pin.id)) return false;
    const typeId = p.entries.find((x) => x.id === pin.entryId)?.typeId;
    return !!typeId && p.zoomInKinds.has(typeId);
  };
  const placed = entry.pins.filter((pin) => layers[pinKind(pin)] && !hiddenByFog(pin.x, pin.y) && !detail(pin));
  // Broad places first (a kingdom before its towns), the picked pin and the party always.
  const depth = useMemo(() => new Map(p.entries.map((e) => [e.id, ancestors(p.entries, e.id).length])), [p.entries]);
  const nameOf = (pin: Pin) =>
    pin.label || (pin.characterId ? p.party.find((x) => x.id === pin.characterId)?.name : undefined) || (pin.entryId ? p.entries.find((x) => x.id === pin.entryId)?.name : undefined) || "";
  const s = pz.view.s;
  // Cheap enough to work out on every frame (a few hundred pins).
  const keep = (pin: Pin) => (sel?.kind === "pin" && sel.id === pin.id) || !!pin.characterId || !!pin.icon;
  const rank = (pin: Pin) => (keep(pin) ? -1 : pin.entryId ? (depth.get(pin.entryId) ?? 0) : 0);
  const { shown, named } = declutter(
    placed
      .map((pin, i) => ({ pin, i }))
      .sort((a, b) => rank(a.pin) - rank(b.pin) || a.i - b.i)
      .map(({ pin }) => ({ id: pin.id, x: (pin.x / 100) * size.w * s, y: (pin.y / 100) * size.h * s, chars: nameOf(pin).length, keep: keep(pin) })),
  );
  const visiblePins = placed.filter((pin) => shown.has(pin.id));

  return (
    <div className={cx("relative overflow-hidden bg-sunken touch-none select-none", p.className)}>
      <div
        ref={pz.box}
        className={cx("absolute inset-0", tool === "look" ? "cursor-grab active:cursor-grabbing" : tool === "select" ? "cursor-default" : "cursor-crosshair")}
        {...pz.handlers}
        onPointerLeave={() => setHover(null)}
      >
        {/* biome-ignore lint/a11y: drawing on a map is a pointer gesture by nature; everything placed is also listed in the side panel */}
        <div
          ref={layer}
          className="absolute top-0 left-0 origin-top-left"
          style={{ width: size.w || undefined, height: size.h || undefined, transform: `translate(${pz.view.x}px, ${pz.view.y}px) scale(${pz.view.s})` }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onClick={click}
          onDoubleClick={(e) => {
            if ((tool === "region" || tool === "route") && p.draft.length) {
              e.stopPropagation();
              p.onFinishDraft();
            }
          }}
        >
          <img
            src={entry.image}
            alt={entry.name}
            draggable={false}
            className="block size-full max-w-none"
            onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          />
          {size.w > 0 && (
            <svg className="absolute inset-0 size-full overflow-visible" viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" aria-hidden>
              <defs>
                {map.grid && (
                  <pattern id={gridId} patternUnits="userSpaceOnUse" x={map.grid.offsetX} y={map.grid.offsetY * aspect} width={cell} height={map.grid.kind === "square" ? cell : 3 * hexS}>
                    {map.grid.kind === "square" ? (
                      <path d={`M${cell},0 L0,0 L0,${cell}`} fill="none" stroke="var(--ink)" strokeOpacity={0.45} strokeWidth={1} vectorEffect="non-scaling-stroke" />
                    ) : (
                      <path
                        d={[hexPath(0, 0), hexPath(cell, 0), hexPath(cell / 2, 1.5 * hexS), hexPath(0, 3 * hexS), hexPath(cell, 3 * hexS)].join(" ")}
                        fill="none"
                        stroke="var(--ink)"
                        strokeOpacity={0.45}
                        strokeWidth={1}
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                  </pattern>
                )}
                {fogged && (
                  <mask id={fogId} maskUnits="userSpaceOnUse" x={0} y={0} width={100} height={H}>
                    <rect x={0} y={0} width={100} height={H} fill="white" />
                    {fogStrokes.map((s, i) => (
                      <circle key={i} cx={s.x} cy={s.y * aspect} r={s.r} fill={s.op === "reveal" ? "black" : "white"} />
                    ))}
                  </mask>
                )}
              </defs>

              {layers.regions &&
                map.regions.map((r) => {
                  const pts = pointsOf("region", r.id, r.points);
                  const [cx, cy] = centroid(pts);
                  const on = sel?.kind === "region" && sel.id === r.id;
                  if (!regionShown(r, sel, entry.pins)) {
                    // Waiting to be picked: hidden, except a faint outline for the GM to select and edit it.
                    if (!(editing && tool === "select")) return null;
                    return (
                      // biome-ignore lint/a11y: regions are also listed (and selectable) in the side panel
                      <g key={r.id} onClick={(e) => pickShape(e, "region", r.id, r.entryId)} className="cursor-pointer">
                        <polygon points={svgPts(pts)} fill="transparent" stroke={TONE_VAR[r.tone]} strokeOpacity={0.6} strokeWidth={1.5} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
                      </g>
                    );
                  }
                  return (
                    // biome-ignore lint/a11y: regions are also listed (and selectable) in the side panel
                    <g key={r.id} onClick={(e) => pickShape(e, "region", r.id, r.entryId)} className={cx_(tool, editing, !!r.entryId)}>
                      <polygon points={svgPts(pts)} fill={TONE_VAR[r.tone]} fillOpacity={on ? 0.35 : 0.2} stroke={TONE_VAR[r.tone]} strokeWidth={on ? 3 : 2} vectorEffect="non-scaling-stroke" />
                      {/* An area shown for its picked pin is named by the pin already. */}
                      {(r.label || r.entryId) && !(r.onPick && entry.pins.some((x) => x.entryId === r.entryId)) && (
                        <text
                          x={cx}
                          y={cy * aspect}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fontSize={unit(15)}
                          className="fill-ink font-serif font-bold"
                          paintOrder="stroke"
                          stroke="var(--surface)"
                          strokeWidth={unit(4)}
                        >
                          {r.label || p.entries.find((x) => x.id === r.entryId)?.name}
                        </text>
                      )}
                    </g>
                  );
                })}
              {layers.routes &&
                map.routes.map((r) => {
                  const pts = pointsOf("route", r.id, r.points);
                  const on = sel?.kind === "route" && sel.id === r.id;
                  const mid = pts[Math.floor(pts.length / 2)];
                  return (
                    // biome-ignore lint/a11y: routes are also listed (and selectable) in the side panel
                    <g key={r.id} onClick={(e) => pickShape(e, "route", r.id)} className={cx_(tool, editing, false)}>
                      <polyline points={svgPts(pts)} fill="none" stroke="transparent" strokeWidth={14} vectorEffect="non-scaling-stroke" />
                      <polyline
                        points={svgPts(pts)}
                        fill="none"
                        stroke={TONE_VAR[r.tone]}
                        strokeWidth={on ? 5 : 3.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeDasharray={r.dashed ? "8 6" : undefined}
                        vectorEffect="non-scaling-stroke"
                      />
                      {(r.label || (on && map.width)) && mid && (
                        <text
                          x={mid[0]}
                          y={mid[1] * aspect - unit(10)}
                          textAnchor="middle"
                          fontSize={unit(13)}
                          className="fill-ink font-medium"
                          paintOrder="stroke"
                          stroke="var(--surface)"
                          strokeWidth={unit(4)}
                        >
                          {[r.label, on ? lengthText(pts) : ""].filter(Boolean).join(", ")}
                        </text>
                      )}
                    </g>
                  );
                })}
              {layers.labels &&
                map.labels.map((l) => {
                  const pos = posOf("label", l.id, l.x, l.y);
                  const on = sel?.kind === "label" && sel.id === l.id;
                  return (
                    // biome-ignore lint/a11y/noStaticElementInteractions: text on a map is dragged with the pointer; it's also listed and editable in the side panel
                    <text
                      key={l.id}
                      x={pos.x}
                      y={pos.y * aspect}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize={l.size}
                      transform={`rotate(${l.rotation} ${pos.x} ${pos.y * aspect})`}
                      fill={TONE_VAR[l.tone]}
                      className={cx("font-serif font-bold italic", editing && tool === "select" && !l.locked && "cursor-move")}
                      paintOrder="stroke"
                      stroke={on ? "var(--indigo-wash)" : "var(--surface)"}
                      strokeOpacity={0.85}
                      strokeWidth={l.size / 6}
                      onPointerDown={(e) => grab(e as unknown as ReactPointerEvent, "label", l.id, l.x, l.y, l.locked)}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {l.text}
                    </text>
                  );
                })}
              {map.grid?.show && layers.grid && <rect x={0} y={0} width={100} height={H} fill={`url(#${gridId})`} pointerEvents="none" />}
              {fogged && <rect x={0} y={0} width={100} height={H} fill="var(--rail)" fillOpacity={gm ? 0.55 : 1} mask={`url(#${fogId})`} pointerEvents={gm ? "none" : "auto"} />}

              {layers.tokens &&
                areas.map((a) => {
                  const own = a.id === p.ownArea && tool === "look";
                  const look = {
                    fill: "var(--gold-fill)",
                    fillOpacity: 0.35,
                    stroke: "var(--gold)",
                    strokeWidth: own ? 3 : 2,
                    vectorEffect: "non-scaling-stroke",
                    className: own ? "cursor-move" : undefined,
                    pointerEvents: own ? undefined : ("none" as const),
                    onPointerDown: own
                      ? (e: ReactPointerEvent) => {
                          e.stopPropagation();
                          (e.currentTarget as Element).setPointerCapture(e.pointerId);
                          setDrag({ kind: "area", id: a.id, x: a.x, y: a.y, angle: a.angle, from: at(e.clientX, e.clientY), moved: false });
                        }
                      : undefined,
                    onClick: (e: ReactMouseEvent) => e.stopPropagation(),
                  };
                  return (
                    <g key={a.id} data-area={a.shape}>
                      {a.shape === "circle" ? (
                        <circle cx={a.x} cy={a.y * aspect} r={a.size} {...look} />
                      ) : (
                        <polygon
                          points={areaCorners(a, aspect)
                            .map((c) => c.join(","))
                            .join(" ")}
                          {...look}
                        />
                      )}
                    </g>
                  );
                })}
              {walk && (
                <line
                  x1={walk.from.x}
                  y1={walk.from.y * aspect}
                  x2={walk.to.x}
                  y2={walk.to.y * aspect}
                  stroke={p.reach !== undefined && walk.far > p.reach ? "var(--madder)" : "var(--indigo)"}
                  strokeWidth={3}
                  strokeDasharray="6 4"
                  vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                />
              )}

              {/* What's being drawn, the selected shape's corners, the measuring line, the brush. */}
              {p.draft.length > 0 && (
                <polyline
                  points={svgPts(hover ? [...p.draft, hover] : p.draft)}
                  fill={tool === "region" ? "var(--indigo)" : "none"}
                  fillOpacity={0.15}
                  stroke="var(--indigo)"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                />
              )}
              {editing &&
                tool === "select" &&
                (sel?.kind === "region" || sel?.kind === "route") &&
                (() => {
                  const shape = (sel.kind === "region" ? map.regions : map.routes).find((s) => s.id === sel.id);
                  if (!shape || shape.locked) return null;
                  return pointsOf(sel.kind, shape.id, shape.points).map(([x, y], i) => (
                    <circle
                      key={i}
                      cx={x}
                      cy={y * aspect}
                      r={unit(6)}
                      fill="var(--surface)"
                      stroke="var(--indigo)"
                      strokeWidth={2}
                      vectorEffect="non-scaling-stroke"
                      className="cursor-move"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        (e.currentTarget as Element).setPointerCapture(e.pointerId);
                        setDrag({ kind: "vertex", shape: sel.kind as "region" | "route", id: shape.id, index: i, x, y, moved: false });
                      }}
                    />
                  ));
                })()}
              {measuring.length === 2 && (
                <g pointerEvents="none">
                  <line
                    x1={measuring[0][0]}
                    y1={measuring[0][1] * aspect}
                    x2={measuring[1][0]}
                    y2={measuring[1][1] * aspect}
                    stroke="var(--madder)"
                    strokeWidth={2.5}
                    strokeDasharray="6 4"
                    vectorEffect="non-scaling-stroke"
                  />
                  <circle cx={measuring[0][0]} cy={measuring[0][1] * aspect} r={unit(4)} fill="var(--madder)" />
                </g>
              )}
              {(tool === "reveal" || tool === "cover") && hover && (
                <circle cx={hover[0]} cy={hover[1] * aspect} r={p.brush} fill="none" stroke="var(--gold-fill)" strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none" />
              )}
            </svg>
          )}

          {visiblePins.map((pin) => {
            const target = pin.entryId ? p.entries.find((x) => x.id === pin.entryId) : undefined;
            const face = pin.characterId ? p.party.find((x) => x.id === pin.characterId) : undefined;
            const who = face?.name;
            const label = pin.label || who || target?.name;
            const pos = posOf("pin", pin.id, pin.x, pin.y);
            const anchor = pin.characterId || pin.icon ? "-translate-y-1/2" : "-translate-y-full";
            return (
              <button
                key={pin.id}
                type="button"
                title={label}
                aria-label={label || t("Pin")}
                style={{ left: `${pos.x}%`, top: `${pos.y}%`, transform: `scale(${1 / pz.view.s})` }}
                onPointerDown={(e) => grab(e, "pin", pin.id, pin.x, pin.y, pin.locked)}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (tool === "look" ? p.onOpenPin(pin) : p.onSelect({ kind: "pin", id: pin.id }))}
                className={cx("group absolute origin-top-left hover:z-10 focus-visible:z-10", editing && tool === "select" && !pin.locked && "cursor-move")}
              >
                <span className={cx("absolute -translate-x-1/2", anchor)}>
                  <PinMark pin={pin} target={target} partyName={who} face={face} selected={sel?.kind === "pin" && sel.id === pin.id} />
                  {label && (
                    // A name with no room shows on hover or focus.
                    <span
                      className={cx(
                        "absolute top-full left-1/2 mt-0.5 -translate-x-1/2 rounded bg-surface/90 px-1.5 text-xs font-medium whitespace-nowrap text-ink shadow-xs",
                        !named.has(pin.id) && "hidden group-hover:block group-focus-visible:block",
                      )}
                    >
                      {label}
                    </span>
                  )}
                </span>
              </button>
            );
          })}

          {layers.tokens &&
            p.tokens
              .filter((x) => x.pos && (x.characterId || !hiddenByFog(x.pos.x, x.pos.y)))
              .map((x) => {
                const pos = posOf("token", x.id, x.pos!.x, x.pos!.y);
                const now = x.id === p.currentToken;
                const down = x.hp !== undefined && x.hp <= 0;
                const look = x.characterId ? p.party.find((m) => m.id === x.characterId)?.look : undefined;
                return (
                  <button
                    key={x.id}
                    type="button"
                    title={x.name}
                    aria-label={x.name}
                    aria-pressed={p.onPickToken ? !!p.targets?.has(x.id) : undefined}
                    onPointerDown={(e) => grab(e, "token", x.id, pos.x, pos.y)}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
                      if (step && x.pos && (editing || p.movable?.has(x.id))) {
                        // One cell at a time, or a fiftieth of the map without a grid.
                        const by = cell || 2;
                        const to: MapPoint = [Math.min(100, Math.max(0, x.pos.x + step[0] * by)), Math.min(100, Math.max(0, x.pos.y + (step[1] * by) / aspect))];
                        const [nx, ny] = map.grid ? snapToGrid(to, map.grid, aspect) : to;
                        e.preventDefault();
                        return p.onMoveToken?.(x.id, { x: round2(nx), y: round2(ny) });
                      }
                      if (e.key !== "Enter" && e.key !== " ") return;
                      e.preventDefault();
                      if (p.onPickToken) p.onPickToken(x.id);
                      else p.onSelect({ kind: "token", id: x.id });
                    }}
                    style={
                      cellPx
                        ? { left: `${pos.x}%`, top: `${pos.y}%`, width: cellPx * 0.85, height: cellPx * 0.85, fontSize: cellPx * 0.3, transform: "translate(-50%, -50%)" }
                        : { left: `${pos.x}%`, top: `${pos.y}%`, width: 32, height: 32, fontSize: 12, transform: `translate(-50%, -50%) scale(${1 / pz.view.s})` }
                    }
                    className={cx(
                      "absolute grid place-items-center rounded-full font-bold",
                      // With a portrait, the frame is the token's edge.
                      look
                        ? ""
                        : x.characterId
                          ? "overflow-hidden border-2 border-surface bg-gold-fill text-on-gold shadow-md"
                          : "overflow-hidden border-2 border-surface bg-madder text-surface shadow-md",
                      now && "ring-4 ring-indigo",
                      sel?.kind === "token" && sel.id === x.id && "outline-3 outline-offset-2 outline-indigo",
                      p.targets?.has(x.id) && "outline-4 outline-offset-2 outline-gold-fill",
                      down && "opacity-50 grayscale",
                      (editing || p.movable?.has(x.id)) && "cursor-move",
                      !editing && p.onPickToken && !p.movable?.has(x.id) && "cursor-pointer",
                    )}
                  >
                    {look ? <Portrait look={look} size="fill" /> : <span className="leading-none">{initials(x.name) || "?"}</span>}
                  </button>
                );
              })}
        </div>
      </div>

      {walk && (
        <div
          role="status"
          className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full rounded-md bg-surface/95 px-3 py-1.5 text-sm font-semibold whitespace-nowrap shadow-md"
          // Over the token, clear of the finger that drags it.
          style={{ left: pz.view.x + (walk.to.x / 100) * size.w * pz.view.s, top: pz.view.y + (walk.to.y / 100) * size.h * pz.view.s - Math.max(28, (cellPx * pz.view.s) / 2 + 8) }}
        >
          <span className={cx(p.reach !== undefined && walk.far > p.reach && "text-madder")}>
            {p.reach === undefined ? `${walk.far} ${battleScale(map).unit}` : t("{n} of {max} {unit}", { n: walk.far, max: p.reach, unit: battleScale(map).unit })}
          </span>
        </div>
      )}
      {measuring.length === 2 && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-md bg-surface/95 px-3 py-1.5 text-sm font-semibold shadow-md">
          {[map.width ? lengthText(measuring) : "", map.grid ? tn(Math.round(distance(measuring[0], measuring[1], aspect, map.grid.cells)), "{n} cell", "{n} cells") : ""].filter(Boolean).join(", ") ||
            t("Set the map's scale to measure distances.")}
        </div>
      )}

      <div className="absolute right-3 bottom-3 flex flex-col gap-1">
        <Button size="sm" className="size-9 p-0 shadow-md" aria-label={t("Zoom in")} onClick={() => pz.zoomBy(1.4)}>
          <Plus />
        </Button>
        <Button size="sm" className="size-9 p-0 shadow-md" aria-label={t("Zoom out")} onClick={() => pz.zoomBy(1 / 1.4)}>
          <Minus />
        </Button>
        <Button size="sm" className="size-9 p-0 shadow-md" aria-label={t("Show the whole map")} onClick={() => fit(size.w, size.h)}>
          <Maximize />
        </Button>
      </div>
    </div>
  );
}

/** Cursor for a clickable shape: a pointer when clicking does something with the tool in hand. */
function cx_(tool: Tool, editing: boolean, opens: boolean) {
  return (tool === "select" && editing) || (tool === "look" && opens) ? "cursor-pointer" : undefined;
}
