/**
 * The campaign's world. The GM writes entries of any type (with their own fields, pictures and map
 * pins) and decides, piece by piece, what players see and when (core/lore.ts). Players see only what's
 * been revealed to their characters. The GM can look at it through any character's eyes.
 */
import { useMemo, useState, type ReactNode } from "react";
import {
  Bookmark,
  Castle,
  Crown,
  Eye,
  EyeOff,
  Flag as FlagIcon,
  Flame,
  Gem,
  ImagePlus,
  Map as MapIcon,
  MapPin,
  Plus,
  ScrollText,
  Shield,
  Ship,
  Skull,
  Sparkles,
  Swords,
  Trash2,
  Trees,
  User,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { newEntry, newId, playerView, starterTypes, type EntryType, type Lore, type LoreEntry, type Pin, type RevealContext } from "../../core/lore";
import { touch, type Campaign } from "../../core/campaign";
import { totalLevel, type Character } from "../../core/character";
import { Switch } from "@/components/ui/switch";
import { Button, cx, Disclosure, inputClass, Note, SelectBox } from "../kit";
import { ask } from "../confirm";
import type { ContentRegistry } from "../../core/registry";
import type { Pack } from "../../core/schema";
import type { StoredPack } from "../../storage/db";
import { addCombatant } from "../../core/campaignTools";
import { creatureToNpc, loreEntryToHandout, npcToCombatant, npcToCreature } from "../../core/bridge";
import { LookupPanel } from "../Lookup";
import { SaveToPack } from "../Bridge";
import { RevealControl, type RevealOptions } from "./RevealControl";
import { shrinkImage } from "../image";
import { t, tn } from "@/i18n";

/** Icons a GM can give an entry type, by name (stored in the type). */
export const TYPE_ICONS: Record<string, LucideIcon> = {
  user: User,
  users: Users,
  "map-pin": MapPin,
  castle: Castle,
  map: MapIcon,
  shield: Shield,
  crown: Crown,
  gem: Gem,
  swords: Swords,
  skull: Skull,
  flame: Flame,
  trees: Trees,
  ship: Ship,
  scroll: ScrollText,
  bookmark: Bookmark,
};
const iconOf = (name: string | undefined) => TYPE_ICONS[name ?? ""] ?? Bookmark;

/** The suggested starting types, in the GM's language. Only a starting point: all editable. */
export function suggestedTypes(): EntryType[] {
  return starterTypes([
    { name: t("People"), icon: "user", fields: [t("Who they are"), t("Where to find them"), t("What they want"), t("Secrets")] },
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

/** A picture with pins. Editable: click to drop a pin. Read-only: pins open their entry. */
function MapCanvas({
  src,
  pins,
  entries,
  editing,
  selected,
  onAdd,
  onSelect,
  onOpen,
}: {
  src: string;
  pins: Pin[];
  entries: LoreEntry[];
  editing?: boolean;
  selected?: string;
  onAdd?: (x: number, y: number) => void;
  onSelect?: (id: string) => void;
  onOpen?: (entryId: string) => void;
}) {
  return (
    <div className="relative overflow-hidden rounded-lg border border-line bg-sunken">
      {/* biome-ignore lint/a11y: placing a pin where the map is clicked is a pointer gesture by nature */}
      <img
        src={src}
        alt=""
        className={cx("block h-auto w-full select-none", editing && "cursor-crosshair")}
        draggable={false}
        onClick={(e) => {
          if (!editing || !onAdd) return;
          const r = e.currentTarget.getBoundingClientRect();
          onAdd(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100);
        }}
      />
      {pins.map((p) => {
        const target = p.entryId ? entries.find((e) => e.id === p.entryId) : undefined;
        return (
          <button
            key={p.id}
            type="button"
            style={{ left: `${p.x}%`, top: `${p.y}%` }}
            title={p.label || target?.name}
            onClick={(e) => {
              e.stopPropagation();
              if (editing) onSelect?.(p.id);
              else if (target) onOpen?.(target.id);
            }}
            className={cx("group absolute -translate-x-1/2 -translate-y-full", !editing && !target && "cursor-default")}
          >
            <MapPin className={cx("size-7 drop-shadow", p.id === selected ? "fill-gold text-ink" : "fill-indigo text-on-indigo")} />
            {(p.label || target?.name) && (
              <span className="absolute top-full left-1/2 mt-0.5 -translate-x-1/2 rounded bg-surface/90 px-1.5 text-xs font-medium whitespace-nowrap text-ink shadow-xs">
                {p.label || target?.name}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ---------- reading (players, and the GM's preview) ----------

export function WorldReader({ lore, description, empty }: { lore: Lore; description?: string; empty?: ReactNode }) {
  const [typeId, setTypeId] = useState<string>("all");
  const [open, setOpen] = useState<string | null>(null);
  const shown = lore.entries.filter((e) => typeId === "all" || e.typeId === typeId);
  const entry = lore.entries.find((e) => e.id === open) ?? shown[0];
  return (
    <div className="flex flex-col gap-4">
      {description?.trim() && <p className="max-w-[72ch] font-serif text-[1.05rem] whitespace-pre-line">{description}</p>}
      {lore.entries.length === 0 ? (
        (empty ?? <p className="text-ink-soft">{t("Nothing has been revealed yet.")}</p>)
      ) : (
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
                  className={cx("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm", typeId === ty.id ? "border-indigo bg-indigo text-on-indigo" : "border-line hover:bg-sunken")}
                >
                  {Icon && <Icon className="size-3.5" />} {ty.name}
                </button>
              );
            })}
          </div>
          <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
            <ul className="flex flex-col gap-1">
              {shown.map((e) => {
                const Icon = iconOf(lore.types.find((ty) => ty.id === e.typeId)?.icon);
                return (
                  <li key={e.id}>
                    <button
                      type="button"
                      onClick={() => setOpen(e.id)}
                      aria-current={entry?.id === e.id ? "true" : undefined}
                      className={cx(
                        "flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left",
                        entry?.id === e.id ? "border-indigo bg-indigo-wash" : "border-line bg-surface hover:bg-sunken",
                      )}
                    >
                      <Icon className="size-4 shrink-0 text-ink-soft" /> <span className="truncate font-medium">{e.name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {entry && (
              <article className="flex min-w-0 flex-col gap-3 stitched rounded-xl border border-line bg-surface p-4">
                <h4 className="font-serif text-2xl font-bold">{entry.name}</h4>
                {entry.image && <MapCanvas src={entry.image} pins={entry.pins} entries={lore.entries} onOpen={(id) => setOpen(id)} />}
                <dl className="flex flex-col gap-3">
                  {entry.fields.map((f) => (
                    <div key={f.id}>
                      <dt className="font-serif text-sm font-bold text-ink-soft">{f.label}</dt>
                      <dd className="font-serif text-[1.02rem] whitespace-pre-line">{f.value}</dd>
                    </div>
                  ))}
                </dl>
              </article>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ---------- writing (the GM) ----------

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
  const [selected, setSelected] = useState<string | null>(lore.entries[0]?.id ?? null);
  const [typeFilter, setTypeFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [previewAs, setPreviewAs] = useState("dm");
  const [pinMode, setPinMode] = useState(false);
  const [pinSel, setPinSel] = useState<string | undefined>();
  const entry = lore.entries.find((e) => e.id === selected);
  const opts: RevealOptions = useMemo(
    () => ({ characters: party.map((p) => ({ id: p.id, name: p.name })), flags: lore.flags, roles: c.roles, entries: lore.entries.filter((e) => e.id !== selected) }),
    [party, lore, c.roles, selected],
  );
  const updateEntry = (id: string, patch: Partial<LoreEntry>) => setLore({ entries: lore.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)) });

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

  if (previewAs !== "dm") {
    const ch = party.find((p) => p.id === previewAs);
    const view = playerView(lore, revealContext(c, ch ? [ch] : []));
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
        <WorldReader lore={view} description={c.description} />
      </div>
    );
  }

  const shown = lore.entries.filter((e) => (typeFilter === "all" || e.typeId === typeFilter) && (!query.trim() || e.name.toLowerCase().includes(query.trim().toLowerCase())));
  const addEntry = (type: EntryType) => {
    const e = newEntry(type, t("New {type}", { type: type.name.toLowerCase() }));
    setLore({ entries: [...lore.entries, e] });
    setSelected(e.id);
  };

  return (
    <div className="flex flex-col gap-4">
      {registry && (
        <Disclosure summary={<span className="text-sm font-medium text-indigo">{t("Add an NPC or monster from the compendium")}</span>}>
          <LookupPanel
            registry={registry}
            kinds={["creature"]}
            actionsFor={(e) => [
              {
                label: t("Add to the world"),
                run: () => {
                  const r = creatureToNpc(c, e as never);
                  onSave(r.campaign);
                  setSelected(r.entryId);
                  toast.success(t("Added {name} to the world of {campaign}.", { name: e.name, campaign: c.name }));
                },
              },
            ]}
          />
        </Disclosure>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-ink-soft">{t("See it as:")}</span>
        <SelectBox
          className="w-auto"
          aria-label={t("See the world as")}
          value={previewAs}
          onValueChange={setPreviewAs}
          options={[{ value: "dm", label: t("You (everything)") }, ...party.map((p) => ({ value: p.id, label: p.name }))]}
        />
        {!party.length && <span className="text-xs text-ink-soft">{t("Add characters to the party to preview what they see.")}</span>}
      </div>

      <div className="grid gap-4 lg:grid-cols-[17rem_1fr]">
        <aside className="flex flex-col gap-3">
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
          <input className={inputClass} aria-label={t("Search entries")} placeholder={t("Search entries…")} value={query} onChange={(e) => setQuery(e.target.value)} />
          <SelectBox
            aria-label={t("New entry")}
            placeholder={t("+ New entry…")}
            value=""
            onValueChange={(id) => {
              const ty = lore.types.find((x) => x.id === id);
              if (ty) addEntry(ty);
            }}
            options={lore.types.map((ty) => ({ value: ty.id, label: ty.name }))}
          />
          <ul className="flex max-h-[28rem] flex-col gap-1 overflow-y-auto">
            {shown.map((e) => {
              const Icon = iconOf(lore.types.find((ty) => ty.id === e.typeId)?.icon);
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(e.id);
                      setPinSel(undefined);
                      setPinMode(false);
                    }}
                    aria-current={e.id === selected ? "true" : undefined}
                    className={cx(
                      "flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left",
                      e.id === selected ? "border-indigo bg-indigo-wash" : "border-line bg-surface hover:bg-sunken",
                    )}
                  >
                    <Icon className="size-4 shrink-0 text-ink-soft" />
                    <span className="min-w-0 flex-1 truncate font-medium">{e.name || t("Untitled")}</span>
                    {e.reveal.mode === "hidden" ? (
                      <EyeOff className="size-3.5 text-ink-soft" aria-label={t("Hidden")} />
                    ) : e.reveal.mode === "everyone" ? (
                      <Eye className="size-3.5 text-indigo" aria-label={t("Revealed")} />
                    ) : (
                      <Sparkles className="size-3.5 text-gold" aria-label={t("Revealed for some")} />
                    )}
                  </button>
                </li>
              );
            })}
            {!shown.length && <li className="text-sm text-ink-soft">{t("No entries here yet.")}</li>}
          </ul>
          <FlagsPanel lore={lore} setLore={setLore} />
          <TypesPanel lore={lore} setLore={setLore} />
        </aside>

        {entry ? (
          <section className="flex min-w-0 flex-col gap-4 stitched rounded-xl border border-line bg-surface p-4">
            <div className="flex flex-wrap items-start gap-2">
              <input
                aria-label={t("Name")}
                className={cx(inputClass, "min-w-[12rem] flex-1 font-serif text-xl font-bold")}
                value={entry.name}
                onChange={(e) => updateEntry(entry.id, { name: e.target.value })}
              />
              <SelectBox
                className="w-auto"
                aria-label={t("Kind of entry")}
                value={entry.typeId}
                onValueChange={(typeId) => updateEntry(entry.id, { typeId })}
                options={lore.types.map((ty) => ({ value: ty.id, label: ty.name }))}
              />
              <RevealControl value={entry.reveal} onChange={(r) => r.mode !== "inherit" && updateEntry(entry.id, { reveal: r })} opts={opts} />
              <Button
                aria-label={t("Delete entry")}
                onClick={async () => {
                  if (
                    !(await ask({
                      title: t("Delete {name}?", { name: entry.name || t("this entry") }),
                      body: t("Its fields, picture and pins are removed. Pins and conditions pointing at it stop working."),
                      action: t("Delete"),
                      danger: true,
                    }))
                  )
                    return;
                  setLore({ entries: lore.entries.filter((e) => e.id !== entry.id) });
                  setSelected(null);
                }}
              >
                <Trash2 />
              </Button>
            </div>

            {registry && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    onSave(addCombatant(c, npcToCombatant(entry, registry)));
                    toast.success(t("Added {name} to the fight.", { name: entry.name }));
                  }}
                >
                  {t("Add to the fight")}
                </Button>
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
              </div>
            )}

            <div className="flex flex-col gap-2">
              {entry.image ? (
                <>
                  <MapCanvas
                    src={entry.image}
                    pins={entry.pins}
                    entries={lore.entries}
                    editing={pinMode}
                    selected={pinSel}
                    onSelect={setPinSel}
                    onAdd={(x, y) => {
                      const p: Pin = { id: newId(), x, y, label: "", reveal: { mode: "inherit" } };
                      updateEntry(entry.id, { pins: [...entry.pins, p] });
                      setPinSel(p.id);
                    }}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-2 text-sm">
                      <Switch checked={pinMode} onCheckedChange={setPinMode} /> {t("Place pins (click on the picture)")}
                    </label>
                    <ImagePicker label={t("Replace picture")} onPick={(image) => updateEntry(entry.id, { image })} />
                    <Button size="sm" onClick={() => updateEntry(entry.id, { image: undefined, pins: [] })}>
                      <Trash2 /> {t("Remove picture")}
                    </Button>
                  </div>
                  {entry.pins.length > 0 && (
                    <ul className="flex flex-col gap-1.5">
                      {entry.pins.map((p) => (
                        <li key={p.id} className={cx("flex flex-wrap items-center gap-2 rounded-md border px-2 py-1.5", p.id === pinSel ? "border-gold" : "border-line")}>
                          <MapPin className="size-4 text-indigo" />
                          <input
                            className={cx(inputClass, "w-40")}
                            aria-label={t("Pin label")}
                            placeholder={t("Label")}
                            value={p.label}
                            onChange={(e) => updateEntry(entry.id, { pins: entry.pins.map((x) => (x.id === p.id ? { ...x, label: e.target.value } : x)) })}
                          />
                          <SelectBox
                            className="w-auto min-w-[9rem]"
                            aria-label={t("Opens entry")}
                            placeholder={t("Opens entry…")}
                            value={p.entryId ?? ""}
                            onValueChange={(v) => updateEntry(entry.id, { pins: entry.pins.map((x) => (x.id === p.id ? { ...x, entryId: v || undefined } : x)) })}
                            options={[{ value: "", label: t("Nothing") }, ...lore.entries.filter((e) => e.id !== entry.id).map((e) => ({ value: e.id, label: e.name || t("Untitled") }))]}
                          />
                          <RevealControl
                            compact
                            inherit
                            value={p.reveal}
                            onChange={(r) => updateEntry(entry.id, { pins: entry.pins.map((x) => (x.id === p.id ? { ...x, reveal: r } : x)) })}
                            opts={opts}
                          />
                          <button
                            type="button"
                            aria-label={t("Remove pin")}
                            onClick={() => updateEntry(entry.id, { pins: entry.pins.filter((x) => x.id !== p.id) })}
                            className="grid size-7 place-items-center rounded text-ink-soft hover:bg-sunken"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <ImagePicker label={t("Add a picture or map")} onPick={(image) => updateEntry(entry.id, { image })} />
              )}
            </div>

            <ul className="flex flex-col gap-3">
              {entry.fields.map((f) => (
                <li key={f.id} className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <input
                      aria-label={t("Field name")}
                      className={cx(inputClass, "h-8 min-w-0 flex-1 text-sm font-semibold")}
                      value={f.label}
                      onChange={(e) => updateEntry(entry.id, { fields: entry.fields.map((x) => (x.id === f.id ? { ...x, label: e.target.value } : x)) })}
                    />
                    <RevealControl inherit value={f.reveal} onChange={(r) => updateEntry(entry.id, { fields: entry.fields.map((x) => (x.id === f.id ? { ...x, reveal: r } : x)) })} opts={opts} />
                    <button
                      type="button"
                      aria-label={t("Remove field")}
                      onClick={() => updateEntry(entry.id, { fields: entry.fields.filter((x) => x.id !== f.id) })}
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
                    onChange={(e) => updateEntry(entry.id, { fields: entry.fields.map((x) => (x.id === f.id ? { ...x, value: e.target.value } : x)) })}
                  />
                </li>
              ))}
            </ul>
            <div>
              <Button size="sm" onClick={() => updateEntry(entry.id, { fields: [...entry.fields, { id: newId(), label: t("New field"), value: "", reveal: { mode: "inherit" } }] })}>
                <Plus /> {t("Add a field")}
              </Button>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium">{t("Your notes")}</span>
              <span className="text-xs text-ink-soft">{t("Only you ever see these.")}</span>
              <textarea rows={2} className={inputClass} value={entry.dmNote} onChange={(e) => updateEntry(entry.id, { dmNote: e.target.value })} />
            </label>
          </section>
        ) : (
          <p className="text-ink-soft">{t("Pick an entry on the left, or make a new one.")}</p>
        )}
      </div>
    </div>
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
