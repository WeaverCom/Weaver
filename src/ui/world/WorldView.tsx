/**
 * The campaign's world. The GM writes entries of any type (with their own fields, pictures and map
 * pins), puts them inside each other (a tavern in a city in a region), relates them, and decides, piece
 * by piece, what players see and when (core/lore.ts). Three ways to look at it: the entries as a tree,
 * the maps, and the web of relations. Players see only what's been revealed to their characters; the GM
 * can look through any character's eyes.
 */
import { MentionArea, MentionText } from "../mentions";
import { mapPlaceOf, moveCharacterTo, spotOf } from "../../core/whereabouts";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Maximize2,
  Minimize2,
  ChevronRight,
  Eye,
  EyeOff,
  ImagePlus,
  Map as MapIcon,
  MapPin,
  Milestone,
  Network,
  Plus,
  Settings2,
  Swords,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  allTags,
  languageAt,
  ancestors,
  canNest,
  canNestKind,
  childrenOf,
  kindFamily,
  kindTree,
  mergeKinds,
  newEntry,
  newId,
  playerView,
  removeEntry,
  searchKey,
  starterTypes,
  topKinds,
  type EntryType,
  type Lore,
  type LoreEntry,
  type RevealContext,
  type StarterKind,
} from "../../core/lore";
import { sharedCombat, touch, type Campaign, type Combat } from "../../core/campaign";
import { totalLevel, type Character } from "../../core/character";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button, cx, Disclosure, inputClass, Note, SelectBox, Tabs } from "../kit";
import { type PartyFace, partyFace } from "../Portrait";
import { ask } from "../confirm";
import type { ContentRegistry } from "../../core/registry";
import type { Pack } from "../../core/schema";
import type { StoredPack } from "../../storage/db";
import { addCombatant, addEncounterMember, moveToken, newEncounter, placeTokens, setBattleMap, showMap } from "../../core/campaignTools";
import { emptyMap } from "../../core/mapData";
import { creatureToNpc, loreEntryToHandout, npcToCombatant, npcToCreature } from "../../core/bridge";
import { LookupPanel } from "../Lookup";
import { SaveToPack } from "../Bridge";
import { RevealControl, type RevealOptions } from "./RevealControl";
import { EntryTree } from "./EntryTree";
import { MapView } from "./MapView";
import { RelationGraph } from "./RelationGraph";
import { isPartyNode, PartySide, withParty } from "./partyGraph";
import { type Tie, visibleTies } from "../../core/party";
import { RelationsEditor, RelationsList } from "./Relations";
import { EntryDates } from "../WorldCalendarView";
import { iconOf, TYPE_ICONS } from "./icons";
import { KindMenu } from "./KindMenu";
import { ColorPicker, LanguageInput, TagsInput } from "./EntryLook";
import { shrinkImage } from "../image";
import { t, tn } from "@/i18n";

/** The suggested starting kinds, in the GM's language, with sorts of some (Places: Regions, Cities...). Only a starting point: all editable. */
export const suggestedKinds = (): StarterKind[] => [
  {
    name: t("People"),
    icon: "user",
    fields: [t("Who they are"), t("Where to find them"), t("What they want"), t("Secrets")],
    sorts: [
      { name: t("NPCs"), icon: "user", fields: [t("Who they are"), t("Where to find them"), t("What they want"), t("How they talk"), t("Secrets")] },
      { name: t("Bosses"), icon: "crown", fields: [t("Who they are"), t("What they want"), t("Lair"), t("Tactics"), t("Weaknesses"), t("Secrets")] },
      { name: t("Allies"), icon: "users", fields: [t("Who they are"), t("How they help"), t("What they ask in return"), t("Secrets")] },
      { name: t("Creatures"), icon: "skull", fields: [t("What it is"), t("Where it lairs"), t("Secrets")] },
    ],
  },
  {
    name: t("Places"),
    icon: "castle",
    fields: [t("Description"), t("Who's there"), t("Secrets")],
    sorts: [
      { name: t("Regions"), icon: "mountain", fields: [t("Description"), t("Who rules it"), t("Secrets")] },
      { name: t("Cities"), icon: "landmark", fields: [t("Description"), t("Who rules it"), t("Secrets")] },
      { name: t("Districts"), icon: "building", fields: [t("Description"), t("Who's there"), t("Secrets")] },
      { name: t("Locations"), icon: "home", fields: [t("Description"), t("Who's there"), t("Secrets")] },
      { name: t("Dungeons"), icon: "skull", fields: [t("Description"), t("Dangers"), t("Treasure"), t("Secrets")] },
    ],
  },
  {
    name: t("Maps"),
    icon: "map",
    fields: [t("Notes")],
    sorts: [
      { name: t("World maps"), icon: "map", fields: [t("Notes")] },
      { name: t("Battle maps"), icon: "swords", fields: [t("Terrain"), t("Notes")] },
    ],
  },
  { name: t("Quests"), icon: "target", fields: [t("Goal"), t("Who gave it"), t("Reward"), t("Where it leads"), t("Secrets")] },
  { name: t("Factions"), icon: "shield", fields: [t("Goals"), t("Leaders"), t("Allies and enemies"), t("Secrets")] },
  {
    name: t("Items"),
    icon: "gem",
    fields: [t("Description"), t("What it does")],
    sorts: [{ name: t("Magic items"), icon: "flame", fields: [t("Description"), t("What it does"), t("Who made it")] }],
  },
  { name: t("History and lore"), icon: "book", fields: [t("What happened"), t("Who knows"), t("Secrets")] },
  { name: t("Notes"), icon: "scroll", fields: [t("Text")] },
];
export const suggestedTypes = (): EntryType[] => starterTypes(suggestedKinds());

/** Kinds as dropdown options, sorts indented under their kind. */
export const kindOptions = (types: EntryType[]) =>
  kindTree(types).map(({ type, depth }) => {
    const Icon = iconOf(type.icon);
    return {
      value: type.id,
      label: (
        <span className="inline-flex items-center gap-1.5" style={{ paddingLeft: `${depth * 0.9}rem` }}>
          <Icon className="size-3.5 text-ink-soft" /> {type.name}
        </span>
      ),
    };
  });

/** Filter chips: the main kinds, and under the chosen one, its sorts. */
function KindChips({ types, value, onChange, allLabel, extra }: { types: EntryType[]; value: string; onChange: (id: string) => void; allLabel: string; extra?: ReactNode }) {
  const byId = new Map(types.map((ty) => [ty.id, ty]));
  // The main kind the chosen one belongs to.
  let top = byId.get(value);
  for (let i = 0; top?.parentTypeId && byId.has(top.parentTypeId) && i < 20; i++) top = byId.get(top.parentTypeId);
  const sorts = top ? kindTree(types).filter((k) => k.depth > 0 && kindFamily(types, top.id).has(k.type.id)) : [];
  const chip = (id: string, label: string, icon: string, on: boolean, small?: boolean) => {
    const Icon = icon ? iconOf(icon) : null;
    return (
      <button
        key={id}
        type="button"
        aria-pressed={on}
        onClick={() => onChange(id)}
        className={cx(
          "inline-flex items-center gap-1.5 rounded-full border",
          small ? "px-2 py-0.5 text-xs" : "px-2.5 py-0.5 text-sm",
          on ? "border-indigo bg-indigo text-on-indigo" : "border-line hover:bg-sunken",
        )}
      >
        {Icon && <Icon className="size-3.5" />} {label}
      </button>
    );
  };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {chip("all", allLabel, "", value === "all")}
        {topKinds(types).map((ty) => chip(ty.id, ty.name, ty.icon, top?.id === ty.id))}
        {extra}
      </div>
      {top && sorts.length > 0 && (
        <div className="flex flex-wrap gap-1 border-l-2 border-indigo/40 pl-2" role="group" aria-label={t("Sorts of {name}", { name: top.name })}>
          {chip(top.id, t("All {name}", { name: top.name.toLowerCase() }), "", value === top.id, true)}
          {sorts.map(({ type }) => chip(type.id, type.name, type.icon, value === type.id, true))}
        </div>
      )}
    </div>
  );
}

/** What a set of characters can see in this campaign. */
export function revealContext(c: Campaign, chars: Character[]): RevealContext {
  return {
    characters: chars.map((ch) => ({ id: ch.id, level: totalLevel(ch), roles: { ...ch.campaignRoles, ...(c.roleValues[ch.id] ?? {}) } })),
    flags: Object.fromEntries(c.lore.flags.map((f) => [f.id, f.on])),
    session: Math.max(c.sessionsHeld, c.sessions.length),
    entries: c.lore.entries,
  };
}

type WorldMode = "entries" | "map" | "graph";
const modeTabs = (): [WorldMode, ReactNode][] => [
  [
    "entries",
    <span key="e" className="inline-flex items-center gap-1.5">
      <BookOpen className="size-4" /> {t("Entries")}
    </span>,
  ],
  [
    "map",
    <span key="m" className="inline-flex items-center gap-1.5">
      <MapIcon className="size-4" /> {t("Maps")}
    </span>,
  ],
  [
    "graph",
    <span key="g" className="inline-flex items-center gap-1.5">
      <Network className="size-4" /> {t("Relations")}
    </span>,
  ],
];

/** Where an entry sits: its parents, outermost first, each one a link. */
function Breadcrumb({ entries, id, onOpen, before, after }: { entries: LoreEntry[]; id: string; onOpen: (id: string) => void; before?: ReactNode; after?: ReactNode }) {
  const up = ancestors(entries, id);
  if (!up.length && !before && !after) return null;
  return (
    <nav aria-label={t("Inside")} className="flex flex-wrap items-center gap-1 text-sm text-ink-soft">
      {before}
      {up.map((e, i) => (
        <span key={e.id} className="inline-flex items-center gap-1">
          {i > 0 && <ChevronRight className="size-3.5" />}
          <button type="button" className="text-indigo hover:underline" onClick={() => onOpen(e.id)}>
            {e.name || t("Untitled")}
          </button>
        </span>
      ))}
      {up.length > 0 && <ChevronRight className="size-3.5" />}
      {after && <span className="ml-auto">{after}</span>}
    </nav>
  );
}

/** Back and forward through the entries opened, like a browser. */
function useTrail(selected: string | null, setSelected: (id: string) => void, exists: (id: string) => boolean) {
  const [trail, setTrail] = useState<{ list: string[]; at: number }>(() => ({ list: selected ? [selected] : [], at: 0 }));
  const stepping = useRef(false);
  useEffect(() => {
    if (!selected) return;
    if (stepping.current) {
      stepping.current = false;
      return;
    }
    setTrail((tr) => {
      if (tr.list[tr.at] === selected) return tr;
      const list = [...tr.list.slice(0, tr.at + 1), selected].slice(-50);
      return { list, at: list.length - 1 };
    });
  }, [selected]);
  const target = (d: -1 | 1) => {
    for (let at = trail.at + d; at >= 0 && at < trail.list.length; at += d) if (exists(trail.list[at])) return at;
    return undefined;
  };
  const step = (d: -1 | 1) => {
    const at = target(d);
    if (at === undefined) return;
    stepping.current = true;
    setTrail({ ...trail, at });
    setSelected(trail.list[at]);
  };
  const back = target(-1) !== undefined;
  const forward = target(1) !== undefined;
  // Alt + arrow keys, as in a browser.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      e.preventDefault();
      step(e.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const buttons = (
    <span className="mr-1 inline-flex items-center gap-0.5">
      <button
        type="button"
        disabled={!back}
        onClick={() => step(-1)}
        aria-label={t("Back")}
        title={t("Back (Alt+←)")}
        className="grid size-7 place-items-center rounded-md hover:bg-sunken hover:text-ink disabled:opacity-35"
      >
        <ArrowLeft className="size-4" />
      </button>
      <button
        type="button"
        disabled={!forward}
        onClick={() => step(1)}
        aria-label={t("Forward")}
        title={t("Forward (Alt+→)")}
        className="grid size-7 place-items-center rounded-md hover:bg-sunken hover:text-ink disabled:opacity-35"
      >
        <ArrowRight className="size-4" />
      </button>
    </span>
  );
  return buttons;
}

/** What's inside an entry, as links. */
function Contents({ entries, types, id, onOpen, children }: { entries: LoreEntry[]; types: EntryType[]; id: string; onOpen: (id: string) => void; children?: ReactNode }) {
  const kids = childrenOf(entries, id).filter((k) => k.id !== id);
  if (!kids.length && !children) return null;
  return (
    <section className="flex flex-col gap-1.5">
      <h4 className="font-serif text-sm font-bold text-ink-soft">{t("Inside it")}</h4>
      <div className="flex flex-wrap items-center gap-1.5">
        {kids.map((k) => {
          const Icon = iconOf(types.find((ty) => ty.id === k.typeId)?.icon);
          return (
            <button key={k.id} type="button" onClick={() => onOpen(k.id)} className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-0.5 text-sm hover:bg-sunken">
              <Icon className="size-3.5 text-ink-soft" /> {k.name || t("Untitled")}
            </button>
          );
        })}
        {children}
      </div>
    </section>
  );
}

/** A picture, small, with a way to open it as a map. */
function Picture({ entry, onOpenMap }: { entry: LoreEntry; onOpenMap: () => void }) {
  return (
    <button type="button" onClick={onOpenMap} className="group relative block w-full overflow-hidden rounded-lg border border-line bg-sunken" title={t("Open on the map")}>
      <img src={entry.image} alt={entry.name} className="max-h-56 w-full object-cover" />
      <span className="absolute right-2 bottom-2 inline-flex items-center gap-1.5 rounded-md bg-surface/90 px-2 py-1 text-xs font-medium text-ink shadow-xs group-hover:text-indigo">
        <MapIcon className="size-3.5" /> {entry.pins.length ? tn(entry.pins.length, "Open the map ({n} pin)", "Open the map ({n} pins)") : t("Open on the map")}
      </span>
    </button>
  );
}

// ---------- reading (players, and the GM's preview) ----------

/**
 * The world filling the whole window, for a big world or a screen shared at the table. Esc (when nothing
 * inside wants it) or the button brings it back. Lists and the relations web grow to the window's height.
 */
function WorldFrame({ full, onExit, children }: { full: boolean; onExit: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      const inside = e.target instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || !!e.target.closest("[role=dialog],[role=alertdialog]"));
      if (e.key === "Escape" && !e.defaultPrevented && !inside) onExit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full, onExit]);
  if (!full) return children;
  const room = { "--world-graph-h": "calc(100dvh - 9rem)", "--world-map-h": "calc(100dvh - 7rem)" } as CSSProperties;
  return createPortal(
    <div className="fixed inset-0 z-40 overflow-y-auto bg-ground p-4 sm:p-6" style={room}>
      {children}
    </div>,
    document.body,
  );
}

/** Fills the window with the world, or goes back. Maps have their own button, on the map itself. */
function FullButton({ full, onToggle, hidden }: { full: boolean; onToggle: (full: boolean) => void; hidden?: boolean }) {
  if (hidden && !full) return null;
  const label = full ? t("Leave full screen") : t("Full screen");
  return (
    <Button size="sm" variant="quiet" className="h-9 px-2.5" aria-label={label} title={label} aria-pressed={full} onClick={() => onToggle(!full)}>
      {full ? <Minimize2 /> : <Maximize2 />}
    </Button>
  );
}

export function WorldReader({
  lore,
  description,
  empty,
  party = [],
  combat,
  showingId,
  members = [],
  ties = [],
}: {
  lore: Lore;
  description?: string;
  empty?: ReactNode;
  party?: PartyFace[];
  /** The party and what they call and think of each other, as far as this reader may see: drawn in the graph. */
  members?: { id: string; name: string; nickname?: string }[];
  ties?: Tie[];
  /** The fight, for tokens on its map. */
  combat?: Combat;
  showingId?: string;
}) {
  const [mode, setMode] = useState<WorldMode>("entries");
  const [full, setFull] = useState(false);
  const [typeId, setTypeId] = useState<string>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [mapStart, setMapStart] = useState<string | undefined>();
  const [partyPick, setPartyPick] = useState<string | undefined>();
  const graph = withParty(lore, members, ties);
  const family = typeId === "all" ? undefined : kindFamily(lore.types, typeId);
  const shown = lore.entries.filter((e) => !family || family.has(e.typeId));
  const entry = lore.entries.find((e) => e.id === open) ?? shown[0];
  const openEntry = (id: string) => {
    setOpen(id);
    setTypeId("all");
    setMode("entries");
  };
  const openMap = (id: string) => {
    setMapStart(id);
    setMode("map");
  };
  return (
    <WorldFrame full={full} onExit={() => setFull(false)}>
      <div className="flex flex-col gap-4">
        {description?.trim() && <p className="max-w-[72ch] font-serif text-[1.05rem] whitespace-pre-line">{description}</p>}
        {lore.entries.length === 0 ? (
          (empty ?? <p className="text-ink-soft">{t("Nothing has been revealed yet.")}</p>)
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Tabs label={t("World view")} value={mode} onChange={setMode} options={modeTabs()} className="w-fit" />
              <span className="flex-1" />
              <FullButton full={full} onToggle={setFull} hidden={mode === "map"} />
            </div>
            {mode === "map" && <MapView key={mapStart} entries={lore.entries} party={party} startId={mapStart} onOpenEntry={openEntry} combat={combat} showingId={showingId} />}
            {mode === "graph" && (
              <RelationGraph
                entries={graph.entries}
                types={graph.types}
                selected={partyPick ?? entry?.id}
                onSelect={(id) => {
                  setPartyPick(isPartyNode(id) ? id : undefined);
                  if (!isPartyNode(id)) setOpen(id);
                }}
                side={
                  partyPick ? (
                    <PartySide id={partyPick} members={members} ties={ties} />
                  ) : (
                    entry && (
                      <>
                        <p className="font-serif text-xl font-bold">{entry.name}</p>
                        <RelationsList entry={entry} entries={lore.entries} onOpen={setOpen} />
                        <Button size="sm" className="w-fit" onClick={() => openEntry(entry.id)}>
                          {t("Open entry")}
                        </Button>
                      </>
                    )
                  )
                }
              />
            )}
            {mode === "entries" && (
              <>
                <KindChips types={lore.types} value={typeId} onChange={setTypeId} allLabel={t("Everything")} />
                <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
                  <EntryTree entries={lore.entries} types={lore.types} selected={entry?.id} onSelect={setOpen} matches={typeId === "all" ? undefined : shown} />
                  {entry && (
                    <article className="flex min-w-0 flex-col gap-3 stitched rounded-xl border border-line bg-surface p-4 max-md:border-0 max-md:border-t max-md:rounded-none max-md:bg-transparent max-md:px-0 max-md:pb-0 max-md:after:hidden">
                      <Breadcrumb entries={lore.entries} id={entry.id} onOpen={setOpen} />
                      <h4 className="font-serif text-2xl font-bold">{entry.name}</h4>
                      {entry.image && <Picture entry={entry} onOpenMap={() => openMap(entry.id)} />}
                      <dl className="flex flex-col gap-3">
                        {entry.language && (
                          <div>
                            <dt className="font-serif text-sm font-bold text-ink-soft">{t("Language")}</dt>
                            <dd className="font-serif text-[1.02rem]">{entry.language}</dd>
                          </div>
                        )}
                        {entry.fields.map((f) => (
                          <div key={f.id}>
                            <dt className="font-serif text-sm font-bold text-ink-soft">{f.label}</dt>
                            <dd className="font-serif text-[1.02rem] whitespace-pre-line">
                              <MentionText text={f.value} />
                            </dd>
                          </div>
                        ))}
                      </dl>
                      <Contents entries={lore.entries} types={lore.types} id={entry.id} onOpen={setOpen} />
                      <RelationsList entry={entry} entries={lore.entries} onOpen={setOpen} />
                    </article>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </WorldFrame>
  );
}

// ---------- writing (the GM) ----------

/** The list's "Show" filter: by visibility, or by one of the GM's tags ("tag:villain"). */
type Visibility = "all" | "hidden" | "shown" | `tag:${string}`;

export function WorldEditor({
  campaign: c,
  party,
  onSave,
  registry,
  packs = [],
  onSavePack,
}: {
  campaign: Campaign;
  party: Character[];
  onSave: (c: Campaign) => void;
  registry?: ContentRegistry;
  packs?: StoredPack[];
  onSavePack?: (pack: Pack) => Promise<void>;
}) {
  const lore = c.lore;
  const setLore = (next: Partial<Lore>) => onSave(touch({ ...c, lore: { ...lore, ...next } }));
  // The GM sees every tie in the party, secrets included.
  const ties = visibleTies({ party }, "dm");
  const [partyPick, setPartyPick] = useState<string | undefined>();
  // Players who say (in their notebook) they're somewhere the map doesn't show them: offer to move their pin.
  const [declined, setDeclined] = useState<ReadonlySet<string>>(new Set());
  const moves = c.party.flatMap((p) => {
    const want = p.story.now?.entryId;
    if (!want || declined.has(`${p.id}:${want}`) || mapPlaceOf(lore.entries, p.id)?.entryId === want || !spotOf(lore.entries, want)) return [];
    const place = lore.entries.find((e) => e.id === want);
    return place ? [{ character: p, place }] : [];
  });
  const [mode, setMode] = useState<WorldMode>("entries");
  const [full, setFull] = useState(false);
  const [selected, setSelected] = useState<string | null>(lore.entries[0]?.id ?? null);
  const [typeFilter, setTypeFilter] = useState("all");
  const [visibility, setVisibility] = useState<Visibility>("all");
  const [query, setQuery] = useState("");
  const [previewAs, setPreviewAs] = useState("dm");
  const [mapStart, setMapStart] = useState<string | undefined>();
  const [fromCompendium, setFromCompendium] = useState(false);
  const [manageKinds, setManageKinds] = useState(false);
  const entry = lore.entries.find((e) => e.id === selected);
  const people = useMemo(() => party.map(partyFace), [party]);
  const opts: RevealOptions = useMemo(() => ({ characters: people, flags: lore.flags, roles: c.roles, entries: lore.entries.filter((e) => e.id !== selected) }), [people, lore, c.roles, selected]);
  const updateEntry = (id: string, patch: Partial<LoreEntry>) => setLore({ entries: lore.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  const openEntry = (id: string) => {
    setSelected(id);
    setMode("entries");
    setQuery("");
    setTypeFilter("all");
    setVisibility("all");
  };
  const openMap = (id: string, focusEntry?: string) => {
    setMapStart(id);
    setMapFocus(focusEntry);
    setMode("map");
  };
  const [mapFocus, setMapFocus] = useState<string | undefined>();
  const trail = useTrail(selected, setSelected, (id) => lore.entries.some((e) => e.id === id));
  /** The map with a pin for this entry, if any (the entry opens there, its pin picked). */
  const mapOf = (id: string) => lore.entries.find((m) => m.image && m.id !== id && m.pins.some((p) => p.entryId === id));

  if (!lore.types.length)
    return (
      <div className="flex flex-col gap-3">
        <h4 className="font-serif text-xl font-bold">{t("Build your world")}</h4>
        <p className="max-w-[68ch] text-ink-soft max-md:hidden">
          {t("Write down the people, places, factions and maps of your campaign, and reveal each one to your players when the story gets there.")}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => setLore({ types: suggestedTypes() })}>
            {t("Start with suggested types")}
          </Button>
          <Button onClick={() => setLore({ types: starterTypes([{ name: t("Notes"), icon: "scroll", fields: [t("Text")] }]) })}>{t("Start from scratch")}</Button>
        </div>
      </div>
    );

  const seeAs = (
    <SelectBox
      className="w-auto"
      aria-label={t("See the world as")}
      value={previewAs}
      onValueChange={setPreviewAs}
      options={[{ value: "dm", label: t("See as: you (everything)") }, ...party.map((p) => ({ value: p.id, label: t("See as: {name}", { name: p.name }) }))]}
    />
  );

  if (previewAs !== "dm") {
    const ch = party.find((p) => p.id === previewAs);
    const view = c.veiled ? { types: [], entries: [], flags: [] } : playerView(lore, revealContext(c, ch ? [ch] : []));
    return (
      <div className="flex flex-col gap-3">
        <Note tone="info">
          <span className="flex flex-wrap items-center gap-2">
            {t("You're seeing the world as {name} sees it.", { name: ch?.name ?? "" })}
            <Button size="sm" onClick={() => setPreviewAs("dm")}>
              <X /> {t("Back to editing")}
            </Button>
          </span>
        </Note>
        <WorldReader
          lore={view}
          description={c.description}
          party={people}
          combat={c.combat ? sharedCombat(c.combat) : undefined}
          showingId={c.showing?.entryId}
          members={party}
          ties={visibleTies({ party }, new Set(ch ? [ch.id] : []))}
        />
      </div>
    );
  }

  const q = searchKey(query.trim());
  const filtering = typeFilter !== "all" || visibility !== "all" || !!q;
  const kindFilter = typeFilter === "all" ? undefined : kindFamily(lore.types, typeFilter);
  const matches = lore.entries.filter(
    (e) =>
      (!kindFilter || kindFilter.has(e.typeId)) &&
      (visibility === "all" || (visibility.startsWith("tag:") ? e.tags.includes(visibility.slice(4)) : visibility === "hidden" ? e.reveal.mode === "hidden" : e.reveal.mode !== "hidden")) &&
      (!q || q.split(/\s+/).every((w) => searchKey(e.name).includes(w))),
  );
  const hiddenCount = lore.entries.filter((e) => e.reveal.mode === "hidden").length;
  const tags = allTags(lore.entries);
  const addEntry = (type: EntryType, parentId?: string, patch: Partial<LoreEntry> = {}) => {
    const e = { ...newEntry(type, t("New entry")), ...(parentId ? { parentId } : {}), ...patch };
    setLore({ entries: [...lore.entries, e] });
    setSelected(e.id);
    return e;
  };
  const mapType = lore.types.find((ty) => ty.icon === "map") ?? lore.types[0];
  const newMap = (
    <ImagePicker
      label={t("New map")}
      onPick={(image) => {
        const e = addEntry(mapType, undefined, { name: t("New map"), image });
        openMap(e.id);
      }}
    />
  );

  return (
    <WorldFrame full={full} onExit={() => setFull(false)}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Tabs label={t("World view")} value={mode} onChange={setMode} options={modeTabs()} className="w-fit" />
          <span className="flex-1" />
          <button
            type="button"
            aria-pressed={c.veiled}
            title={t("Players see nothing of the world or of your handouts until you turn this off.")}
            onClick={() => onSave(touch({ ...c, veiled: !c.veiled }))}
            className={cx(
              "inline-flex h-9 items-center gap-1.5 rounded-md border px-2.5 text-sm font-medium whitespace-nowrap",
              c.veiled ? "border-madder bg-madder-wash text-madder" : "border-line text-ink-soft hover:bg-sunken hover:text-ink",
            )}
          >
            <EyeOff className="size-4" /> {t("Hide all")}
          </button>
          {seeAs}
          <FullButton full={full} onToggle={setFull} hidden={mode === "map"} />
        </div>
        {moves.map(({ character: p, place }) => (
          <Note key={`${p.id}:${place.id}`} tone="info">
            <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="min-w-0 flex-1 basis-52">{t("{name} says they're in {place}.", { name: p.name, place: place.name })}</span>
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  const entries = moveCharacterTo(lore.entries, p, place.id);
                  if (!entries) return;
                  setLore({ entries });
                  // The place may be on another map than the one open: say it's done.
                  toast.success(t("{name}'s pin is in {place} now.", { name: p.name, place: place.name }));
                }}
              >
                <MapPin /> {t("Move their pin there")}
              </Button>
              <Button size="sm" variant="quiet" onClick={() => setDeclined((s) => new Set([...s, `${p.id}:${place.id}`]))}>
                {t("Not now")}
              </Button>
            </span>
          </Note>
        ))}
        {c.veiled && (
          <Note tone="warn">
            <span className="inline-flex items-center gap-2">
              <EyeOff className="size-4" /> {t("Players see nothing of the world or of your handouts right now.")}
            </span>
          </Note>
        )}

        {mode === "map" && (
          <MapView
            key={`${mapStart}:${mapFocus ?? ""}`}
            focusEntry={mapFocus}
            entries={lore.entries}
            party={people}
            startId={mapStart}
            opts={{ ...opts, entries: lore.entries }}
            onChangeEntry={updateEntry}
            onOpenEntry={openEntry}
            newMap={newMap}
            types={lore.types}
            onCreateLinked={(mapId, target, typeId) => {
              // One save: the new entry (inside the map's entry) and the pin or region pointing at it.
              const ty = lore.types.find((x) => x.id === typeId);
              if (!ty) return;
              const host = lore.entries.find((e) => e.id === mapId);
              const label = target.kind === "pin" ? host?.pins.find((p) => p.id === target.id)?.label : host?.map?.regions.find((r) => r.id === target.id)?.label;
              const made = { ...newEntry(ty, label?.trim() || t("New entry")), parentId: mapId };
              const entries = lore.entries.map((e) => {
                if (e.id !== mapId) return e;
                if (target.kind === "pin") return { ...e, pins: e.pins.map((p) => (p.id === target.id ? { ...p, entryId: made.id } : p)) };
                return e.map ? { ...e, map: { ...e.map, regions: e.map.regions.map((r) => (r.id === target.id ? { ...r, entryId: made.id } : r)) } } : e;
              });
              setLore({ entries: [...entries, made] });
              toast.success(t("Made {name} inside {map}.", { name: made.name, map: host?.name ?? "" }), {
                action: { label: t("Open"), onClick: () => openEntry(made.id) },
              });
            }}
            newLevel={(parentId) => (
              <ImagePicker
                label={t("New level")}
                onPick={(image) => {
                  const parent = lore.entries.find((e) => e.id === parentId);
                  const level = { ...newEntry(mapType, t("New level")), parentId, image, reveal: parent?.reveal ?? { mode: "hidden" as const } };
                  const levels = [...(parent?.map?.levels ?? []), level.id];
                  setLore({ entries: [...lore.entries.map((e) => (e.id === parentId ? { ...e, map: { ...(e.map ?? emptyMap()), levels } } : e)), level] });
                  toast.success(t("Added a level to {name}.", { name: parent?.name ?? "" }));
                }}
              />
            )}
            replacePicture={(id) => <ImagePicker label={t("Replace picture")} onPick={(image) => updateEntry(id, { image })} />}
            combat={c.combat}
            onMoveToken={(id, pos) => onSave(moveToken(c, id, pos))}
            onBattle={(id) => onSave(setBattleMap(c, id))}
            onPlaceTokens={() => onSave(placeTokens(c))}
            showingId={c.showing?.entryId}
            onShow={(id, reveal) =>
              onSave(showMap(reveal && id ? touch({ ...c, lore: { ...lore, entries: lore.entries.map((e) => (e.id === id ? { ...e, reveal: { mode: "everyone" as const } } : e)) } }) : c, id))
            }
          />
        )}

        {mode === "graph" && (
          <RelationGraph
            entries={withParty(lore, party, ties).entries}
            types={withParty(lore, party, ties).types}
            selected={partyPick ?? entry?.id}
            onSelect={(id) => {
              setPartyPick(isPartyNode(id) ? id : undefined);
              if (!isPartyNode(id)) setSelected(id);
            }}
            onLink={(from, to, label) => {
              // Party members' ties are their players' to write.
              if (isPartyNode(from) || isPartyNode(to)) return;
              const src = lore.entries.find((e) => e.id === from);
              if (!src) return;
              updateEntry(from, { links: [...src.links, { id: newId(), to, label, reveal: { mode: "inherit" } }] });
              setSelected(from);
            }}
            side={
              partyPick ? (
                <PartySide id={partyPick} members={party} ties={ties} />
              ) : (
                entry && (
                  <>
                    <div className="flex items-start gap-2">
                      <p className="flex-1 font-serif text-xl font-bold">{entry.name || t("Untitled")}</p>
                      <RevealControl compact value={entry.reveal} onChange={(r) => r.mode !== "inherit" && updateEntry(entry.id, { reveal: r })} opts={opts} />
                    </div>
                    <RelationsEditor entry={entry} entries={lore.entries} opts={opts} onChange={(links) => updateEntry(entry.id, { links })} onOpen={setSelected} />
                    <Button size="sm" className="w-fit" onClick={() => openEntry(entry.id)}>
                      {t("Open entry")}
                    </Button>
                  </>
                )
              )
            }
          />
        )}

        {mode === "entries" && (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
            <aside className="flex flex-col gap-2.5">
              <KindChips
                types={lore.types}
                value={typeFilter}
                onChange={setTypeFilter}
                allLabel={t("All")}
                extra={
                  <button
                    type="button"
                    onClick={() => setManageKinds(true)}
                    title={t("Kinds of entry")}
                    aria-label={t("Kinds of entry")}
                    className="grid size-7 place-items-center rounded-full border border-dashed border-line text-ink-soft hover:bg-sunken hover:text-ink"
                  >
                    <Settings2 className="size-3.5" />
                  </button>
                }
              />
              <div className="flex gap-1.5">
                <input className={inputClass} aria-label={t("Search entries")} placeholder={t("Search entries…")} value={query} onChange={(e) => setQuery(e.target.value)} />
                <SelectBox
                  className="w-auto max-w-[50%] shrink-0"
                  aria-label={t("Show")}
                  value={visibility}
                  onValueChange={(v) => setVisibility(v as Visibility)}
                  options={[
                    { value: "all", label: t("All") },
                    { value: "hidden", label: t("Hidden ({n})", { n: hiddenCount }) },
                    { value: "shown", label: t("Shown to players") },
                  ]}
                  groups={tags.length ? [{ label: t("Tags"), options: tags.map((tag) => ({ value: `tag:${tag}`, label: `#${tag}` })) }] : undefined}
                />
              </div>
              <div className="flex gap-1.5">
                <SelectBox
                  className="min-w-0 flex-1"
                  aria-label={t("New entry")}
                  placeholder={t("+ New entry…")}
                  value=""
                  onValueChange={(id) => {
                    const ty = lore.types.find((x) => x.id === id);
                    if (ty) addEntry(ty);
                  }}
                  options={kindOptions(lore.types)}
                />
                {registry && (
                  <Button className="shrink-0 px-2.5" aria-label={t("From the compendium")} title={t("Add an NPC or monster from the compendium")} onClick={() => setFromCompendium(true)}>
                    <BookOpen />
                  </Button>
                )}
              </div>
              <EntryTree
                entries={lore.entries}
                types={lore.types}
                selected={selected ?? undefined}
                onSelect={setSelected}
                matches={filtering ? matches : undefined}
                onAddInside={(parentId, typeId) => {
                  const ty = lore.types.find((x) => x.id === typeId);
                  if (ty) addEntry(ty, parentId);
                }}
                onMove={(id, parentId) => updateEntry(id, { parentId })}
                badge={(e) =>
                  e.reveal.mode === "hidden" ? (
                    <EyeOff className="size-3.5 shrink-0 text-ink-soft" aria-label={t("Hidden")} />
                  ) : e.reveal.mode === "everyone" ? (
                    <Eye className="size-3.5 shrink-0 text-indigo" aria-label={t("Revealed")} />
                  ) : (
                    <Eye className="size-3.5 shrink-0 text-gold" aria-label={t("Revealed for some")} />
                  )
                }
              />
              <FlagsPanel lore={lore} setLore={setLore} />
            </aside>

            {entry ? (
              <EntryEditor
                key={entry.id}
                campaign={c}
                entry={entry}
                opts={opts}
                registry={registry}
                packs={packs}
                onSavePack={onSavePack}
                onSave={onSave}
                updateEntry={(patch) => updateEntry(entry.id, patch)}
                onOpen={setSelected}
                onOpenMap={() => openMap(entry.id)}
                nav={trail}
                onFindOnMap={mapOf(entry.id) ? () => openMap(mapOf(entry.id)!.id, entry.id) : undefined}
                onAddInside={(ty) => addEntry(ty, entry.id)}
                onDelete={() => {
                  setLore(removeEntry(lore, entry.id));
                  setSelected(entry.parentId ?? null);
                }}
              />
            ) : (
              <p className="text-ink-soft">{t("Pick an entry on the left, or make a new one.")}</p>
            )}
          </div>
        )}

        <Dialog open={manageKinds} onOpenChange={setManageKinds}>
          <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
            <DialogTitle>{t("Kinds of entry")}</DialogTitle>
            <DialogDescription>{t("Kinds sort your world. A kind can be a sort of another (Districts are a sort of Places): filtering on Places shows them too.")}</DialogDescription>
            <KindsManager lore={lore} setLore={setLore} />
          </DialogContent>
        </Dialog>
        {registry && (
          <Dialog open={fromCompendium} onOpenChange={setFromCompendium}>
            <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
              <DialogTitle>{t("Add an NPC or monster from the compendium")}</DialogTitle>
              <DialogDescription className="sr-only">{t("Search the compendium and add a creature to the world.")}</DialogDescription>
              <LookupPanel
                registry={registry}
                kinds={["creature"]}
                autoFocus
                actionsFor={(e) => [
                  {
                    label: t("Add to the world"),
                    run: () => {
                      const r = creatureToNpc(c, e as never);
                      onSave(r.campaign);
                      setFromCompendium(false);
                      openEntry(r.entryId);
                      toast.success(t("Added {name} to the world of {campaign}.", { name: e.name, campaign: c.name }));
                    },
                  },
                ]}
              />
            </DialogContent>
          </Dialog>
        )}
      </div>
    </WorldFrame>
  );
}

function EntryEditor({
  campaign: c,
  entry,
  opts,
  registry,
  packs,
  onSavePack,
  onSave,
  updateEntry,
  onOpen,
  onOpenMap,
  nav,
  onFindOnMap,
  onAddInside,
  onDelete,
}: {
  campaign: Campaign;
  entry: LoreEntry;
  opts: RevealOptions;
  registry?: ContentRegistry;
  packs: StoredPack[];
  onSavePack?: (pack: Pack) => Promise<void>;
  onSave: (c: Campaign) => void;
  updateEntry: (patch: Partial<LoreEntry>) => void;
  onOpen: (id: string) => void;
  onOpenMap: () => void;
  /** Back and forward buttons. */
  nav?: ReactNode;
  /** Opens the map that has a pin for this entry, with the pin picked. */
  onFindOnMap?: () => void;
  onAddInside: (type: EntryType) => void;
  onDelete: () => void;
}) {
  const lore = c.lore;
  const parents = lore.entries.filter((e) => e.id !== entry.id && canNest(lore.entries, entry.id, e.id));
  const toFight = (encId: string) => {
    if (!registry) return;
    const s = npcToCombatant(entry, registry);
    let next = c;
    let id = encId;
    if (encId === "new") {
      const made = newEncounter(c, entry.name || t("New fight"));
      next = made.campaign;
      id = made.id;
    }
    next = addEncounterMember(next, id, {
      name: s.name,
      entryId: entry.id,
      ...(s.creatureRef ? { creatureRef: s.creatureRef } : {}),
      ...(s.hpMax !== undefined ? { hpMax: s.hpMax } : {}),
      ...(s.ac !== undefined ? { ac: s.ac } : {}),
    });
    onSave(next);
    toast.success(t("Added {name} to {fight}.", { name: entry.name, fight: next.encounters.find((x) => x.id === id)?.name ?? "" }));
  };
  // Phones: already inside the campaign's card, so no second card around it (it only ate the width).
  return (
    <section className="flex min-w-0 flex-col gap-4 stitched rounded-xl border border-line bg-surface p-4 max-md:border-0 max-md:border-t max-md:rounded-none max-md:bg-transparent max-md:px-0 max-md:pb-0 max-md:after:hidden">
      <div className="flex flex-col gap-1">
        <Breadcrumb
          entries={lore.entries}
          id={entry.id}
          onOpen={onOpen}
          before={nav}
          after={
            onFindOnMap && (
              <Button size="sm" variant="quiet" onClick={onFindOnMap} title={t("Show it on the map")}>
                <MapPin /> {t("On the map")}
              </Button>
            )
          }
        />
        <div className="flex flex-wrap items-start gap-2">
          <input aria-label={t("Name")} className={cx(inputClass, "min-w-[12rem] flex-1 font-serif text-xl font-bold")} value={entry.name} onChange={(e) => updateEntry({ name: e.target.value })} />
          <SelectBox className="w-auto" aria-label={t("Kind of entry")} value={entry.typeId} onValueChange={(typeId) => updateEntry({ typeId })} options={kindOptions(lore.types)} />
          <KindMenu
            types={lore.types}
            title={t("Add inside {name}", { name: entry.name || t("Untitled") })}
            onPick={(typeId) => {
              const ty = lore.types.find((x) => x.id === typeId);
              if (ty) onAddInside(ty);
            }}
          >
            <Button title={t("Add inside {name}", { name: entry.name || t("Untitled") })}>
              <Plus /> {t("Inside")}
            </Button>
          </KindMenu>
          <RevealControl value={entry.reveal} onChange={(r) => r.mode !== "inherit" && updateEntry({ reveal: r })} opts={opts} />
          <Button
            aria-label={t("Delete entry")}
            onClick={async () => {
              const inside = childrenOf(lore.entries, entry.id).length;
              if (
                !(await ask({
                  title: t("Delete {name}?", { name: entry.name || t("this entry") }),
                  body: [
                    t("Its fields, picture and pins are removed. Pins, relations and conditions pointing at it stop working."),
                    inside ? tn(inside, "The {n} entry inside it moves up a level.", "The {n} entries inside it move up a level.") : "",
                  ]
                    .filter(Boolean)
                    .join(" "),
                  action: t("Delete"),
                  danger: true,
                }))
              )
                return;
              onDelete();
            }}
          >
            <Trash2 />
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ColorPicker value={entry.color} onChange={(color) => updateEntry({ color })} fill={entry.colorFill} onFill={(colorFill) => updateEntry({ colorFill })} />
          <TagsInput tags={entry.tags} known={allTags(lore.entries)} onChange={(tags) => updateEntry({ tags })} />
        </div>
        {entry.reveal.mode === "hidden" && (
          <p className="inline-flex items-center gap-1.5 text-xs text-ink-soft">
            <EyeOff className="size-3.5" /> {t("Only you see this entry. Nothing of it is sent to players.")}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-ink-soft">{t("Inside")}</span>
        <SelectBox
          className="w-auto min-w-[10rem]"
          size="sm"
          aria-label={t("Inside")}
          value={entry.parentId ?? ""}
          onValueChange={(v) => updateEntry({ parentId: v || undefined })}
          options={[{ value: "", label: t("Nothing (top level)") }, ...parents.map((e) => ({ value: e.id, label: e.name || t("Untitled") }))]}
        />
        <LanguageInput
          key={`${entry.id}:${entry.language ?? ""}`}
          value={entry.language}
          around={entry.parentId ? languageAt(lore.entries, entry.parentId) : undefined}
          known={[...new Set([...(registry?.all("language").map((l) => l.name) ?? []), ...lore.entries.flatMap((e) => e.language ?? [])])].sort((a, b) => a.localeCompare(b))}
          onChange={(language) => updateEntry({ language })}
        />
        {registry && (
          <>
            <Button
              size="sm"
              onClick={() => {
                onSave(addCombatant(c, npcToCombatant(entry, registry)));
                toast.success(t("Added {name} to the fight.", { name: entry.name }));
              }}
            >
              <Swords /> {t("Add to the fight")}
            </Button>
            <SelectBox
              className="w-auto"
              size="sm"
              aria-label={t("Add to a prepared fight")}
              placeholder={t("Add to a prepared fight…")}
              value=""
              onValueChange={toFight}
              options={[...c.encounters.map((x) => ({ value: x.id, label: x.name })), { value: "new", label: t("A new prepared fight") }]}
            />
            <Button
              size="sm"
              onClick={() => {
                onSave(loreEntryToHandout(c, entry));
                toast.success(t("Made a handout of {name}.", { name: entry.name }));
              }}
            >
              {t("Share as a handout")}
            </Button>
            {onSavePack && <SaveToPack packs={packs} ruleset={c.ruleset} make={() => npcToCreature(entry, registry)} onSavePack={onSavePack} label={t("Save as a creature in my pack")} />}
          </>
        )}
      </div>

      <EntryDates cal={c.worldCalendar} entryId={entry.id} />
      {entry.image ? (
        <div className="flex flex-col gap-2">
          <Picture entry={entry} onOpenMap={onOpenMap} />
          <div className="flex flex-wrap items-center gap-2">
            <ImagePicker label={t("Replace picture")} onPick={(image) => updateEntry({ image })} />
            <Button size="sm" onClick={() => updateEntry({ image: undefined, pins: [] })}>
              <Trash2 /> {t("Remove picture")}
            </Button>
          </div>
        </div>
      ) : (
        <ImagePicker label={t("Add a picture or map")} onPick={(image) => updateEntry({ image })} />
      )}

      <ul className="flex flex-col gap-3">
        {entry.fields.map((f) => (
          <li key={f.id} className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <input
                aria-label={t("Field name")}
                className={cx(inputClass, "h-8 min-w-0 flex-1 text-sm font-semibold max-sm:basis-full")}
                value={f.label}
                onChange={(e) => updateEntry({ fields: entry.fields.map((x) => (x.id === f.id ? { ...x, label: e.target.value } : x)) })}
              />
              <RevealControl inherit value={f.reveal} onChange={(r) => updateEntry({ fields: entry.fields.map((x) => (x.id === f.id ? { ...x, reveal: r } : x)) })} opts={opts} />
              <button
                type="button"
                aria-label={t("Remove field")}
                onClick={() => updateEntry({ fields: entry.fields.filter((x) => x.id !== f.id) })}
                className="grid size-7 place-items-center rounded text-ink-soft hover:bg-sunken"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
            <MentionArea
              rows={2}
              aria-label={f.label}
              className={cx(inputClass, "font-serif")}
              value={f.value}
              onChange={(e) => updateEntry({ fields: entry.fields.map((x) => (x.id === f.id ? { ...x, value: e.target.value } : x)) })}
            />
          </li>
        ))}
      </ul>
      <div>
        <Button size="sm" onClick={() => updateEntry({ fields: [...entry.fields, { id: newId(), label: t("New field"), value: "", reveal: { mode: "inherit" } }] })}>
          <Plus /> {t("Add a field")}
        </Button>
      </div>

      <Contents entries={lore.entries} types={lore.types} id={entry.id} onOpen={onOpen}>
        <KindMenu
          types={lore.types}
          align="start"
          title={t("Add inside {name}", { name: entry.name || t("Untitled") })}
          onPick={(typeId) => {
            const ty = lore.types.find((x) => x.id === typeId);
            if (ty) onAddInside(ty);
          }}
        >
          <button type="button" className="inline-flex items-center gap-1 rounded-full border border-dashed border-line px-2.5 py-0.5 text-sm text-ink-soft hover:border-indigo hover:text-indigo">
            <Plus className="size-3.5" /> {t("Add inside")}
          </button>
        </KindMenu>
      </Contents>

      <RelationsEditor entry={entry} entries={lore.entries} opts={opts} onChange={(links) => updateEntry({ links })} onOpen={onOpen} />

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{t("Your notes")}</span>
        <span className="text-xs text-ink-soft">{t("Only you ever see these.")}</span>
        <MentionArea rows={2} className={inputClass} value={entry.dmNote} onChange={(e) => updateEntry({ dmNote: e.target.value })} />
      </label>
    </section>
  );
}

function ImagePicker({ label, onPick }: { label: string; onPick: (dataUrl: string) => void }) {
  return (
    <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-md border border-line px-3 py-1.5 text-sm font-medium hover:bg-sunken">
      <ImagePlus className="size-4" /> {label}
      <input
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          try {
            onPick(await shrinkImage(f));
          } catch {
            toast.error(t("Couldn't read that picture."));
          }
        }}
      />
    </label>
  );
}

function FlagsPanel({ lore, setLore }: { lore: Lore; setLore: (l: Partial<Lore>) => void }) {
  return (
    <Disclosure
      summary={
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Milestone className="size-4" /> {t("Story milestones")} ({lore.flags.length})
        </span>
      }
    >
      <div className="flex flex-col gap-2">
        <p className="text-xs text-ink-soft">
          {t('Moments you tick off as the story moves on ("Met the Baron"). Entries can be revealed once a milestone is reached. Players never see their names.')}
        </p>
        <ul className="flex flex-col gap-1.5">
          {lore.flags.map((f) => (
            <li key={f.id} className="flex items-center gap-2">
              <Switch checked={f.on} onCheckedChange={(on) => setLore({ flags: lore.flags.map((x) => (x.id === f.id ? { ...x, on } : x)) })} aria-label={f.name} />
              <input
                className={cx(inputClass, "h-8 min-w-0 flex-1 text-sm")}
                aria-label={t("Milestone name")}
                value={f.name}
                onChange={(e) => setLore({ flags: lore.flags.map((x) => (x.id === f.id ? { ...x, name: e.target.value } : x)) })}
              />
              <button
                type="button"
                aria-label={t("Delete milestone")}
                onClick={() => setLore({ flags: lore.flags.filter((x) => x.id !== f.id) })}
                className="grid size-7 place-items-center rounded text-ink-soft hover:bg-sunken"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
        <Button size="sm" className="w-fit" onClick={() => setLore({ flags: [...lore.flags, { id: newId(), name: t("New milestone"), on: false }] })}>
          <Plus /> {t("Add a milestone")}
        </Button>
      </div>
    </Disclosure>
  );
}

function KindsManager({ lore, setLore }: { lore: Lore; setLore: (l: Partial<Lore>) => void }) {
  const update = (id: string, patch: Partial<EntryType>) => setLore({ types: lore.types.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const add = (parentTypeId?: string) =>
    setLore({
      types: [
        ...lore.types,
        {
          id: newId(),
          name: parentTypeId ? t("New sort") : t("New kind"),
          icon: lore.types.find((x) => x.id === parentTypeId)?.icon ?? "bookmark",
          fields: [],
          zoomIn: !!lore.types.find((x) => x.id === parentTypeId)?.zoomIn,
          ...(parentTypeId ? { parentTypeId } : {}),
        },
      ],
    });
  const missing = mergeKinds(lore.types, suggestedKinds()).length - lore.types.length;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-ink-soft">{t("Each kind has an icon and the fields its new entries start with (one per line).")}</p>
      {kindTree(lore.types).map(({ type: ty, depth }) => {
        const used = lore.entries.filter((e) => e.typeId === ty.id).length;
        return (
          <div key={ty.id} className="flex flex-col gap-1.5 rounded-md border border-line p-2" style={{ marginLeft: `${depth * 1.5}rem` }}>
            <div className="flex flex-wrap items-center gap-1.5">
              <SelectBox
                className="w-auto"
                aria-label={t("Icon")}
                value={ty.icon}
                onValueChange={(icon) => update(ty.id, { icon })}
                options={Object.entries(TYPE_ICONS).map(([k, Icon]) => ({ value: k, label: <Icon className="size-4" /> }))}
              />
              <input
                className={cx(inputClass, "h-8 min-w-[8rem] flex-1 text-sm font-semibold")}
                aria-label={t("Kind name")}
                value={ty.name}
                onChange={(e) => update(ty.id, { name: e.target.value })}
              />
              <SelectBox
                className="w-auto min-w-[9rem]"
                size="sm"
                aria-label={t("A sort of")}
                value={ty.parentTypeId ?? ""}
                onValueChange={(v) => update(ty.id, { parentTypeId: v || undefined })}
                options={[
                  { value: "", label: t("Its own kind") },
                  ...lore.types.filter((x) => x.id !== ty.id && canNestKind(lore.types, ty.id, x.id)).map((x) => ({ value: x.id, label: t("A sort of {name}", { name: x.name }) })),
                ]}
              />
              <button
                type="button"
                aria-label={t("Add a sort of {name}", { name: ty.name })}
                title={t("Add a sort of {name}", { name: ty.name })}
                onClick={() => add(ty.id)}
                className="grid size-7 place-items-center rounded text-ink-soft hover:bg-sunken"
              >
                <Plus className="size-4" />
              </button>
              <button
                type="button"
                aria-label={t("Delete kind")}
                disabled={used > 0}
                title={used ? tn(used, "Used by {n} entry", "Used by {n} entries") : undefined}
                onClick={() =>
                  // Its sorts move up to where it was.
                  setLore({ types: lore.types.filter((x) => x.id !== ty.id).map((x) => (x.parentTypeId === ty.id ? { ...x, parentTypeId: ty.parentTypeId } : x)) })
                }
                className="grid size-7 place-items-center rounded text-ink-soft hover:bg-sunken disabled:opacity-40"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
            <textarea
              rows={2}
              className={cx(inputClass, "text-sm")}
              aria-label={t("Starting fields")}
              value={ty.fields.join("\n")}
              onChange={(e) => update(ty.id, { fields: e.target.value.split("\n") })}
            />
            <label className="flex items-center gap-2 text-sm text-ink-soft">
              <input type="checkbox" className="size-4" checked={ty.zoomIn} onChange={(e) => update(ty.id, { zoomIn: e.target.checked })} />
              {t("On maps, show only when zoomed in")}
            </label>
          </div>
        );
      })}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => add()}>
          <Plus /> {t("Add a kind")}
        </Button>
        {missing > 0 && (
          <Button size="sm" onClick={() => setLore({ types: mergeKinds(lore.types, suggestedKinds()) })}>
            <Plus /> {tn(missing, "Add {n} suggested kind", "Add {n} suggested kinds")}
          </Button>
        )}
      </div>
    </div>
  );
}
