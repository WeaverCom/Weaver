/**
 * The world as a web: entries are nodes, relations are labelled arrows, and (optionally) dashed lines
 * show what sits inside what. Zoom and move around; drag a node to tidy up; click one to see it.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Minus, Plus, Scan } from "lucide-react";
import type { EntryType, LoreEntry } from "../../core/lore";
import { graphSize, layoutGraph, type Point } from "../../core/graphLayout";
import { Switch } from "@/components/ui/switch";
import { Button, cx, inputClass } from "../kit";
import { colorValue, entryButtonStyle, iconOf } from "./icons";
import { suggestions } from "./Relations";
import { usePanZoom } from "./panZoom";
import { useWide } from "@/hooks/use-media";
import { FindBox } from "./FindBox";
import { t } from "@/i18n";

/** Worlds with more entries than this open showing only what's around the chosen entry. */
const AROUND_FROM = 60;

export function RelationGraph({
  entries,
  types,
  selected,
  onSelect,
  side,
  onLink,
}: {
  entries: LoreEntry[];
  types: EntryType[];
  selected?: string;
  onSelect: (id: string) => void;
  /** The panel beside the graph (the chosen entry). */
  side?: ReactNode;
  /** GM: relates two entries (double-click one, click the other, name the relation). */
  onLink?: (from: string, to: string, label: string) => void;
}) {
  const [nesting, setNesting] = useState(true);
  const [onlyLinked, setOnlyLinked] = useState(false);
  /** A big world reads better a piece at a time: the chosen entry and what it's tied to. */
  const [around, setAround] = useState(entries.length > AROUND_FROM);
  const pz = usePanZoom({ min: 0.15, max: 4 });
  const wide = useWide();
  const hasSide = !!side;
  const layer = useRef<HTMLDivElement>(null);
  const [moved, setMoved] = useState<Record<string, Point>>({});
  const [drag, setDrag] = useState<{ id: string; moved: boolean } | null>(null);
  /** Relating by double-click: the entry it starts from, the one picked, the words, and the pointer. */
  const [linkFrom, setLinkFrom] = useState<string | null>(null);
  const [linkTo, setLinkTo] = useState<string | null>(null);
  const [linkLabel, setLinkLabel] = useState("");
  const [cursor, setCursor] = useState<Point | null>(null);
  const cancelLink = () => {
    setLinkFrom(null);
    setLinkTo(null);
    setLinkLabel("");
  };
  const commitLink = () => {
    if (linkFrom && linkTo) onLink?.(linkFrom, linkTo, linkLabel.trim());
    cancelLink();
  };
  useEffect(() => {
    if (!linkFrom) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setLinkFrom(null);
      setLinkTo(null);
      setLinkLabel("");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [linkFrom]);
  const nameOf = (id: string | null) => entries.find((e) => e.id === id)?.name || t("Untitled");

  const all = new Set(entries.map((e) => e.id));
  const allLinks = entries.flatMap((e) => e.links.filter((l) => all.has(l.to) && l.to !== e.id).map((l) => ({ id: l.id, from: e.id, to: l.to, label: l.label })));
  const allInside = nesting ? entries.filter((e) => e.parentId && all.has(e.parentId) && e.parentId !== e.id).map((e) => ({ from: e.parentId!, to: e.id })) : [];
  const connected = new Set([...allLinks, ...allInside].flatMap((l) => [l.from, l.to]));
  const near = new Set(selected ? [selected, ...[...allLinks, ...allInside].flatMap((l) => (l.from === selected ? [l.to] : l.to === selected ? [l.from] : []))] : []);
  const focused = around && !!selected && all.has(selected);
  const nodes = focused ? entries.filter((e) => near.has(e.id)) : onlyLinked ? entries.filter((e) => connected.has(e.id)) : entries;
  const ids = new Set(nodes.map((e) => e.id));
  const links = allLinks.filter((l) => ids.has(l.from) && ids.has(l.to));
  const inside = allInside.filter((l) => ids.has(l.from) && ids.has(l.to));
  const edgeKey = [...links.map((l) => `${l.from}>${l.to}`), ...inside.map((l) => `${l.from}}${l.to}`)].join(",");
  const nodeKey = nodes.map((n) => n.id).join(",");
  const SIZE = graphSize(nodes.length);
  // Layout only changes when who's there or who's linked changes, not on every edit of a name.
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on the ids and links, on purpose
  const base = useMemo(
    () =>
      layoutGraph(
        nodes.map((n) => n.id),
        [...links, ...inside].map((l) => [l.from, l.to] as [string, string]),
      ),
    [nodeKey, edgeKey],
  );
  const pos = (id: string): Point => moved[id] ?? base[id] ?? { x: SIZE / 2, y: SIZE / 2 };
  const { fit } = pz;
  /** Zooms to where the nodes are (the layout rarely fills its whole square). */
  const fitNodes = useCallback(() => {
    const pts = Object.values(base);
    if (!pts.length) return fit(SIZE, SIZE);
    const pad = 70;
    const x0 = Math.min(...pts.map((p) => p.x)) - pad;
    const y0 = Math.min(...pts.map((p) => p.y)) - pad;
    const x1 = Math.max(...pts.map((p) => p.x)) + pad;
    const y1 = Math.max(...pts.map((p) => p.y)) + pad;
    fit(x1 - x0, y1 - y0, x0, y0, 1.25, hasSide && wide ? 336 : 0);
  }, [base, fit, SIZE, hasSide, wide]);
  // Fit on arrival; around a chosen entry, again whenever the piece shown changes. Otherwise the reader's own zoom stays.
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on what's shown, on purpose
  useEffect(() => {
    setMoved({});
    fitNodes();
  }, [focused ? nodeKey : ""]);
  /** Brings an entry's node to the middle, close enough to read. */
  const centreOn = (id: string) => {
    const p = base[id];
    const r = pz.box.current?.getBoundingClientRect();
    if (!p || !r) return;
    pz.setView((v) => {
      const s = Math.max(v.s, 1);
      return { s, x: r.width / 2 - p.x * s, y: r.height / 2 - p.y * s };
    });
  };

  const at = (e: ReactPointerEvent) => {
    const r = layer.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * SIZE, y: ((e.clientY - r.top) / r.height) * SIZE };
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <label className="flex items-center gap-2">
          <Switch checked={nesting} onCheckedChange={setNesting} /> {t("Show what's inside what")}
        </label>
        <FindBox
          className="w-56"
          placeholder={t("Find an entry…")}
          items={entries.map((e) => ({ id: e.id, name: e.name || t("Untitled"), hint: entries.find((x) => x.id === e.parentId)?.name }))}
          onPick={(f) => {
            onSelect(f.id);
            if (!around) centreOn(f.id);
          }}
        />
        <label className="flex items-center gap-2">
          <Switch checked={around} onCheckedChange={setAround} /> {t("Only around the chosen one")}
        </label>
        {!focused && (
          <label className="flex items-center gap-2">
            <Switch checked={onlyLinked} onCheckedChange={setOnlyLinked} /> {t("Only linked entries")}
          </label>
        )}
        {onLink && <span className="text-xs text-ink-soft">{t("Double-click an entry to relate it to another.")}</span>}
      </div>
      <div className="relative flex flex-col gap-2">
        <div className="relative h-[var(--world-graph-h,max(18rem,calc(100dvh-23rem)))] touch-none overflow-hidden rounded-lg border border-line bg-sunken select-none">
          <div
            ref={pz.box}
            className={cx("absolute inset-0", linkFrom && !linkTo ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing")}
            {...pz.handlers}
            onPointerMove={(ev) => {
              pz.handlers.onPointerMove(ev);
              if (linkFrom && !linkTo && layer.current) setCursor(at(ev));
            }}
          >
            <div ref={layer} className="absolute top-0 left-0 origin-top-left" style={{ width: SIZE, height: SIZE, transform: `translate(${pz.view.x}px, ${pz.view.y}px) scale(${pz.view.s})` }}>
              <svg className="absolute inset-0 overflow-visible" width={SIZE} height={SIZE} aria-hidden>
                <defs>
                  <marker id="weaver-arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                    <path d="M0 0 L10 5 L0 10 z" className="fill-ink-soft" />
                  </marker>
                  <marker id="weaver-arrow-in" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                    <path d="M0 1 L9 5 L0 9" fill="none" className="stroke-line-strong" strokeWidth={1.5} />
                  </marker>
                </defs>
                {linkFrom && (linkTo || cursor) && (
                  <line
                    x1={pos(linkFrom).x}
                    y1={pos(linkFrom).y}
                    x2={(linkTo ? pos(linkTo) : cursor!).x}
                    y2={(linkTo ? pos(linkTo) : cursor!).y}
                    stroke="var(--gold-fill)"
                    strokeWidth={2.5}
                    strokeDasharray="6 4"
                    markerEnd="url(#weaver-arrow)"
                  />
                )}
                {inside.map((l) => {
                  // Drawn from what's inside to what holds it, labelled, so "Loja is inside Reg" reads at a glance.
                  const child = pos(l.to);
                  const parent = pos(l.from);
                  const d = Math.max(1, Math.hypot(parent.x - child.x, parent.y - child.y));
                  const end = { x: parent.x - ((parent.x - child.x) / d) * 26, y: parent.y - ((parent.y - child.y) / d) * 26 };
                  return (
                    <g key={`n-${l.to}`}>
                      <line x1={child.x} y1={child.y} x2={end.x} y2={end.y} className="stroke-line-strong" strokeWidth={1.5} strokeDasharray="5 5" markerEnd="url(#weaver-arrow-in)" />
                      <text
                        x={(child.x + parent.x) / 2}
                        y={(child.y + parent.y) / 2 - 5}
                        textAnchor="middle"
                        className="fill-ink-soft text-[12px] italic"
                        paintOrder="stroke"
                        stroke="var(--sunken)"
                        strokeWidth={4}
                      >
                        {t("inside")}
                      </text>
                    </g>
                  );
                })}
                {links.map((l) => {
                  const a = pos(l.from);
                  const b = pos(l.to);
                  const d = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
                  // Stop the arrow short of the node it points at.
                  const end = { x: b.x - ((b.x - a.x) / d) * 26, y: b.y - ((b.y - a.y) / d) * 26 };
                  const hot = l.from === selected || l.to === selected;
                  return (
                    <g key={l.id}>
                      <line x1={a.x} y1={a.y} x2={end.x} y2={end.y} className={hot ? "stroke-indigo" : "stroke-ink-soft"} strokeWidth={hot ? 2.5 : 1.5} markerEnd="url(#weaver-arrow)" />
                      {l.label && (
                        <text
                          x={(a.x + b.x) / 2}
                          y={(a.y + b.y) / 2 - 5}
                          textAnchor="middle"
                          className={cx("fill-ink text-[13px]", hot && "font-semibold")}
                          paintOrder="stroke"
                          stroke="var(--sunken)"
                          strokeWidth={4}
                        >
                          {l.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
              {nodes.map((e) => {
                const p = pos(e.id);
                const Icon = iconOf(types.find((ty) => ty.id === e.typeId)?.icon);
                return (
                  <button
                    key={e.id}
                    type="button"
                    onPointerDown={(ev) => {
                      ev.stopPropagation();
                      ev.currentTarget.setPointerCapture(ev.pointerId);
                      setDrag({ id: e.id, moved: false });
                    }}
                    onPointerMove={(ev) => {
                      if (drag?.id !== e.id) return;
                      setMoved((m) => ({ ...m, [e.id]: at(ev) }));
                      if (!drag.moved) setDrag({ ...drag, moved: true });
                    }}
                    onPointerUp={() => {
                      if (drag && !drag.moved) {
                        if (linkFrom && !linkTo && e.id !== linkFrom) setLinkTo(e.id);
                        else if (!linkFrom) onSelect(e.id);
                      }
                      setDrag(null);
                    }}
                    onDoubleClick={() => {
                      if (!onLink) return;
                      setLinkFrom(e.id);
                      setLinkTo(null);
                      setLinkLabel("");
                    }}
                    onKeyDown={(ev) => (ev.key === "Enter" || ev.key === " ") && onSelect(e.id)}
                    aria-current={e.id === selected ? "true" : undefined}
                    style={{ left: p.x, top: p.y, ...(e.color && e.id !== selected ? { borderWidth: 2 } : {}), ...entryButtonStyle(e, e.id === selected) }}
                    className={cx(
                      "absolute flex max-w-[11rem] -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm font-medium whitespace-nowrap shadow-xs",
                      e.id === selected ? "border-indigo bg-indigo text-on-indigo" : "border-line bg-surface text-ink hover:border-indigo",
                      (e.id === linkFrom || e.id === linkTo) && "ring-3 ring-gold-fill",
                    )}
                  >
                    <Icon className="size-3.5 shrink-0" style={e.color && !e.colorFill && e.id !== selected ? { color: colorValue(e.color) } : undefined} />
                    <span className="truncate">{e.name || t("Untitled")}</span>
                  </button>
                );
              })}
            </div>
          </div>
          {linkFrom && (
            <div className="absolute top-3 left-1/2 z-10 flex w-[min(30rem,calc(100%-1.5rem))] -translate-x-1/2 flex-wrap items-center gap-2 rounded-lg border border-line bg-surface/95 p-2 text-sm shadow-md">
              {linkTo ? (
                <>
                  <span className="font-medium">{nameOf(linkFrom)}</span>
                  <input
                    autoFocus
                    list="weaver-relation-words"
                    className={cx(inputClass, "h-8 w-36 flex-1")}
                    aria-label={t("Relation")}
                    placeholder={t("ally of…")}
                    value={linkLabel}
                    onChange={(ev) => setLinkLabel(ev.target.value)}
                    onKeyDown={(ev) => ev.key === "Enter" && commitLink()}
                  />
                  <span className="font-medium">{nameOf(linkTo)}</span>
                  <datalist id="weaver-relation-words">
                    {suggestions().map((w) => (
                      <option key={w} value={w} />
                    ))}
                  </datalist>
                  <Button size="sm" variant="primary" onClick={commitLink}>
                    {t("Relate")}
                  </Button>
                </>
              ) : (
                <span className="flex-1 text-ink-soft">{t("Click the entry to relate {name} to.", { name: nameOf(linkFrom) })}</span>
              )}
              <Button size="sm" variant="quiet" onClick={cancelLink}>
                {t("Cancel")}
              </Button>
            </div>
          )}
          {!nodes.length && <p className="absolute inset-0 grid place-items-center p-4 text-center text-ink-soft">{t("Relate entries to each other to see them here.")}</p>}
          <div className="absolute right-2 bottom-2 flex flex-col gap-1">
            <Button size="sm" className="size-8 p-0" aria-label={t("Zoom in")} onClick={() => pz.zoomBy(1.4)}>
              <Plus />
            </Button>
            <Button size="sm" className="size-8 p-0" aria-label={t("Zoom out")} onClick={() => pz.zoomBy(1 / 1.4)}>
              <Minus />
            </Button>
            <Button
              size="sm"
              className="size-8 p-0"
              aria-label={t("Show everything")}
              title={t("Show everything")}
              onClick={() => {
                setMoved({});
                fitNodes();
              }}
            >
              <Scan />
            </Button>
          </div>
        </div>
        {side && (
          <aside className="flex flex-col gap-3 overflow-y-auto rounded-lg border border-line bg-surface p-3 shadow-md lg:absolute lg:top-2 lg:right-2 lg:max-h-[calc(100%-1rem)] lg:w-80">
            {side}
          </aside>
        )}
      </div>
    </div>
  );
}
