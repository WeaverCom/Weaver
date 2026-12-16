/**
 * Maps: any entry with a picture. Zoom and move around it; pins point at entries (a pin whose entry has
 * its own map opens that map, so a region leads to its cities), show where party members are, or mark
 * anything else. The GM places, drags and edits pins; players see the ones revealed to them.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ChevronRight, Layers, Map as MapIcon, MapPin, Maximize, Minus, Plus, Trash2, X } from "lucide-react";
import { ancestors, newId, PIN_TONES, type LoreEntry, type Pin, type PinTone } from "../../core/lore";
import { Switch } from "@/components/ui/switch";
import { Button, Chip, cx, inputClass, SelectBox } from "../kit";
import { RevealControl, type RevealOptions } from "./RevealControl";
import { iconOf, TONE_CLASS, TYPE_ICONS } from "./icons";
import { usePanZoom } from "./panZoom";
import { t } from "@/i18n";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

type PinKind = "entry" | "character" | "marker";
const toneName = (): Record<PinTone, string> => ({ indigo: t("Blue"), gold: t("Gold"), madder: t("Red"), moss: t("Green"), ink: t("Black") });
const kindOf = (p: Pin): PinKind => (p.characterId ? "character" : p.icon ? "marker" : "entry");

/** One pin's look: a party token, a coloured marker, or the classic map pin (with a stack when it opens another map). */
function PinMark({ pin, target, partyName, selected }: { pin: Pin; target?: LoreEntry; partyName?: string; selected?: boolean }) {
  const ring = selected ? "ring-3 ring-indigo ring-offset-1 ring-offset-surface" : "ring-2 ring-surface";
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
      <MapPin className={cx("size-8 drop-shadow", selected ? "fill-gold text-ink" : "fill-indigo text-on-indigo")} />
      {target?.image && (
        <span className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-surface text-indigo shadow-xs">
          <Layers className="size-3" />
        </span>
      )}
    </span>
  );
}

export interface MapCanvasProps {
  entry: LoreEntry;
  entries: LoreEntry[];
  party: { id: string; name: string }[];
  editing?: boolean;
  selected?: string;
  onAdd?: (x: number, y: number) => void;
  onMove?: (id: string, x: number, y: number) => void;
  onPick?: (pin: Pin) => void;
  className?: string;
}

/** The picture with its pins, zoomable. Editing: a click drops a pin, pins can be dragged. */
export function MapCanvas({ entry, entries, party, editing, selected, onAdd, onMove, onPick, className }: MapCanvasProps) {
  const pz = usePanZoom();
  const layer = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; moved: boolean } | null>(null);
  const { fit } = pz;
  useEffect(() => {
    if (size.w) fit(size.w, size.h);
  }, [size, fit]);

  const at = (clientX: number, clientY: number) => {
    const r = layer.current!.getBoundingClientRect();
    return { x: Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100)), y: Math.min(100, Math.max(0, ((clientY - r.top) / r.height) * 100)) };
  };
  const pinDown = (e: ReactPointerEvent, p: Pin) => {
    if (!editing) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id: p.id, x: p.x, y: p.y, moved: false });
  };
  const pinMove = (e: ReactPointerEvent) => {
    if (!drag) return;
    const p = at(e.clientX, e.clientY);
    setDrag({ ...drag, ...p, moved: drag.moved || Math.abs(p.x - drag.x) + Math.abs(p.y - drag.y) > 0.3 });
  };
  const pinUp = (p: Pin) => {
    if (!drag) return;
    if (drag.moved) onMove?.(p.id, drag.x, drag.y);
    else onPick?.(p);
    setDrag(null);
  };

  return (
    <div className={cx("relative overflow-hidden rounded-lg border border-line bg-sunken touch-none select-none", className)}>
      <div ref={pz.box} className={cx("absolute inset-0", editing ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing")} {...pz.handlers}>
        {/* biome-ignore lint/a11y: placing a pin where the map is clicked is a pointer gesture by nature; pins themselves are buttons */}
        <div
          ref={layer}
          className="absolute top-0 left-0 origin-top-left"
          style={{ width: size.w || undefined, height: size.h || undefined, transform: `translate(${pz.view.x}px, ${pz.view.y}px) scale(${pz.view.s})` }}
          onClick={(e) => {
            if (!editing || !onAdd || pz.dragged.current) return;
            const p = at(e.clientX, e.clientY);
            onAdd(p.x, p.y);
          }}
        >
          <img
            src={entry.image}
            alt={entry.name}
            draggable={false}
            className="block size-full max-w-none"
            onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          />
          {entry.pins.map((p) => {
            const target = p.entryId ? entries.find((x) => x.id === p.entryId) : undefined;
            const who = p.characterId ? party.find((x) => x.id === p.characterId)?.name : undefined;
            const label = p.label || who || target?.name;
            const pos = drag?.id === p.id ? drag : p;
            const anchor = kindOf(p) === "entry" ? "-translate-y-full" : "-translate-y-1/2";
            return (
              <button
                key={p.id}
                type="button"
                title={label}
                aria-label={label || t("Pin")}
                style={{ left: `${pos.x}%`, top: `${pos.y}%`, transform: `scale(${1 / pz.view.s})` }}
                onPointerDown={(e) => pinDown(e, p)}
                onPointerMove={pinMove}
                onPointerUp={() => pinUp(p)}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!editing && !pz.dragged.current) onPick?.(p);
                }}
                className={cx("absolute origin-top-left", editing && "cursor-move")}
              >
                <span className={cx("absolute -translate-x-1/2", anchor)}>
                  <PinMark pin={p} target={target} partyName={who} selected={p.id === selected} />
                  {label && <span className="absolute top-full left-1/2 mt-0.5 -translate-x-1/2 rounded bg-surface/90 px-1.5 text-xs font-medium whitespace-nowrap text-ink shadow-xs">{label}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="absolute right-2 bottom-2 flex flex-col gap-1">
        <Button size="sm" className="size-8 p-0" aria-label={t("Zoom in")} onClick={() => pz.zoomBy(1.4)}>
          <Plus />
        </Button>
        <Button size="sm" className="size-8 p-0" aria-label={t("Zoom out")} onClick={() => pz.zoomBy(1 / 1.4)}>
          <Minus />
        </Button>
        <Button size="sm" className="size-8 p-0" aria-label={t("Show the whole map")} onClick={() => fit(size.w, size.h)}>
          <Maximize />
        </Button>
      </div>
    </div>
  );
}

/** The GM's editor for one pin: what it is (a place, a party member, a marker), its label and who sees it. */
function PinEditor({
  pin,
  entry,
  entries,
  party,
  opts,
  onChange,
  onRemove,
  onClose,
}: {
  pin: Pin;
  entry: LoreEntry;
  entries: LoreEntry[];
  party: { id: string; name: string }[];
  opts: RevealOptions;
  onChange: (p: Pin) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const kind = kindOf(pin);
  const setKind = (k: PinKind) => {
    const { entryId: _e, characterId: _c, icon: _i, tone: _t, ...base } = pin;
    if (k === "entry") onChange(base);
    if (k === "character") onChange({ ...base, characterId: party[0]?.id ?? "", label: base.label || party[0]?.name || "" });
    if (k === "marker") onChange({ ...base, icon: "skull", tone: "madder" });
  };
  return (
    <div className="flex flex-col gap-2.5 rounded-lg border border-line bg-surface p-3">
      <div className="flex items-center gap-2">
        <span className="flex-1 text-sm font-semibold">{t("Pin")}</span>
        <RevealControl compact inherit value={pin.reveal} onChange={(reveal) => onChange({ ...pin, reveal })} opts={opts} />
        <button type="button" aria-label={t("Remove pin")} onClick={onRemove} className="grid size-7 place-items-center rounded text-ink-soft hover:bg-sunken">
          <Trash2 className="size-4" />
        </button>
        <button type="button" aria-label={t("Close")} onClick={onClose} className="grid size-7 place-items-center rounded text-ink-soft hover:bg-sunken">
          <X className="size-4" />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Kind of pin")}>
        <Chip on={kind === "entry"} onClick={() => setKind("entry")}>
          {t("Place")}
        </Chip>
        <Chip on={kind === "character"} disabled={!party.length} onClick={() => setKind("character")}>
          {t("Party member")}
        </Chip>
        <Chip on={kind === "marker"} onClick={() => setKind("marker")}>
          {t("Marker")}
        </Chip>
      </div>
      {kind === "entry" && (
        <SelectBox
          aria-label={t("Opens entry")}
          placeholder={t("Opens entry…")}
          value={pin.entryId ?? ""}
          onValueChange={(v) => onChange({ ...pin, entryId: v || undefined })}
          options={[{ value: "", label: t("Nothing") }, ...entries.filter((e) => e.id !== entry.id).map((e) => ({ value: e.id, label: e.name || t("Untitled") }))]}
        />
      )}
      {kind === "character" && (
        <SelectBox
          aria-label={t("Party member")}
          value={pin.characterId ?? ""}
          onValueChange={(characterId) => {
            // The label travels with the pin, so players (who don't have the party list) see the name too.
            const was = party.find((p) => p.id === pin.characterId)?.name;
            const now = party.find((p) => p.id === characterId)?.name ?? "";
            onChange({ ...pin, characterId, label: !pin.label || pin.label === was ? now : pin.label });
          }}
          options={party.map((p) => ({ value: p.id, label: p.name }))}
        />
      )}
      {kind === "marker" && (
        <div className="flex flex-wrap items-center gap-1.5">
          <SelectBox
            className="w-auto"
            aria-label={t("Icon")}
            value={pin.icon ?? "skull"}
            onValueChange={(icon) => onChange({ ...pin, icon })}
            options={Object.entries(TYPE_ICONS).map(([k, Icon]) => ({ value: k, label: <Icon className="size-4" /> }))}
          />
          {PIN_TONES.map((tone: PinTone) => (
            <button
              key={tone}
              type="button"
              aria-label={toneName()[tone]}
              aria-pressed={(pin.tone ?? "indigo") === tone}
              onClick={() => onChange({ ...pin, tone })}
              className={cx("size-6 rounded-full border-2", TONE_CLASS[tone], (pin.tone ?? "indigo") === tone ? "border-ink" : "border-transparent")}
            />
          ))}
        </div>
      )}
      <input className={inputClass} aria-label={t("Pin label")} placeholder={t("Label")} value={pin.label} onChange={(e) => onChange({ ...pin, label: e.target.value })} />
    </div>
  );
}

export interface MapViewProps {
  entries: LoreEntry[];
  party: { id: string; name: string }[];
  /** The map to show first (give the view a `key` with it to switch maps from outside). */
  startId?: string;
  /** GM: edits pins of a map entry. Absent for players. */
  onChange?: (entryId: string, pins: Pin[]) => void;
  opts?: RevealOptions;
  /** Opens an entry in the Entries view. */
  onOpenEntry: (id: string) => void;
  /** GM: makes a new map entry from a picture. */
  newMap?: ReactNode;
}

export function MapView({ entries, party, startId, onChange, opts, onOpenEntry, newMap }: MapViewProps) {
  const maps = useMemo(() => entries.filter((e) => e.image), [entries]);
  const [path, setPath] = useState<string[]>(() => {
    const first = maps.find((m) => m.id === startId) ?? maps[0];
    return first ? [first.id] : [];
  });
  const [editing, setEditing] = useState(false);
  const [sel, setSel] = useState<string | undefined>();
  const [peek, setPeek] = useState<Pin | null>(null);
  const current = maps.find((m) => m.id === path[path.length - 1]) ?? maps[0];
  const go = (id: string, push = false) => {
    setPath((p) => (push ? [...p, id] : [id]));
    setSel(undefined);
    setPeek(null);
  };
  if (!current)
    return (
      <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-line p-5">
        <MapIcon className="size-6 text-ink-soft" />
        <p className="text-ink-soft">{onChange ? t("No maps yet. Upload a picture to start one, or give any entry a picture.") : t("No maps have been revealed yet.")}</p>
        {newMap}
      </div>
    );

  const pin = current.pins.find((p) => p.id === sel);
  const setPins = (pins: Pin[]) => onChange?.(current.id, pins);
  const pick = (p: Pin) => {
    if (editing) return setSel(p.id);
    const target = p.entryId ? entries.find((e) => e.id === p.entryId) : undefined;
    if (target?.image) go(target.id, true);
    else setPeek(p);
  };
  const crumbs = path.map((id) => maps.find((m) => m.id === id)).filter((m): m is LoreEntry => !!m);
  const peekTarget = peek?.entryId ? entries.find((e) => e.id === peek.entryId) : undefined;
  const peekWho = peek?.characterId ? party.find((x) => x.id === peek.characterId)?.name : undefined;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <SelectBox
          className="w-auto min-w-[12rem]"
          aria-label={t("Map")}
          value={crumbs[0]?.id ?? current.id}
          onValueChange={(id) => go(id)}
          options={maps.map((m) => {
            const up = ancestors(entries, m.id);
            return { value: m.id, label: up.length ? `${m.name} · ${up[up.length - 1].name}` : m.name };
          })}
        />
        {crumbs.length > 1 && (
          <nav aria-label={t("Maps opened")} className="flex flex-wrap items-center gap-1 text-sm">
            {crumbs.map((m, i) => (
              <span key={m.id} className="inline-flex items-center gap-1">
                {i > 0 && <ChevronRight className="size-3.5 text-ink-soft" />}
                <button type="button" className={cx("rounded px-1", i === crumbs.length - 1 ? "font-semibold" : "text-indigo hover:underline")} onClick={() => setPath(path.slice(0, i + 1))}>
                  {m.name}
                </button>
              </span>
            ))}
          </nav>
        )}
        <span className="flex-1" />
        {onChange && (
          <label className="flex items-center gap-2 text-sm" title={t("Click the map to drop a pin, drag pins to move them, click one to change it.")}>
            <Switch
              checked={editing}
              onCheckedChange={(v) => {
                setEditing(v);
                setSel(undefined);
                setPeek(null);
              }}
            />
            {t("Edit pins")}
          </label>
        )}
        <Button size="sm" onClick={() => onOpenEntry(current.id)}>
          {t("Open entry")}
        </Button>
        {newMap}
      </div>
      <div className="relative flex flex-col gap-2">
        <MapCanvas
          key={current.id}
          entry={current}
          entries={entries}
          party={party}
          editing={editing}
          selected={sel}
          className="h-[max(18rem,calc(100dvh-23rem))]"
          onPick={pick}
          onAdd={(x, y) => {
            const p: Pin = { id: newId(), x, y, label: "", reveal: { mode: "inherit" } };
            setPins([...current.pins, p]);
            setSel(p.id);
          }}
          onMove={(id, x, y) => setPins(current.pins.map((p) => (p.id === id ? { ...p, x, y } : p)))}
        />
        {editing && pin && opts && (
          <div className="shadow-md lg:absolute lg:top-2 lg:right-2 lg:w-72">
            <PinEditor
              pin={pin}
              entry={current}
              entries={entries}
              party={party}
              opts={opts}
              onChange={(p) => setPins(current.pins.map((x) => (x.id === p.id ? p : x)))}
              onRemove={() => {
                setPins(current.pins.filter((x) => x.id !== pin.id));
                setSel(undefined);
              }}
              onClose={() => setSel(undefined)}
            />
          </div>
        )}
        {!editing && peek && (
          <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3 shadow-md lg:absolute lg:top-2 lg:right-2 lg:w-64">
            <div className="flex items-start gap-2">
              <p className="flex-1 font-serif text-lg font-bold">{peek.label || peekWho || peekTarget?.name || t("Pin")}</p>
              <button type="button" aria-label={t("Close")} onClick={() => setPeek(null)} className="grid size-7 place-items-center rounded text-ink-soft hover:bg-sunken">
                <X className="size-4" />
              </button>
            </div>
            {peekWho && <p className="text-sm text-ink-soft">{t("{name} is here.", { name: peekWho })}</p>}
            {peekTarget && (
              <>
                {peekTarget.fields.find((f) => f.value.trim()) && <p className="line-clamp-4 font-serif text-sm whitespace-pre-line">{peekTarget.fields.find((f) => f.value.trim())?.value}</p>}
                <Button size="sm" className="w-fit" onClick={() => onOpenEntry(peekTarget.id)}>
                  {t("Open {name}", { name: peekTarget.name })}
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
