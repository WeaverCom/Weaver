/**
 * The panel beside a map: what's on it (searchable, click to find), which layers show, the GM's editor
 * for the chosen pin, region, route, label or token, and the map's own settings (scale, grid, fog,
 * levels, the fight).
 */
import { useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronDown, ChevronRight, Eye, EyeOff, Lock, LockOpen, MapPin, PenLine, Plus, Route as RouteIcon, Search, Shapes, Swords, Trash2, Type, X } from "lucide-react";
import type { CampaignRules, Combatant } from "../../core/campaign";
import { PIN_TONES, type EntryType, type FieldReveal, type LoreEntry, type Pin, type PinTone } from "../../core/lore";
import { KindMenu } from "./KindMenu";
import { centroid, describeLength, pathLength, pinTree, type MapData, type PinNode, type MapLabel, type Region, type Route } from "../../core/mapData";
import { Switch } from "@/components/ui/switch";
import { Button, Chip, Field, cx, inputClass, SelectBox, usePaged } from "../kit";
import type { PartyFace } from "../Portrait";
import { RevealControl, type RevealOptions } from "./RevealControl";
import { colorValue, TONE_CLASS, TYPE_ICONS } from "./icons";
import type { Layers, Selection } from "./MapStage";
import { t } from "@/i18n";

const toneName = (): Record<PinTone, string> => ({ indigo: t("Blue"), gold: t("Gold"), madder: t("Red"), moss: t("Green"), ink: t("Black") });

function Tones({ value, onChange }: { value: PinTone; onChange: (t: PinTone) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Colour")}>
      {PIN_TONES.map((tone) => (
        <button
          key={tone}
          type="button"
          aria-label={toneName()[tone]}
          aria-pressed={value === tone}
          onClick={() => onChange(tone)}
          className={cx("size-6 rounded-full border-2", TONE_CLASS[tone], value === tone ? "border-ink" : "border-transparent")}
        />
      ))}
    </div>
  );
}

function Head({
  title,
  reveal,
  onReveal,
  opts,
  onRemove,
  onClose,
  locked,
  onLock,
}: {
  title: string;
  reveal?: FieldReveal;
  onReveal?: (r: FieldReveal) => void;
  opts?: RevealOptions;
  onRemove?: () => void;
  onClose: () => void;
  /** Locked in place, and (GM) a way to lock or unlock it. */
  locked?: boolean;
  onLock?: (locked: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="flex-1 text-sm font-semibold">{title}</span>
      {reveal && onReveal && opts && <RevealControl compact inherit value={reveal} onChange={onReveal} opts={opts} />}
      {onLock && (
        <button
          type="button"
          aria-label={locked ? t("Unlock: let it be moved") : t("Lock in place")}
          title={locked ? t("Unlock: let it be moved") : t("Lock in place")}
          aria-pressed={!!locked}
          onClick={() => onLock(!locked)}
          className="grid size-7 place-items-center rounded text-ink-soft hover:bg-sunken aria-pressed:text-indigo"
        >
          {locked ? <Lock className="size-4" /> : <LockOpen className="size-4" />}
        </button>
      )}
      {onRemove && (
        <button type="button" aria-label={t("Remove")} onClick={onRemove} className="grid size-7 place-items-center rounded text-ink-soft hover:bg-sunken">
          <Trash2 className="size-4" />
        </button>
      )}
      <button type="button" aria-label={t("Close")} onClick={onClose} className="grid size-7 place-items-center rounded text-ink-soft hover:bg-sunken">
        <X className="size-4" />
      </button>
    </div>
  );
}

const Slider = ({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (n: number) => void }) => (
  <label className="flex items-center gap-2 text-sm">
    <span className="w-20 shrink-0 text-ink-soft">{label}</span>
    <input type="range" className="min-w-0 flex-1 accent-[var(--indigo)]" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
  </label>
);

type PinKind = "entry" | "character" | "marker";
const kindOf = (p: Pin): PinKind => (p.characterId ? "character" : p.icon ? "marker" : "entry");

/** "New entry here": makes an entry of the kind picked, inside this map's entry, for a pin or region. */
function NewHere({ types, onPick }: { types?: EntryType[]; onPick?: (typeId: string) => void }) {
  if (!types?.length || !onPick) return null;
  return (
    <KindMenu types={types} align="start" title={t("New entry here")} onPick={onPick}>
      <Button size="sm" className="w-fit">
        <Plus /> {t("New entry here")}
      </Button>
    </KindMenu>
  );
}

// ---------- editors for the chosen thing ----------

export interface EditorProps {
  entry: LoreEntry;
  map: MapData;
  entries: LoreEntry[];
  party: PartyFace[];
  opts?: RevealOptions;
  selected: Selection;
  aspect: number;
  tokens: Combatant[];
  onChange?: (patch: Partial<Pick<LoreEntry, "pins" | "map">>) => void;
  onMoveToken?: (id: string, pos: { x: number; y: number } | undefined) => void;
  onOpenEntry: (id: string) => void;
  onClose: () => void;
  types?: EntryType[];
  /** Makes a new entry (of the kind picked) for the chosen pin or region. */
  onCreateLinked?: (typeId: string) => void;
}

export function SelectedEditor(p: EditorProps) {
  const { entry, map, selected: sel, opts, onChange } = p;
  const gm = !!onChange;
  const setMap = (patch: Partial<MapData>) => onChange?.({ map: { ...map, ...patch } });
  const others = p.entries.filter((e) => e.id !== entry.id);

  if (sel.kind === "pin") {
    const pin = entry.pins.find((x) => x.id === sel.id);
    if (!pin) return null;
    const set = (next: Pin) => onChange?.({ pins: entry.pins.map((x) => (x.id === pin.id ? next : x)) });
    const kind = kindOf(pin);
    const setKind = (k: PinKind) => {
      const { entryId: _e, characterId: _c, icon: _i, tone: _t, ...base } = pin;
      if (k === "entry") set(base);
      if (k === "character") set({ ...base, characterId: p.party[0]?.id ?? "", label: base.label || p.party[0]?.name || "" });
      if (k === "marker") set({ ...base, icon: "skull", tone: "madder" });
    };
    const target = pin.entryId ? p.entries.find((e) => e.id === pin.entryId) : undefined;
    return (
      <div className="flex flex-col gap-2.5">
        <Head
          title={t("Pin")}
          reveal={gm ? pin.reveal : undefined}
          onReveal={(reveal) => set({ ...pin, reveal })}
          opts={opts}
          onRemove={gm ? () => (onChange?.({ pins: entry.pins.filter((x) => x.id !== pin.id) }), p.onClose()) : undefined}
          onClose={p.onClose}
          locked={pin.locked}
          onLock={gm ? (locked) => set({ ...pin, locked: locked || undefined }) : undefined}
        />
        {gm && (
          <>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Kind of pin")}>
              <Chip on={kind === "entry"} onClick={() => setKind("entry")}>
                {t("Place")}
              </Chip>
              <Chip on={kind === "character"} disabled={!p.party.length} onClick={() => setKind("character")}>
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
                onValueChange={(v) => set({ ...pin, entryId: v || undefined })}
                options={[{ value: "", label: t("Nothing") }, ...others.map((e) => ({ value: e.id, label: e.name || t("Untitled") }))]}
              />
            )}
            {kind === "entry" && !pin.entryId && <NewHere types={p.types} onPick={p.onCreateLinked} />}
            {kind === "character" && (
              <SelectBox
                aria-label={t("Party member")}
                value={pin.characterId ?? ""}
                onValueChange={(characterId) => {
                  // The label travels with the pin, so players (who don't have the party list) see the name too.
                  const was = p.party.find((x) => x.id === pin.characterId)?.name;
                  const now = p.party.find((x) => x.id === characterId)?.name ?? "";
                  set({ ...pin, characterId, label: !pin.label || pin.label === was ? now : pin.label });
                }}
                options={p.party.map((x) => ({ value: x.id, label: x.name }))}
              />
            )}
            {kind === "marker" && (
              <div className="flex flex-wrap items-center gap-2">
                <SelectBox
                  className="w-auto"
                  aria-label={t("Icon")}
                  value={pin.icon ?? "skull"}
                  onValueChange={(icon) => set({ ...pin, icon })}
                  options={Object.entries(TYPE_ICONS).map(([k, Icon]) => ({ value: k, label: <Icon className="size-4" /> }))}
                />
                <Tones value={pin.tone ?? "indigo"} onChange={(tone) => set({ ...pin, tone })} />
              </div>
            )}
            <input className={inputClass} aria-label={t("Pin label")} placeholder={t("Label")} value={pin.label} onChange={(e) => set({ ...pin, label: e.target.value })} />
          </>
        )}
        {!gm && pin.label && <p className="font-serif text-lg font-bold">{pin.label}</p>}
        {target && (
          <Button size="sm" className="w-fit" onClick={() => p.onOpenEntry(target.id)}>
            <ArrowUpRight /> {t("Open {name}", { name: target.name })}
          </Button>
        )}
      </div>
    );
  }

  if (sel.kind === "region") {
    const r = map.regions.find((x) => x.id === sel.id);
    if (!r) return null;
    const set = (next: Region) => setMap({ regions: map.regions.map((x) => (x.id === r.id ? next : x)) });
    const target = r.entryId ? p.entries.find((e) => e.id === r.entryId) : undefined;
    return (
      <div className="flex flex-col gap-2.5">
        <Head
          title={t("Region")}
          reveal={gm ? r.reveal : undefined}
          onReveal={(reveal) => set({ ...r, reveal })}
          opts={opts}
          onRemove={gm ? () => (setMap({ regions: map.regions.filter((x) => x.id !== r.id) }), p.onClose()) : undefined}
          onClose={p.onClose}
          locked={r.locked}
          onLock={gm ? (locked) => set({ ...r, locked: locked || undefined }) : undefined}
        />
        {gm ? (
          <>
            <input className={inputClass} aria-label={t("Name")} placeholder={t("Name")} value={r.label} onChange={(e) => set({ ...r, label: e.target.value })} />
            <SelectBox
              aria-label={t("Stands for")}
              placeholder={t("Stands for an entry…")}
              value={r.entryId ?? ""}
              onValueChange={(v) => set({ ...r, entryId: v || undefined })}
              options={[{ value: "", label: t("Nothing") }, ...others.map((e) => ({ value: e.id, label: e.name || t("Untitled") }))]}
            />
            {!r.entryId && <NewHere types={p.types} onPick={p.onCreateLinked} />}
            <Tones value={r.tone} onChange={(tone) => set({ ...r, tone })} />
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4" checked={r.onPick} onChange={(e) => set({ ...r, onPick: e.target.checked })} />
              <span>
                {t("Show only when picked")}
                <span className="block text-xs text-ink-soft">{t("Hidden until its pin, or this region in the list, is clicked.")}</span>
              </span>
            </label>
            <p className="text-xs text-ink-soft">{t("Drag its corners to change its shape.")}</p>
          </>
        ) : (
          <p className="font-serif text-lg font-bold">{r.label || target?.name}</p>
        )}
        {target && (
          <Button size="sm" className="w-fit" onClick={() => p.onOpenEntry(target.id)}>
            <ArrowUpRight /> {t("Open {name}", { name: target.name })}
          </Button>
        )}
      </div>
    );
  }

  if (sel.kind === "route") {
    const r = map.routes.find((x) => x.id === sel.id);
    if (!r) return null;
    const set = (next: Route) => setMap({ routes: map.routes.map((x) => (x.id === r.id ? next : x)) });
    const len = map.width ? describeLength(pathLength(r.points, p.aspect, map.width), map) : undefined;
    return (
      <div className="flex flex-col gap-2.5">
        <Head
          title={t("Route")}
          reveal={gm ? r.reveal : undefined}
          onReveal={(reveal) => set({ ...r, reveal })}
          opts={opts}
          onRemove={gm ? () => (setMap({ routes: map.routes.filter((x) => x.id !== r.id) }), p.onClose()) : undefined}
          onClose={p.onClose}
          locked={r.locked}
          onLock={gm ? (locked) => set({ ...r, locked: locked || undefined }) : undefined}
        />
        {gm ? (
          <>
            <input className={inputClass} aria-label={t("Name")} placeholder={t("Name")} value={r.label} onChange={(e) => set({ ...r, label: e.target.value })} />
            <Tones value={r.tone} onChange={(tone) => set({ ...r, tone })} />
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={r.dashed} onCheckedChange={(dashed) => set({ ...r, dashed })} /> {t("Dashed")}
            </label>
          </>
        ) : (
          r.label && <p className="font-serif text-lg font-bold">{r.label}</p>
        )}
        {len && (
          <p className="text-sm">
            <strong>{len.length}</strong>
            {len.days !== undefined && <span className="text-ink-soft">, {t("{days} days of travel", { days: len.days })}</span>}
          </p>
        )}
      </div>
    );
  }

  if (sel.kind === "label") {
    const l = map.labels.find((x) => x.id === sel.id);
    if (!l) return null;
    const set = (next: MapLabel) => setMap({ labels: map.labels.map((x) => (x.id === l.id ? next : x)) });
    if (!gm) return null;
    return (
      <div className="flex flex-col gap-2.5">
        <Head
          title={t("Text")}
          reveal={l.reveal}
          onReveal={(reveal) => set({ ...l, reveal })}
          opts={opts}
          onRemove={() => (setMap({ labels: map.labels.filter((x) => x.id !== l.id) }), p.onClose())}
          onClose={p.onClose}
          locked={l.locked}
          onLock={gm ? (locked) => set({ ...l, locked: locked || undefined }) : undefined}
        />
        <input className={inputClass} aria-label={t("Text")} value={l.text} onChange={(e) => set({ ...l, text: e.target.value || l.text })} />
        <Slider label={t("Size")} value={l.size} min={0.5} max={20} step={0.1} onChange={(size) => set({ ...l, size })} />
        <Slider label={t("Turn")} value={l.rotation} min={-180} max={180} step={1} onChange={(rotation) => set({ ...l, rotation })} />
        <Tones value={l.tone} onChange={(tone) => set({ ...l, tone })} />
      </div>
    );
  }

  const tok = p.tokens.find((x) => x.id === sel.id);
  if (!tok) return null;
  return (
    <div className="flex flex-col gap-2.5">
      <Head title={tok.name} onClose={p.onClose} />
      {tok.hp !== undefined && gm && <p className="text-sm text-ink-soft">{t("{hp} of {max} hit points", { hp: tok.hp, max: tok.hpMax ?? tok.hp })}</p>}
      {p.onMoveToken && (
        <Button
          size="sm"
          className="w-fit"
          onClick={() => {
            p.onMoveToken?.(tok.id, undefined);
            p.onClose();
          }}
        >
          {t("Take off the map")}
        </Button>
      )}
    </div>
  );
}

// ---------- what's on the map ----------

/** Rows of each group shown at once in the map's list (a shut zone is one row, however much is inside). */
const PINS_PER_PAGE = 15;

export function ItemsList({
  entry,
  map,
  entries,
  party,
  tokens,
  aspect,
  layers,
  onPick,
  clear = () => true,
}: {
  /** Is this point out of the fog for whoever looks (players don't get a list of what the fog hides)? */
  clear?: (x: number, y: number) => boolean;
  entry: LoreEntry;
  map: MapData;
  entries: LoreEntry[];
  party: PartyFace[];
  tokens: Combatant[];
  aspect: number;
  layers: Layers;
  onPick: (s: Selection, at: { x: number; y: number }) => void;
}) {
  const [q, setQ] = useState("");
  /** Zones opened in the list (they start shut). */
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const match = (s: string) => !q.trim() || s.toLowerCase().includes(q.trim().toLowerCase());
  const eye = (r: FieldReveal) => (r.mode === "hidden" ? <EyeOff className="size-3.5 shrink-0 text-ink-soft" aria-label={t("Hidden")} /> : null);
  const row = (key: string, icon: ReactNode, name: string, extra: ReactNode, onClick: () => void) => (
    <li key={key}>
      <button type="button" onClick={onClick} className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-sunken">
        {icon}
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {extra}
      </button>
    </li>
  );
  const pinName = (pin: Pin) => pin.label || party.find((x) => x.id === pin.characterId)?.name || entries.find((e) => e.id === pin.entryId)?.name || t("Pin");
  /** A pin takes its entry's colour, like the entry's button elsewhere. */
  const pinColor = (pin: Pin) => colorValue(entries.find((e) => e.id === pin.entryId)?.color);
  const pins = entry.pins.filter((pin) => clear(pin.x, pin.y) && match(pinName(pin)));
  const regions = map.regions.filter((r) => clear(...centroid(r.points)) && match(r.label || entries.find((e) => e.id === r.entryId)?.name || ""));
  const routes = map.routes.filter((r) => r.points.some(([x, y]) => clear(x, y)) && match(r.label));
  const labels = map.labels.filter((l) => clear(l.x, l.y) && match(l.text));
  const placed = tokens.filter((x) => x.pos && (x.characterId || clear(x.pos.x, x.pos.y)) && match(x.name));
  // Pins inside a zone sit under the zone's pin (zones start shut). The rows as shown come in pages.
  const tree = pinTree(pins, map.regions);
  const flat: { n: PinNode<Pin>; depth: number }[] = [];
  const walk = (list: PinNode<Pin>[], depth: number) => {
    for (const n of list) {
      flat.push({ n, depth });
      if (open.has(n.pin.id)) walk(n.children, depth + 1);
    }
  };
  walk(tree, 0);
  const pinRows = usePaged(flat, PINS_PER_PAGE);
  const pinRow = (n: PinNode<Pin>, depth: number) => {
    const name = pinName(n.pin);
    const isOpen = open.has(n.pin.id);
    const toggle = () => setOpen((s) => (s.has(n.pin.id) ? new Set([...s].filter((x) => x !== n.pin.id)) : new Set([...s, n.pin.id])));
    return (
      <li key={n.pin.id}>
        <div className="flex items-center" style={{ paddingLeft: `${depth * 0.9}rem` }}>
          {n.children.length ? (
            <button
              type="button"
              onClick={toggle}
              aria-expanded={isOpen}
              aria-label={isOpen ? t("Fold {name}", { name }) : t("Unfold {name}", { name })}
              className="grid size-6 shrink-0 place-items-center rounded text-ink-soft hover:bg-sunken"
            >
              {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
            </button>
          ) : (
            <span className="size-6 shrink-0" />
          )}
          <button
            type="button"
            onClick={() => onPick({ kind: "pin", id: n.pin.id }, n.pin)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm hover:bg-sunken"
          >
            <MapPin className="size-4 shrink-0 text-indigo" style={{ color: pinColor(n.pin) }} />
            <span className="min-w-0 flex-1 truncate">{name}</span>
            {n.count > 0 && <span className="text-xs text-ink-soft tabular-nums">{n.count}</span>}
            {eye(n.pin.reveal)}
          </button>
        </div>
      </li>
    );
  };
  // Long groups come in pages; a new search starts each on its first page.
  const regionPage = usePaged(regions, PINS_PER_PAGE, { key: q });
  const routePage = usePaged(routes, PINS_PER_PAGE, { key: q });
  const labelPage = usePaged(labels, PINS_PER_PAGE, { key: q });
  const placedPage = usePaged(placed, PINS_PER_PAGE, { key: q });
  const group = (title: string, items: ReactNode[], pager?: ReactNode) =>
    items.length > 0 && (
      <section className="flex flex-col gap-0.5">
        <h5 className="px-2 text-xs font-semibold text-ink-soft">{title}</h5>
        <ul>{items}</ul>
        {pager}
      </section>
    );
  const none = !pins.length && !regions.length && !routes.length && !labels.length && !placed.length;
  return (
    <div className="flex flex-col gap-2">
      <label className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-soft" />
        <input className={cx(inputClass, "pl-8")} aria-label={t("Find on the map")} placeholder={t("Find on the map…")} value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {none && <p className="px-2 text-sm text-ink-soft">{q ? t("Nothing matches.") : t("Nothing on this map yet.")}</p>}
      {q.trim()
        ? // A search lists every match, wherever it sits.
          group(
            t("Pins"),
            pins.map((pin) =>
              row(pin.id, <MapPin className="size-4 shrink-0 text-indigo" style={{ color: pinColor(pin) }} />, pinName(pin), eye(pin.reveal), () => onPick({ kind: "pin", id: pin.id }, pin)),
            ),
          )
        : flat.length > 0 && (
            <section className="flex flex-col gap-0.5">
              <h5 className="px-2 text-xs font-semibold text-ink-soft">{t("Pins")}</h5>
              <ul>{pinRows.shown.map(({ n, depth }) => pinRow(n, depth))}</ul>
              {pinRows.pager}
            </section>
          )}
      {layers.tokens &&
        group(
          t("Fighters"),
          placedPage.shown.map((x) => row(x.id, <Swords className="size-4 shrink-0 text-madder" />, x.name, null, () => onPick({ kind: "token", id: x.id }, x.pos!))),
          placedPage.pager,
        )}
      {group(
        t("Regions"),
        regionPage.shown.map((r) => {
          const [x, y] = centroid(r.points);
          return row(
            r.id,
            <Shapes className="size-4 shrink-0" style={{ color: `var(--${r.tone === "gold" ? "gold-fill" : r.tone})` }} />,
            r.label || entries.find((e) => e.id === r.entryId)?.name || t("Region"),
            eye(r.reveal),
            () => onPick({ kind: "region", id: r.id }, { x, y }),
          );
        }),
        regionPage.pager,
      )}
      {group(
        t("Routes"),
        routePage.shown.map((r) => {
          const mid = r.points[Math.floor(r.points.length / 2)];
          const len = map.width ? describeLength(pathLength(r.points, aspect, map.width), map).length : "";
          return row(r.id, <RouteIcon className="size-4 shrink-0" />, r.label || t("Route"), <span className="text-xs text-ink-soft">{len}</span>, () =>
            onPick({ kind: "route", id: r.id }, { x: mid[0], y: mid[1] }),
          );
        }),
        routePage.pager,
      )}
      {group(
        t("Text"),
        labelPage.shown.map((l) => row(l.id, <Type className="size-4 shrink-0" />, l.text, eye(l.reveal), () => onPick({ kind: "label", id: l.id }, l))),
        labelPage.pager,
      )}
    </div>
  );
}

// ---------- layers ----------

export function LayersList({
  layers,
  onChange,
  gm,
  hasGrid,
  hasFog,
  hasTokens,
}: {
  layers: Layers;
  onChange: (l: Layers) => void;
  gm: boolean;
  hasGrid: boolean;
  hasFog: boolean;
  hasTokens: boolean;
}) {
  const rows: [keyof Layers, string, boolean][] = [
    ["places", t("Places"), true],
    ["party", t("Party"), true],
    ["markers", t("Markers"), true],
    ["regions", t("Regions"), true],
    ["routes", t("Routes"), true],
    ["labels", t("Text"), true],
    ["grid", t("Grid"), hasGrid],
    ["tokens", t("Fighters"), hasTokens],
    ["fog", t("Fog of war"), gm && hasFog],
  ];
  return (
    <ul className="flex flex-col gap-1.5">
      {rows
        .filter(([, , show]) => show)
        .map(([k, label]) => (
          <li key={k}>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={layers[k]} onCheckedChange={(v) => onChange({ ...layers, [k]: v })} /> {label}
            </label>
          </li>
        ))}
    </ul>
  );
}

// ---------- the map's own settings (GM) ----------

export function MapSettings({
  entry,
  map,
  entries,
  brush,
  onBrush,
  onChange,
  battle,
  onBattle,
  onPlaceTokens,
  tokenMoves,
  onTokenMoves,
  newLevel,
  replacePicture,
}: {
  entry: LoreEntry;
  map: MapData;
  entries: LoreEntry[];
  brush: number;
  onBrush: (n: number) => void;
  onChange: (patch: Partial<MapData>) => void;
  /** Is the fight on this map? */
  battle: boolean;
  onBattle?: (on: boolean) => void;
  onPlaceTokens?: () => void;
  tokenMoves?: CampaignRules["tokenMoves"];
  onTokenMoves?: (v: CampaignRules["tokenMoves"]) => void;
  newLevel: ReactNode;
  replacePicture: ReactNode;
}) {
  const grid = map.grid;
  const setGrid = (patch: Partial<NonNullable<MapData["grid"]>>) => onChange({ grid: { kind: "square", cells: 20, offsetX: 0, offsetY: 0, show: true, ...grid, ...patch } });
  const otherMaps = entries.filter((e) => e.image && e.id !== entry.id && !map.levels.includes(e.id));
  const section = (title: string, icon: ReactNode, body: ReactNode) => (
    <section className="flex flex-col gap-2 border-t border-line pt-3 first:border-t-0 first:pt-0">
      <h5 className="inline-flex items-center gap-1.5 text-sm font-semibold">
        {icon} {title}
      </h5>
      {body}
    </section>
  );
  const num = (v: string) => (v.trim() === "" ? undefined : Math.max(0, Number(v)) || undefined);
  return (
    <div className="flex flex-col gap-3">
      {section(
        t("Scale"),
        <PenLine className="size-4" />,
        <>
          <div className="flex items-center gap-1.5 text-sm">
            <span className="text-ink-soft">{t("Across")}</span>
            <input
              type="number"
              min={0}
              className={cx(inputClass, "h-8 w-24")}
              aria-label={t("Distance across the map")}
              value={map.width ?? ""}
              onChange={(e) => onChange({ width: num(e.target.value) })}
            />
            <input list="weaver-map-units" className={cx(inputClass, "h-8 w-20")} aria-label={t("Unit")} value={map.unit} onChange={(e) => onChange({ unit: e.target.value.slice(0, 20) })} />
            <datalist id="weaver-map-units">
              {["ft", "m", "miles", "km", "leagues"].map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>
          <div className="flex items-center gap-1.5 text-sm">
            <span className="text-ink-soft">{t("A day's travel")}</span>
            <input type="number" min={0} className={cx(inputClass, "h-8 w-24")} aria-label={t("A day's travel")} value={map.perDay ?? ""} onChange={(e) => onChange({ perDay: num(e.target.value) })} />
            <span className="text-ink-soft">{map.unit}</span>
          </div>
        </>,
      )}
      {section(
        t("Grid"),
        <Shapes className="size-4" />,
        <>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={!!grid?.show} onCheckedChange={(show) => setGrid({ show })} /> {t("Show a grid")}
          </label>
          {grid && (
            <>
              <div className="flex gap-1.5">
                <Chip on={grid.kind === "square"} onClick={() => setGrid({ kind: "square" })}>
                  {t("Squares")}
                </Chip>
                <Chip on={grid.kind === "hex"} onClick={() => setGrid({ kind: "hex" })}>
                  {t("Hexes")}
                </Chip>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <span className="w-20 shrink-0 text-ink-soft">{t("Across")}</span>
                <input
                  type="number"
                  min={1}
                  max={300}
                  className={cx(inputClass, "h-8 w-20")}
                  aria-label={t("Cells across")}
                  value={grid.cells}
                  onChange={(e) => setGrid({ cells: Math.min(300, Math.max(1, Number(e.target.value) || 1)) })}
                />
                <span className="text-ink-soft">{t("cells")}</span>
              </label>
              <Slider label={t("Shift ←→")} value={grid.offsetX} min={-100 / grid.cells} max={100 / grid.cells} step={0.05} onChange={(offsetX) => setGrid({ offsetX })} />
              <Slider label={t("Shift ↑↓")} value={grid.offsetY} min={-100 / grid.cells} max={100 / grid.cells} step={0.05} onChange={(offsetY) => setGrid({ offsetY })} />
              {map.width && <p className="text-xs text-ink-soft">{t("Each cell is {n} {unit}.", { n: Math.round((map.width / grid.cells) * 10) / 10, unit: map.unit })}</p>}
            </>
          )}
        </>,
      )}
      {section(
        t("Fog of war"),
        <EyeOff className="size-4" />,
        <>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={map.fog.on} onCheckedChange={(on) => onChange({ fog: { ...map.fog, on } })} /> {t("Players see only what you reveal")}
          </label>
          {map.fog.on && (
            <>
              <Slider label={t("Brush")} value={brush} min={0.5} max={25} step={0.5} onChange={onBrush} />
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" onClick={() => onChange({ fog: { on: true, strokes: [] } })}>
                  {t("Cover everything")}
                </Button>
                <Button size="sm" onClick={() => onChange({ fog: { on: false, strokes: [] } })}>
                  <Eye /> {t("Reveal everything")}
                </Button>
              </div>
            </>
          )}
        </>,
      )}
      {section(
        t("Levels"),
        <Shapes className="size-4" />,
        <>
          <p className="text-xs text-ink-soft">{t("Other maps that are floors of this one (a tower, a dungeon).")}</p>
          {map.levels.length > 0 && (
            <ul className="flex flex-col gap-1">
              {map.levels.map((id) => (
                <li key={id} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{entries.find((e) => e.id === id)?.name ?? t("Untitled")}</span>
                  <button
                    type="button"
                    aria-label={t("Remove")}
                    onClick={() => onChange({ levels: map.levels.filter((x) => x !== id) })}
                    className="grid size-7 place-items-center rounded text-ink-soft hover:bg-sunken"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            {otherMaps.length > 0 && (
              <SelectBox
                className="w-auto"
                size="sm"
                aria-label={t("Add a map as a level")}
                placeholder={t("Add a map…")}
                value=""
                onValueChange={(id) => onChange({ levels: [...map.levels, id] })}
                options={otherMaps.map((e) => ({ value: e.id, label: e.name }))}
              />
            )}
            {newLevel}
          </div>
        </>,
      )}
      {onBattle &&
        section(
          t("Fight"),
          <Swords className="size-4" />,
          <>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={battle} onCheckedChange={onBattle} /> {t("The fight happens on this map")}
            </label>
            {battle && onPlaceTokens && (
              <Button size="sm" className="w-fit" onClick={onPlaceTokens}>
                {t("Put the fighters on the map")}
              </Button>
            )}
            {battle && onTokenMoves && (
              <Field label={t("Players move their own token")}>
                <SelectBox
                  size="sm"
                  value={tokenMoves ?? "turn"}
                  onValueChange={(v) => onTokenMoves(v as CampaignRules["tokenMoves"])}
                  options={[
                    { value: "turn", label: t("In their turn") },
                    { value: "free", label: t("Any time") },
                    { value: "off", label: t("Never") },
                  ]}
                />
              </Field>
            )}
          </>,
        )}
      {section(t("Picture"), <PenLine className="size-4" />, replacePicture)}
    </div>
  );
}
