/**
 * Maps: any world entry with a picture. A workspace that fits its box or fills the whole window: the
 * map (MapStage) with floating tools, the levels of a building or dungeon, and a side panel (MapPanel)
 * listing what's on it, the layers, and (for the GM) the chosen thing's editor and the map's settings.
 * The GM can show a map to the players; their apps offer to open it and follow along.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ChevronRight,
  Cloud,
  Eye,
  Hand,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minimize2,
  MousePointer2,
  PanelRight,
  Presentation,
  Redo2,
  Route as RouteIcon,
  Ruler,
  Shapes,
  Type,
  Undo2,
  X,
} from "lucide-react";
import type { CampaignRules, Combat } from "../../core/campaign";
import { currentCombatant } from "../../core/campaignTools";
import { ancestors, newId, type EntryType, type LoreEntry, type Pin } from "../../core/lore";
import { centroid, emptyMap, type MapData, type MapPoint } from "../../core/mapData";
import { Button, cx, SelectBox, Tabs } from "../kit";
import type { PartyFace } from "../Portrait";
import { ask } from "../confirm";
import { setLiveSync } from "../campaignSync";
import type { RevealOptions } from "./RevealControl";
import { ALL_LAYERS, inFogClear, MapStage, type Layers, type Selection, type Tool } from "./MapStage";
import type { MapBattle } from "./Battle";
import { ItemsList, LayersList, MapSettings, SelectedEditor } from "./MapPanel";
import { FindBox } from "./FindBox";
import { EMPTY_HISTORY, redo, undo, record, type MapHistory } from "./mapHistory";
import { useUndoKeys } from "../undoKeys";
import { iconOf } from "./icons";
import { t } from "@/i18n";

export interface MapViewProps {
  entries: LoreEntry[];
  party: PartyFace[];
  /** The map to show first (give the view a `key` with it to switch maps from outside). */
  startId?: string;
  /** GM: changes an entry (its pins, map data, visibility). Absent for players. */
  onChangeEntry?: (id: string, patch: Partial<LoreEntry>) => void;
  opts?: RevealOptions;
  /** Opens an entry in the Entries view. */
  onOpenEntry: (id: string) => void;
  /** The world's kinds, for making an entry for a pin or region (GM). */
  types?: EntryType[];
  /** GM: makes an entry of a kind inside this map's entry and points the pin or region at it. */
  onCreateLinked?: (mapId: string, target: { kind: "pin" | "region"; id: string }, typeId: string) => void;
  /** GM: a button that makes a new map entry from a picture. */
  newMap?: ReactNode;
  /** GM: a picker that makes a new level (a map entry inside this one) from a picture. */
  newLevel?: (parentId: string) => ReactNode;
  /** GM: replaces the picture. */
  replacePicture?: (entryId: string) => ReactNode;
  combat?: Combat;
  onMoveToken?: (id: string, pos: { x: number; y: number } | undefined) => void;
  /** The fight's map: what players do on it themselves, and what the GM sees of it (Battle.tsx). */
  battle?: MapBattle;
  onBattle?: (entryId: string | undefined) => void;
  onPlaceTokens?: () => void;
  /** GM: when players may move their own token. */
  tokenMoves?: CampaignRules["tokenMoves"];
  onTokenMoves?: (v: CampaignRules["tokenMoves"]) => void;
  /** The map the players are being shown, and (GM) a way to change it. */
  showingId?: string;
  /** `reveal`: the map was hidden, and the GM agreed to reveal it to everyone to show it. */
  onShow?: (entryId: string | undefined, reveal?: boolean) => void;
  /** An entry to find on the map at once: its pin picked and the view brought close to it. */
  focusEntry?: string;
  /** Takes the place of the full screen button, for a screen that has its own way to fill and close. */
  corner?: ReactNode;
  /** Open straight in full screen; `onExitFull` runs when it's closed (a map opened from a notice). */
  startFull?: boolean;
  onExitFull?: () => void;
}

const TOOLS: { id: Tool; icon: typeof Hand; label: () => string; gm: boolean }[] = [
  { id: "look", icon: MousePointer2, label: () => t("Look around (click pins to open them)"), gm: false },
  { id: "select", icon: Hand, label: () => t("Select and move"), gm: true },
  { id: "pin", icon: MapPin, label: () => t("Drop pins"), gm: true },
  { id: "region", icon: Shapes, label: () => t("Draw a region"), gm: true },
  { id: "route", icon: RouteIcon, label: () => t("Draw a route"), gm: true },
  { id: "label", icon: Type, label: () => t("Write text"), gm: true },
  { id: "reveal", icon: Eye, label: () => t("Reveal through the fog"), gm: true },
  { id: "cover", icon: Cloud, label: () => t("Cover with fog"), gm: true },
  { id: "measure", icon: Ruler, label: () => t("Measure"), gm: false },
];

const HINT: Partial<Record<Tool, () => string>> = {
  pin: () => t("Click the map to drop a pin."),
  region: () => t("Click to add corners. Double-click or Enter to finish, Esc to cancel."),
  route: () => t("Click to add points. Double-click or Enter to finish, Esc to cancel."),
  label: () => t("Click where the text goes."),
  reveal: () => t("Paint to reveal what players can see."),
  cover: () => t("Paint to hide it again."),
  measure: () => t("Click two points."),
};

export function MapView(props: MapViewProps) {
  const { entries, party, onChangeEntry, opts, combat, onExitFull, onMoveToken } = props;
  const gm = !!onChangeEntry;
  const maps = useMemo(() => entries.filter((e) => e.image), [entries]);
  const [path, setPath] = useState<string[]>(() => {
    const first = maps.find((m) => m.id === props.startId) ?? maps[0];
    return first ? [first.id] : [];
  });
  const [full, setFull] = useState(!!props.startFull);
  const [tool, setTool] = useState<Tool>("look");
  const [sel, setSel] = useState<Selection | undefined>(() => {
    const pin = props.focusEntry ? maps.find((m) => m.id === props.startId)?.pins.find((p) => p.entryId === props.focusEntry) : undefined;
    return pin ? { kind: "pin", id: pin.id } : undefined;
  });
  const [draft, setDraft] = useState<MapPoint[]>([]);
  const [layers, setLayers] = useState<Layers>(ALL_LAYERS);
  const [brush, setBrush] = useState(4);
  // The panel starts open only when there's room: full screen on a wide window.
  const wideWindow = () => typeof window !== "undefined" && window.innerWidth >= 1024;
  const [panel, setPanel] = useState(() => !!props.startFull && wideWindow());
  const [tab, setTab] = useState<"items" | "layers" | "settings">("items");
  const [aspect, setAspect] = useState(1);
  const [focus, setFocus] = useState<{ x: number; y: number; n: number; zoom?: boolean | number } | undefined>(() => {
    // On a phone, a player's fight opens close to their own token: on the whole map it's too small for a finger.
    const own = props.battle?.self && combat?.mapId === props.startId ? combat?.combatants.find((x) => x.id === props.battle?.self)?.pos : undefined;
    if (own && window.innerWidth < 768) return { ...own, n: 1, zoom: 2.2 };
    const pin = props.focusEntry ? maps.find((m) => m.id === props.startId)?.pins.find((p) => p.entryId === props.focusEntry) : undefined;
    return pin ? { x: pin.x, y: pin.y, n: 1, zoom: true } : undefined;
  });

  const current = maps.find((m) => m.id === path[path.length - 1]) ?? maps[0];
  const map: MapData = current?.map ?? emptyMap();
  // Every map edit goes through here, so each one can be undone (Ctrl+Z) and redone (Ctrl+Shift+Z or Ctrl+Y).
  const [history, setHistory] = useState<MapHistory>(EMPTY_HISTORY);
  const change = useCallback(
    (patch: Partial<Pick<LoreEntry, "pins" | "map">>) => {
      if (!current || !onChangeEntry) return;
      setHistory((h) => record(h, current.id, { pins: current.pins, map: current.map }, Date.now()));
      onChangeEntry(current.id, patch);
    },
    [current, onChangeEntry],
  );
  const travel = useCallback(
    (back: boolean) => {
      if (!onChangeEntry) return;
      const now = (id: string) => {
        const e = entries.find((x) => x.id === id);
        return e && { pins: e.pins, map: e.map };
      };
      const r = (back ? undo : redo)(history, now);
      setHistory(r.history);
      if (!r.apply) return;
      onChangeEntry(r.apply.entryId, r.apply.snapshot);
      // The step was on another map (or level): go there, so the change can be seen.
      if (r.apply.entryId !== current?.id) setPath([r.apply.entryId]);
      setDraft([]);
    },
    [history, entries, onChangeEntry, current?.id],
  );
  const go = (id: string, push = false) => {
    setPath((p) => (push ? [...p, id] : [...p.slice(0, -1), id]));
    setSel(undefined);
    setDraft([]);
  };
  const exitFull = useCallback(() => {
    setFull(false);
    onExitFull?.();
  }, [onExitFull]);

  // While a map fills the window (or is being shown to the table), look for changes every few seconds.
  const live = full || (!!current && props.showingId === current.id);
  useEffect(() => {
    if (!live) return;
    setLiveSync(true);
    return () => setLiveSync(false);
  }, [live]);

  const finishDraft = useCallback(() => {
    if (!current) return;
    // A double-click to finish also clicked twice: drop points that repeat the one before.
    const pts = draft.filter((q, i) => i === 0 || Math.hypot(q[0] - draft[i - 1][0], q[1] - draft[i - 1][1]) > 0.4);
    if (tool === "region" && pts.length >= 3) {
      const id = newId();
      change({ map: { ...map, regions: [...map.regions, { id, points: pts, label: "", tone: "indigo", onPick: true, reveal: { mode: "inherit" } }] } });
      setSel({ kind: "region", id });
    } else if (tool === "route" && pts.length >= 2) {
      const id = newId();
      change({ map: { ...map, routes: [...map.routes, { id, points: pts, label: "", tone: "gold", dashed: false, reveal: { mode: "inherit" } }] } });
      setSel({ kind: "route", id });
    } else return setDraft([]);
    setDraft([]);
    setTool("select");
    setPanel(true);
  }, [current, tool, draft, map, change]);

  /** Is the selected thing locked in place? Then the Delete key leaves it alone too. */
  const selLocked = (() => {
    if (!sel || !current) return false;
    if (sel.kind === "pin") return !!current.pins.find((x) => x.id === sel.id)?.locked;
    if (sel.kind === "region") return !!map.regions.find((x) => x.id === sel.id)?.locked;
    if (sel.kind === "route") return !!map.routes.find((x) => x.id === sel.id)?.locked;
    if (sel.kind === "label") return !!map.labels.find((x) => x.id === sel.id)?.locked;
    return false;
  })();
  const removeSelected = useCallback(() => {
    if (!sel || !gm || !current) return;
    if (sel.kind === "pin") change({ pins: current.pins.filter((x) => x.id !== sel.id) });
    if (sel.kind === "region") change({ map: { ...map, regions: map.regions.filter((x) => x.id !== sel.id) } });
    if (sel.kind === "route") change({ map: { ...map, routes: map.routes.filter((x) => x.id !== sel.id) } });
    if (sel.kind === "label") change({ map: { ...map, labels: map.labels.filter((x) => x.id !== sel.id) } });
    if (sel.kind === "token") onMoveToken?.(sel.id, undefined);
    setSel(undefined);
  }, [sel, gm, change, current, map, onMoveToken]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable);
      if (e.key === "Escape") {
        if (draft.length) setDraft([]);
        else if (sel) setSel(undefined);
        else if (full) exitFull();
        else return;
        e.preventDefault();
      } else if (e.key === "Enter" && draft.length && !typing) finishDraft();
      else if ((e.key === "Delete" || e.key === "Backspace") && sel && gm && !typing && !selLocked) removeSelected();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [draft, sel, full, gm, exitFull, finishDraft, removeSelected, selLocked]);
  // Ctrl+Z / Ctrl+Shift+Z on the map undo and redo the map's own edits (it sits inside the campaign, whose keys wait).
  useUndoKeys(gm ? { undo: () => travel(true), canUndo: history.undo.length > 0, redo: () => travel(false), canRedo: history.redo.length > 0 } : undefined);

  if (!current)
    return (
      <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-line p-5">
        <MapIcon className="size-6 text-ink-soft" />
        <p className="text-ink-soft">{gm ? t("No maps yet. Upload a picture to start one, or give any entry a picture.") : t("No maps have been revealed yet.")}</p>
        {props.newMap}
      </div>
    );

  /** The map this one is a level of (or itself): its levels are the floors to switch between. */
  const root = maps.find((m) => m.map?.levels.includes(current.id)) ?? current;
  const floors = [root, ...(root.map?.levels ?? []).map((id) => maps.find((m) => m.id === id)).filter((m): m is LoreEntry => !!m)];
  const crumbs = path.map((id) => maps.find((m) => m.id === id)).filter((m): m is LoreEntry => !!m);
  const tokens = combat?.mapId === current.id ? combat.combatants : [];
  const battle = tokens.length ? props.battle : undefined;
  const battleBar = battle?.bar?.(map, aspect);
  /** What the search box on the map finds: the places pinned on it, and areas with no pin of their own. */
  const clearOfFog = (x: number, y: number) => gm || !map.fog.on || inFogClear(x, y, map.fog.strokes, aspect);
  const findable = [
    ...current.pins.flatMap((pin) => {
      const e = pin.entryId ? entries.find((x) => x.id === pin.entryId) : undefined;
      const name = pin.label || e?.name || party.find((x) => x.id === pin.characterId)?.name;
      if (!name || !clearOfFog(pin.x, pin.y)) return [];
      const up = e ? ancestors(entries, e.id) : [];
      const Icon = iconOf(props.types?.find((k) => k.id === e?.typeId)?.icon ?? "map-pin");
      return [{ id: `pin:${pin.id}`, name, hint: up.at(-1)?.name, icon: <Icon className="size-4 shrink-0 text-ink-soft" />, sel: { kind: "pin" as const, id: pin.id }, at: { x: pin.x, y: pin.y } }];
    }),
    ...map.regions.flatMap((r) => {
      const e = r.entryId ? entries.find((x) => x.id === r.entryId) : undefined;
      const name = r.label || e?.name;
      const [x, y] = centroid(r.points);
      if (!name || (e && current.pins.some((p) => p.entryId === e.id)) || !clearOfFog(x, y)) return [];
      return [
        {
          id: `region:${r.id}`,
          name,
          hint: e ? ancestors(entries, e.id).at(-1)?.name : undefined,
          icon: <Shapes className="size-4 shrink-0 text-ink-soft" />,
          sel: { kind: "region" as const, id: r.id },
          at: { x, y },
        },
      ];
    }),
  ];
  const zoomInKinds = new Set((props.types ?? []).filter((k) => k.zoomIn).map((k) => k.id));
  const showing = props.showingId === current.id;
  const openEntry = (id: string) => {
    const target = entries.find((e) => e.id === id);
    if (target?.image && target.id !== current.id) return go(target.id, true);
    if (full) exitFull();
    props.onOpenEntry(id);
  };
  const openPin = (pin: Pin) => {
    const target = pin.entryId ? entries.find((e) => e.id === pin.entryId) : undefined;
    if (target?.image) return go(target.id, true);
    setSel({ kind: "pin", id: pin.id });
    setPanel(true);
  };
  const show = async () => {
    if (!props.onShow) return;
    if (showing) return props.onShow(undefined);
    if (current.reveal.mode === "hidden") {
      if (
        !(await ask({
          title: t("Reveal {name} to everyone?", { name: current.name }),
          body: t("Players can't see a hidden map. Showing it reveals it to every player."),
          action: t("Reveal and show"),
        }))
      )
        return;
      return props.onShow(current.id, true);
    }
    props.onShow(current.id);
  };
  const tools = TOOLS.filter((x) => gm || !x.gm);
  const toolBtn = "grid size-9 place-items-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink aria-pressed:bg-indigo aria-pressed:text-on-indigo";
  const floating = "rounded-lg border border-line bg-surface/95 shadow-md backdrop-blur-sm";
  const finishBar = (
    <>
      <Button size="sm" variant="primary" disabled={draft.length < (tool === "region" ? 3 : 2)} onClick={finishDraft}>
        {t("Finish")}
      </Button>
      <Button size="sm" variant="quiet" onClick={() => setDraft([])}>
        {t("Cancel")}
      </Button>
    </>
  );

  const body = (
    <div className={cx("relative overflow-hidden", full ? "size-full" : "h-[var(--world-map-h,max(20rem,calc(100dvh-20rem)))] rounded-lg border border-line")}>
      <MapStage
        key={current.id}
        className="absolute inset-0"
        entry={current}
        map={map}
        entries={entries}
        party={party}
        gm={gm}
        tool={tool}
        brush={brush}
        layers={layers}
        selected={sel}
        onSelect={(s) => {
          setSel(s);
          if (s) setPanel(true);
        }}
        onChange={gm ? change : undefined}
        onAddPin={(x, y) => {
          const pin: Pin = { id: newId(), x, y, label: "", reveal: { mode: "inherit" } };
          change({ pins: [...current.pins, pin] });
          setSel({ kind: "pin", id: pin.id });
          setPanel(true);
        }}
        onAddLabel={(x, y) => {
          const id = newId();
          change({ map: { ...map, labels: [...map.labels, { id, x, y, text: t("Text"), size: 2.5, rotation: 0, tone: "ink", reveal: { mode: "inherit" } }] } });
          setSel({ kind: "label", id });
          setTool("select");
          setPanel(true);
        }}
        draft={draft}
        onDraft={setDraft}
        onFinishDraft={finishDraft}
        tokens={tokens}
        currentToken={currentCombatant(combat)?.id}
        onMoveToken={gm ? onMoveToken : battle?.onMoveOwn}
        movable={battle?.movable}
        reach={battle?.reach}
        onPickToken={battle?.onPickToken}
        targets={battle?.targets}
        areas={battle?.areas ?? (tokens.length ? combat?.areas : undefined)}
        ownArea={battle?.ownArea}
        onMoveArea={battle?.onMoveArea}
        onOpenPin={openPin}
        onOpenEntry={openEntry}
        focus={focus}
        onAspect={setAspect}
        zoomInKinds={zoomInKinds}
      />

      {/* Top left (under the corner's buttons on a phone): which map, where it sits, its levels, and the tools down the side. */}
      <div className="pointer-events-none absolute top-3 left-3 z-10 flex max-w-[calc(100%-1.5rem)] max-md:top-16 md:max-w-[calc(100%-17rem)] flex-col items-start gap-2">
        <div className={cx("pointer-events-auto flex flex-wrap items-center gap-1.5 p-1.5", floating)}>
          {full && (
            <Button size="sm" variant="quiet" className="px-2" onClick={exitFull} aria-label={t("Leave full screen")}>
              <X />
            </Button>
          )}
          {maps.length > 1 || !battle?.self ? (
            <SelectBox
              className="w-auto max-w-[14rem]"
              size="sm"
              aria-label={t("Map")}
              value={crumbs[0]?.id ?? current.id}
              onValueChange={(id) => {
                setPath([id]);
                setSel(undefined);
                setDraft([]);
              }}
              options={maps.map((m) => {
                const up = ancestors(entries, m.id);
                return { value: m.id, label: up.length ? `${m.name}, ${up[up.length - 1].name}` : m.name };
              })}
            />
          ) : (
            <strong className="px-1.5 font-serif">{current.name}</strong>
          )}
          {(findable.length > 0 || !battle?.self) && (
            <FindBox
              className="w-44 sm:w-56"
              items={findable}
              placeholder={t("Find on this map…")}
              onPick={(f) => {
                setSel(f.sel);
                setFocus({ ...f.at, n: Date.now(), zoom: true });
              }}
            />
          )}
          {crumbs.slice(1).map((m, i) => (
            <span key={m.id} className="inline-flex items-center gap-1 text-sm">
              <ChevronRight className="size-3.5 text-ink-soft" />
              <button type="button" className={cx("rounded px-1", i === crumbs.length - 2 ? "font-semibold" : "text-indigo hover:underline")} onClick={() => setPath(path.slice(0, i + 2))}>
                {m.name}
              </button>
            </span>
          ))}
        </div>
        {floors.length > 1 && (
          <div className={cx("pointer-events-auto flex flex-wrap gap-1 p-1", floating)} role="group" aria-label={t("Levels")}>
            {floors.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={f.id === current.id}
                onClick={() => go(f.id)}
                className="rounded-md px-2.5 py-1 text-sm font-medium hover:bg-sunken aria-pressed:bg-indigo aria-pressed:text-on-indigo"
              >
                {f.name}
              </button>
            ))}
          </div>
        )}
        <div className={cx("pointer-events-auto flex flex-col gap-0.5 p-1", floating)} role="toolbar" aria-label={t("Map tools")}>
          {tools.map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              title={label()}
              aria-label={label()}
              aria-pressed={tool === id}
              onClick={() => {
                setTool(id);
                setDraft([]);
                if ((id === "reveal" || id === "cover") && !map.fog.on) change({ map: { ...map, fog: { ...map.fog, on: true } } });
              }}
              className={toolBtn}
            >
              <Icon className="size-4" />
            </button>
          ))}
          {gm && (
            <>
              <span className="mx-1 my-0.5 h-px bg-line" />
              <button type="button" title={t("Undo (Ctrl+Z)")} aria-label={t("Undo")} disabled={!history.undo.length} onClick={() => travel(true)} className={cx(toolBtn, "disabled:opacity-40")}>
                <Undo2 className="size-4" />
              </button>
              <button
                type="button"
                title={t("Redo (Ctrl+Shift+Z)")}
                aria-label={t("Redo")}
                disabled={!history.redo.length}
                onClick={() => travel(false)}
                className={cx(toolBtn, "disabled:opacity-40")}
              >
                <Redo2 className="size-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Top middle: what the tool does, and finishing a drawing. */}
      {(HINT[tool] || draft.length > 0) && (
        <div className={cx("absolute top-3 left-1/2 z-10 hidden -translate-x-1/2 items-center gap-2 px-3 py-1.5 text-sm lg:flex", floating)}>
          <span className="text-ink-soft">{HINT[tool]?.()}</span>
          {draft.length > 0 && finishBar}
        </div>
      )}
      {draft.length > 0 && <div className={cx("absolute bottom-3 left-3 z-10 flex items-center gap-2 p-1.5 lg:hidden", floating)}>{finishBar}</div>}

      {/* Top right: show the players, the panel, full screen. */}
      <div className={cx("absolute top-3 right-3 z-10 flex items-center gap-1 p-1", floating)}>
        {props.onShow && (
          <Button size="sm" variant={showing ? "primary" : "quiet"} onClick={show} title={showing ? t("Stop showing this map") : t("Show this map to the players")}>
            <Presentation /> <span className="hidden sm:inline">{showing ? t("Showing") : t("Show players")}</span>
          </Button>
        )}
        <Button size="sm" variant={panel ? "secondary" : "quiet"} className="px-2" aria-label={t("Side panel")} aria-pressed={panel} onClick={() => setPanel(!panel)}>
          <PanelRight />
        </Button>
        {props.corner ?? (
          <Button
            size="sm"
            variant="quiet"
            className="px-2"
            aria-label={full ? t("Leave full screen") : t("Full screen")}
            title={full ? t("Leave full screen") : t("Full screen")}
            onClick={() => {
              if (full) return exitFull();
              setFull(true);
              if (wideWindow()) setPanel(true);
            }}
          >
            {full ? <Minimize2 /> : <Maximize2 />}
          </Button>
        )}
      </div>

      {/* Bottom left, beside the zoom buttons: what a player does in the fight, or what waits for the GM. */}
      {battleBar && (
        <div role="group" aria-label={t("The fight")} className={cx("absolute bottom-3 left-3 z-10 w-[min(26rem,calc(100%-4.75rem))] p-2.5", floating)}>
          {battleBar}
        </div>
      )}

      {panel && (
        <aside className={cx("absolute top-16 right-3 bottom-16 z-10 flex w-[min(20rem,calc(100%-1.5rem))] flex-col gap-3 overflow-y-auto p-3", floating)}>
          {sel && (
            <div className="rounded-md border border-line bg-surface p-2.5">
              <SelectedEditor
                entry={current}
                map={map}
                entries={entries}
                party={party}
                opts={opts}
                selected={sel}
                aspect={aspect}
                tokens={tokens}
                onChange={gm ? change : undefined}
                onMoveToken={gm ? onMoveToken : undefined}
                onOpenEntry={openEntry}
                onClose={() => setSel(undefined)}
                types={props.types}
                onCreateLinked={
                  props.onCreateLinked && (sel.kind === "pin" || sel.kind === "region")
                    ? (typeId) => props.onCreateLinked?.(current.id, { kind: sel.kind as "pin" | "region", id: sel.id }, typeId)
                    : undefined
                }
              />
            </div>
          )}
          <Tabs
            label={t("Map panel")}
            value={tab}
            onChange={setTab}
            stretch
            options={[["items", t("On the map")], ["layers", t("Layers")], ...(gm ? ([["settings", t("Settings")]] as ["settings", string][]) : [])]}
          />
          {tab === "items" && (
            <ItemsList
              entry={current}
              map={map}
              entries={entries}
              party={party}
              tokens={tokens}
              aspect={aspect}
              layers={layers}
              clear={(x, y) => gm || !map.fog.on || inFogClear(x, y, map.fog.strokes, aspect)}
              onPick={(s, at) => {
                setSel(s);
                setFocus({ x: at.x, y: at.y, n: Date.now() });
              }}
            />
          )}
          {tab === "layers" && <LayersList layers={layers} onChange={setLayers} gm={gm} hasGrid={!!map.grid} hasFog={map.fog.on} hasTokens={tokens.length > 0} />}
          {tab === "settings" && gm && (
            <MapSettings
              entry={current}
              map={map}
              entries={entries}
              brush={brush}
              onBrush={setBrush}
              onChange={(patch) => change({ map: { ...map, ...patch } })}
              battle={combat?.mapId === current.id}
              onBattle={props.onBattle ? (on) => props.onBattle?.(on ? current.id : undefined) : undefined}
              onPlaceTokens={props.onPlaceTokens}
              tokenMoves={props.tokenMoves}
              onTokenMoves={props.onTokenMoves}
              newLevel={props.newLevel?.(current.id)}
              replacePicture={
                <div className="flex flex-wrap gap-1.5">
                  {props.replacePicture?.(current.id)}
                  <Button size="sm" onClick={() => openEntry(current.id)}>
                    {t("Open entry")}
                  </Button>
                  {props.newMap}
                </div>
              }
            />
          )}
        </aside>
      )}
    </div>
  );

  if (full) return createPortal(<div className="fixed inset-0 z-50 bg-ground">{body}</div>, document.body);
  return body;
}
