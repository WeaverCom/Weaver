/**
 * The campaign's world. The GM writes entries of any type (with their own fields, pictures and map
 * pins), puts them inside each other (a tavern in a city in a region), relates them, and decides, piece
 * by piece, what players see and when (core/lore.ts). Three ways to look at it: the entries as a tree,
 * the maps, and the web of relations. Players see only what's been revealed to their characters; the GM
 * can look through any character's eyes.
 */
import { useMemo, useState, type ReactNode } from "react";
import { BookOpen, ChevronRight, Eye, EyeOff, Flag as FlagIcon, ImagePlus, Map as MapIcon, Network, Plus, Sparkles, Swords, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { ancestors, canNest, childrenOf, newEntry, newId, playerView, removeEntry, starterTypes, type EntryType, type Lore, type LoreEntry, type RevealContext } from "../../core/lore";
import { sharedCombat, touch, type Campaign, type Combat } from "../../core/campaign";
import { totalLevel, type Character } from "../../core/character";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button, cx, Disclosure, inputClass, Note, SelectBox, Tabs } from "../kit";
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
import { RelationsEditor, RelationsList } from "./Relations";
import { iconOf, TYPE_ICONS } from "./icons";
import { shrinkImage } from "../image";
import { t, tn } from "@/i18n";

/** The suggested starting types, in the GM's language. Only a starting point: all editable. */
export function suggestedTypes(): EntryType[] {
  return starterTypes([
    { name: t("People"), icon: "user", fields: [t("Who they are"), t("Where to find them"), t("What they want"), t("Secrets")] },
    { name: t("Regions"), icon: "mountain", fields: [t("Description"), t("Secrets")] },
    { name: t("Places"), icon: "castle", fields: [t("Description"), t("Who's there"), t("Secrets")] },
    { name: t("Factions"), icon: "shield", fields: [t("Goals"), t("Leaders"), t("Secrets")] },
    { name: t("Items"), icon: "gem", fields: [t("Description"), t("What it does")] },
    { name: t("Maps"), icon: "map", fields: [t("Notes")] },
    { name: t("Notes"), icon: "scroll", fields: [t("Text")] },
  ]);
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
function Breadcrumb({ entries, id, onOpen }: { entries: LoreEntry[]; id: string; onOpen: (id: string) => void }) {
  const up = ancestors(entries, id);
  if (!up.length) return null;
  return (
    <nav aria-label={t("Inside")} className="flex flex-wrap items-center gap-1 text-sm text-ink-soft">
      {up.map((e, i) => (
        <span key={e.id} className="inline-flex items-center gap-1">
          {i > 0 && <ChevronRight className="size-3.5" />}
          <button type="button" className="text-indigo hover:underline" onClick={() => onOpen(e.id)}>
            {e.name || t("Untitled")}
          </button>
        </span>
      ))}
      <ChevronRight className="size-3.5" />
    </nav>
  );
}

/** What's inside an entry, as links. */
function Contents({ entries, types, id, onOpen, children }: { entries: LoreEntry[]; types: EntryType[]; id: string; onOpen: (id: string) => void; children?: ReactNode }) {
  const kids = childrenOf(entries, id).filter((k) => k.id !== id);
  if (!kids.length && !children) return null;
  return (
    <section className="flex flex-col gap-1.5">
      <h5 className="font-serif text-sm font-bold text-ink-soft">{t("Inside it")}</h5>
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

export function WorldReader({
  lore,
  description,
  empty,
  party = [],
  combat,
  showingId,
}: {
  lore: Lore;
  description?: string;
  empty?: ReactNode;
  party?: { id: string; name: string }[];
  /** The fight, for tokens on its map. */
  combat?: Combat;
  showingId?: string;
}) {
  const [mode, setMode] = useState<WorldMode>("entries");
  const [typeId, setTypeId] = useState<string>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [mapStart, setMapStart] = useState<string | undefined>();
  const shown = lore.entries.filter((e) => typeId === "all" || e.typeId === typeId);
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
    <div className="flex flex-col gap-4">
      {description?.trim() && <p className="max-w-[72ch] font-serif text-[1.05rem] whitespace-pre-line">{description}</p>}
      {lore.entries.length === 0 ? (
        (empty ?? <p className="text-ink-soft">{t("Nothing has been revealed yet.")}</p>)
      ) : (
        <>
          <Tabs label={t("World view")} value={mode} onChange={setMode} options={modeTabs()} className="w-fit" />
          {mode === "map" && <MapView key={mapStart} entries={lore.entries} party={party} startId={mapStart} onOpenEntry={openEntry} combat={combat} showingId={showingId} />}
          {mode === "graph" && (
            <RelationGraph
              entries={lore.entries}
              types={lore.types}
              selected={entry?.id}
              onSelect={setOpen}
              side={
                entry && (
                  <>
                    <p className="font-serif text-xl font-bold">{entry.name}</p>
                    <RelationsList entry={entry} entries={lore.entries} onOpen={setOpen} />
                    <Button size="sm" className="w-fit" onClick={() => openEntry(entry.id)}>
                      {t("Open entry")}
                    </Button>
                  </>
                )
              }
            />
          )}
          {mode === "entries" && (
            <>
              <div className="flex flex-wrap gap-1.5">
                {[{ id: "all", name: t("Everything"), icon: "" }, ...lore.types].map((ty) => {
                  const Icon = ty.icon ? iconOf(ty.icon) : null;
                  return (
                    <button
                      key={ty.id}
                      type="button"
                      aria-pressed={typeId === ty.id}
                      onClick={() => setTypeId(ty.id)}
                      className={cx(
                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm",
                        typeId === ty.id ? "border-indigo bg-indigo text-on-indigo" : "border-line hover:bg-sunken",
                      )}
                    >
                      {Icon && <Icon className="size-3.5" />} {ty.name}
                    </button>
                  );
                })}
              </div>
              <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
                <EntryTree
                  className="max-h-[min(60dvh,36rem)] overflow-y-auto"
                  entries={lore.entries}
                  types={lore.types}
                  selected={entry?.id}
                  onSelect={setOpen}
                  matches={typeId === "all" ? undefined : shown}
                />
                {entry && (
                  <article className="flex min-w-0 flex-col gap-3 stitched rounded-xl border border-line bg-surface p-4">
                    <Breadcrumb entries={lore.entries} id={entry.id} onOpen={setOpen} />
                    <h4 className="font-serif text-2xl font-bold">{entry.name}</h4>
                    {entry.image && <Picture entry={entry} onOpenMap={() => openMap(entry.id)} />}
                    <dl className="flex flex-col gap-3">
                      {entry.fields.map((f) => (
                        <div key={f.id}>
                          <dt className="font-serif text-sm font-bold text-ink-soft">{f.label}</dt>
                          <dd className="font-serif text-[1.02rem] whitespace-pre-line">{f.value}</dd>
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
  );
}

// ---------- writing (the GM) ----------

type Visibility = "all" | "hidden" | "shown";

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
  const [mode, setMode] = useState<WorldMode>("entries");
  const [selected, setSelected] = useState<string | null>(lore.entries[0]?.id ?? null);
  const [typeFilter, setTypeFilter] = useState("all");
  const [visibility, setVisibility] = useState<Visibility>("all");
  const [query, setQuery] = useState("");
  const [previewAs, setPreviewAs] = useState("dm");
  const [mapStart, setMapStart] = useState<string | undefined>();
  const [fromCompendium, setFromCompendium] = useState(false);
  const entry = lore.entries.find((e) => e.id === selected);
  const people = useMemo(() => party.map((p) => ({ id: p.id, name: p.name })), [party]);
  const opts: RevealOptions = useMemo(() => ({ characters: people, flags: lore.flags, roles: c.roles, entries: lore.entries.filter((e) => e.id !== selected) }), [people, lore, c.roles, selected]);
  const updateEntry = (id: string, patch: Partial<LoreEntry>) => setLore({ entries: lore.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  const openEntry = (id: string) => {
    setSelected(id);
    setMode("entries");
    setQuery("");
    setTypeFilter("all");
    setVisibility("all");
  };
  const openMap = (id: string) => {
    setMapStart(id);
    setMode("map");
  };

  if (!lore.types.length)
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-dashed border-line p-5">
        <h4 className="font-serif text-xl font-bold">{t("Build your world")}</h4>
        <p className="max-w-[68ch] text-ink-soft">
          {t(
            "Write down the people, places, factions and maps of your campaign, and reveal each piece to your players when the story gets there. Start with some suggested kinds of entry; you can rename, change or delete every one of them.",
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => setLore({ types: suggestedTypes() })}>
            <Sparkles /> {t("Start with suggested types")}
          </Button>
          <Button onClick={() => setLore({ types: starterTypes([{ name: t("Entries"), icon: "bookmark", fields: [] }]) })}>{t("Start from scratch")}</Button>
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
        <WorldReader lore={view} description={c.description} party={people} combat={c.combat ? sharedCombat(c.combat) : undefined} showingId={c.showing?.entryId} />
      </div>
    );
  }

  const q = query.trim().toLowerCase();
  const filtering = typeFilter !== "all" || visibility !== "all" || !!q;
  const matches = lore.entries.filter(
    (e) =>
      (typeFilter === "all" || e.typeId === typeFilter) &&
      (visibility === "all" || (visibility === "hidden" ? e.reveal.mode === "hidden" : e.reveal.mode !== "hidden")) &&
      (!q || e.name.toLowerCase().includes(q)),
  );
  const hiddenCount = lore.entries.filter((e) => e.reveal.mode === "hidden").length;
  const addEntry = (type: EntryType, parentId?: string, patch: Partial<LoreEntry> = {}) => {
    const e = { ...newEntry(type, t("New {type}", { type: type.name.toLowerCase() })), ...(parentId ? { parentId } : {}), ...patch };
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
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs label={t("World view")} value={mode} onChange={setMode} options={modeTabs()} className="w-fit" />
        <span className="flex-1" />
        <button
          type="button"
          aria-pressed={c.veiled}
          aria-label={t("Hide everything from players")}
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
      </div>
      {c.veiled && (
        <Note tone="warn">
          <span className="inline-flex items-center gap-2">
            <EyeOff className="size-4" /> {t("Players see nothing of the world or of your handouts right now.")}
          </span>
        </Note>
      )}

      {mode === "map" && (
        <MapView
          key={mapStart}
          entries={lore.entries}
          party={people}
          startId={mapStart}
          opts={{ ...opts, entries: lore.entries }}
          onChangeEntry={updateEntry}
          onOpenEntry={openEntry}
          newMap={newMap}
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
          entries={lore.entries}
          types={lore.types}
          selected={entry?.id}
          onSelect={setSelected}
          side={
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
          }
        />
      )}

      {mode === "entries" && (
        <div className="grid gap-4 lg:grid-cols-[17rem_1fr]">
          <aside className="flex flex-col gap-2.5">
            <div className="flex flex-wrap gap-1.5">
              {[{ id: "all", name: t("All"), icon: "" }, ...lore.types].map((ty) => (
                <button
                  key={ty.id}
                  type="button"
                  aria-pressed={typeFilter === ty.id}
                  onClick={() => setTypeFilter(ty.id)}
                  className={cx("rounded-full border px-2.5 py-0.5 text-sm", typeFilter === ty.id ? "border-indigo bg-indigo text-on-indigo" : "border-line hover:bg-sunken")}
                >
                  {ty.name}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input className={inputClass} aria-label={t("Search entries")} placeholder={t("Search entries…")} value={query} onChange={(e) => setQuery(e.target.value)} />
              <SelectBox
                className="w-auto"
                aria-label={t("Show")}
                value={visibility}
                onValueChange={(v) => setVisibility(v as Visibility)}
                options={[
                  { value: "all", label: t("All") },
                  { value: "hidden", label: t("Hidden ({n})", { n: hiddenCount }) },
                  { value: "shown", label: t("Shown to players") },
                ]}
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
                options={lore.types.map((ty) => ({ value: ty.id, label: ty.name }))}
              />
              {registry && (
                <Button className="shrink-0 px-2.5" aria-label={t("From the compendium")} title={t("Add an NPC or monster from the compendium")} onClick={() => setFromCompendium(true)}>
                  <BookOpen />
                </Button>
              )}
            </div>
            <EntryTree
              className="max-h-[min(50dvh,30rem)] overflow-y-auto"
              entries={lore.entries}
              types={lore.types}
              selected={selected ?? undefined}
              onSelect={setSelected}
              matches={filtering ? matches : undefined}
              badge={(e) =>
                e.reveal.mode === "hidden" ? (
                  <EyeOff className="size-3.5 shrink-0 text-ink-soft" aria-label={t("Hidden")} />
                ) : e.reveal.mode === "everyone" ? (
                  <Eye className="size-3.5 shrink-0 text-indigo" aria-label={t("Revealed")} />
                ) : (
                  <Sparkles className="size-3.5 shrink-0 text-gold" aria-label={t("Revealed for some")} />
                )
              }
            />
            <FlagsPanel lore={lore} setLore={setLore} />
            <TypesPanel lore={lore} setLore={setLore} />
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
  return (
    <section className="flex min-w-0 flex-col gap-4 stitched rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-col gap-1">
        <Breadcrumb entries={lore.entries} id={entry.id} onOpen={onOpen} />
        <div className="flex flex-wrap items-start gap-2">
          <input aria-label={t("Name")} className={cx(inputClass, "min-w-[12rem] flex-1 font-serif text-xl font-bold")} value={entry.name} onChange={(e) => updateEntry({ name: e.target.value })} />
          <SelectBox
            className="w-auto"
            aria-label={t("Kind of entry")}
            value={entry.typeId}
            onValueChange={(typeId) => updateEntry({ typeId })}
            options={lore.types.map((ty) => ({ value: ty.id, label: ty.name }))}
          />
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
            <div className="flex items-center gap-2">
              <input
                aria-label={t("Field name")}
                className={cx(inputClass, "h-8 min-w-0 flex-1 text-sm font-semibold")}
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
            <textarea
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
        <SelectBox
          className="w-auto"
          size="sm"
          aria-label={t("Add inside")}
          placeholder={t("+ Add inside…")}
          value=""
          onValueChange={(id) => {
            const ty = lore.types.find((x) => x.id === id);
            if (ty) onAddInside(ty);
          }}
          options={lore.types.map((ty) => ({ value: ty.id, label: ty.name }))}
        />
      </Contents>

      <RelationsEditor entry={entry} entries={lore.entries} opts={opts} onChange={(links) => updateEntry({ links })} onOpen={onOpen} />

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{t("Your notes")}</span>
        <span className="text-xs text-ink-soft">{t("Only you ever see these.")}</span>
        <textarea rows={2} className={inputClass} value={entry.dmNote} onChange={(e) => updateEntry({ dmNote: e.target.value })} />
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
          <FlagIcon className="size-4" /> {t("Story flags")} ({lore.flags.length})
        </span>
      }
    >
      <div className="flex flex-col gap-2">
        <p className="text-xs text-ink-soft">{t('Switches you flip as the story moves on ("Met the Baron"). Entries can be revealed when a flag is on. Players never see their names.')}</p>
        <ul className="flex flex-col gap-1.5">
          {lore.flags.map((f) => (
            <li key={f.id} className="flex items-center gap-2">
              <Switch checked={f.on} onCheckedChange={(on) => setLore({ flags: lore.flags.map((x) => (x.id === f.id ? { ...x, on } : x)) })} aria-label={f.name} />
              <input
                className={cx(inputClass, "h-8 min-w-0 flex-1 text-sm")}
                aria-label={t("Flag name")}
                value={f.name}
                onChange={(e) => setLore({ flags: lore.flags.map((x) => (x.id === f.id ? { ...x, name: e.target.value } : x)) })}
              />
              <button
                type="button"
                aria-label={t("Delete flag")}
                onClick={() => setLore({ flags: lore.flags.filter((x) => x.id !== f.id) })}
                className="grid size-7 place-items-center rounded text-ink-soft hover:bg-sunken"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
        <Button size="sm" className="w-fit" onClick={() => setLore({ flags: [...lore.flags, { id: newId(), name: t("New flag"), on: false }] })}>
          <Plus /> {t("Add a flag")}
        </Button>
      </div>
    </Disclosure>
  );
}

function TypesPanel({ lore, setLore }: { lore: Lore; setLore: (l: Partial<Lore>) => void }) {
  const update = (id: string, patch: Partial<EntryType>) => setLore({ types: lore.types.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  return (
    <Disclosure
      summary={
        <span className="font-medium">
          {t("Kinds of entry")} ({lore.types.length})
        </span>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-xs text-ink-soft">{t("Each kind has an icon and the fields its new entries start with (one per line).")}</p>
        {lore.types.map((ty) => {
          const used = lore.entries.filter((e) => e.typeId === ty.id).length;
          return (
            <div key={ty.id} className="flex flex-col gap-1.5 rounded-md border border-line p-2">
              <div className="flex items-center gap-1.5">
                <SelectBox
                  className="w-auto"
                  aria-label={t("Icon")}
                  value={ty.icon}
                  onValueChange={(icon) => update(ty.id, { icon })}
                  options={Object.entries(TYPE_ICONS).map(([k, Icon]) => ({ value: k, label: <Icon className="size-4" /> }))}
                />
                <input className={cx(inputClass, "h-8 min-w-0 flex-1 text-sm font-semibold")} aria-label={t("Kind name")} value={ty.name} onChange={(e) => update(ty.id, { name: e.target.value })} />
                <button
                  type="button"
                  aria-label={t("Delete kind")}
                  disabled={used > 0}
                  title={used ? tn(used, "Used by {n} entry", "Used by {n} entries") : undefined}
                  onClick={() => setLore({ types: lore.types.filter((x) => x.id !== ty.id) })}
                  className="grid size-7 place-items-center rounded text-ink-soft hover:bg-sunken disabled:opacity-40"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
              <textarea
                rows={3}
                className={cx(inputClass, "text-sm")}
                aria-label={t("Starting fields")}
                value={ty.fields.join("\n")}
                onChange={(e) => update(ty.id, { fields: e.target.value.split("\n") })}
              />
            </div>
          );
        })}
        <Button size="sm" className="w-fit" onClick={() => setLore({ types: [...lore.types, { id: newId(), name: t("New kind"), icon: "bookmark", fields: [] }] })}>
          <Plus /> {t("Add a kind")}
        </Button>
      </div>
    </Disclosure>
  );
}
