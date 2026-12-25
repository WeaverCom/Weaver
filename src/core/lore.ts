/**
 * The campaign's world: entries the GM writes (people, places, factions, maps, anything), each made of
 * fields, all revealed to players only when the GM decides. Nothing here knows "NPC" or "city": entry
 * types, their starting fields, character roles and story flags are all the GM's own data.
 *
 * Reveal rules (an entry, each of its fields, each map pin):
 * - hidden:      only the GM sees it. It never leaves the GM's device.
 * - everyone:    every player.
 * - characters:  only the players of these characters.
 * - when:        once every condition holds: a story flag is on, a character has a role value or a
 *                level, the campaign reached a session, another entry is revealed.
 * Fields, pins and relations can also "inherit" the entry's rule.
 *
 * Entries can sit inside other entries (a district inside a city inside a region), and be related to
 * each other with the GM's own words ("works for", "allied with"). Maps are entries with a picture:
 * their pins point at entries, mark where party members are, or are free markers.
 *
 * Players' apps work out what applies to them from the shared campaign. Entries kept for some
 * characters or behind conditions travel in the shared campaign (encrypted, but readable by anyone in
 * the group who digs into the data), so true secrets stay "hidden" until the moment they're revealed.
 */
import { z } from "zod";
import { isSafeImageUrl } from "./packSecurity";
import { type Condition, FieldReveal, PIN_TONES, Reveal } from "./reveal";
import { MapData } from "./mapData";

export { Condition, FieldReveal, PIN_TONES, Reveal } from "./reveal";
export type { PinTone } from "./reveal";

export const LoreField = z.object({
  id: z.string(),
  label: z.string().max(120),
  value: z.string().max(20000).default(""),
  reveal: FieldReveal.default({ mode: "inherit" }),
});
export type LoreField = z.infer<typeof LoreField>;

export const Pin = z.object({
  id: z.string(),
  /** Position on the picture, 0–100 % from the left / top. */
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  label: z.string().max(120).default(""),
  /** The entry this pin points to, if any. */
  entryId: z.string().optional(),
  /** A party member's token: where they are. */
  characterId: z.string().optional(),
  /** A free marker's look: an icon name from the GM's list, and a colour. */
  icon: z.string().max(40).optional(),
  tone: z.enum(PIN_TONES).optional(),
  /** Locked in place: the GM can't move it by accident (it can still be picked and edited). */
  locked: z.boolean().optional(),
  reveal: FieldReveal.default({ mode: "inherit" }),
});
export type Pin = z.infer<typeof Pin>;

/** A link from one entry to another, in the GM's words ("works for", "allied with"). */
export const Relation = z.object({
  id: z.string(),
  to: z.string(),
  label: z.string().max(120).default(""),
  reveal: FieldReveal.default({ mode: "inherit" }),
});
export type Relation = z.infer<typeof Relation>;

export const LoreEntry = z.object({
  id: z.string(),
  typeId: z.string(),
  name: z.string().max(200),
  /** A portrait, a map, a handout: a data URL, already shrunk to share well. */
  image: z.string().max(3_000_000).refine(isSafeImageUrl, "must be a picture (PNG, JPEG, WebP or GIF) embedded as a data URL").optional(),
  fields: z.array(LoreField).default([]),
  /** Places on the image (maps). */
  pins: z.array(Pin).default([]),
  /** The entry this one sits inside (a tavern in a city, a city in a region). */
  parentId: z.string().optional(),
  /** Links to other entries. */
  links: z.array(Relation).default([]),
  /** A colour to tell it apart: one of the palette's tones, or any "#rrggbb". */
  color: z.union([z.enum(PIN_TONES), z.string().regex(/^#[0-9a-fA-F]{6}$/)]).optional(),
  /** Fill its button with the colour, instead of only tinting its icon and edge. */
  colorFill: z.boolean().optional(),
  /** The GM's own labels for sorting ("villain", "act 2"). Never shared. */
  tags: z.array(z.string().min(1).max(40)).max(20).default([]),
  /** Drawings, scale, grid, fog and levels, for an entry whose picture is a map. */
  map: MapData.optional(),
  reveal: Reveal.default({ mode: "hidden" }),
  /** The language of a place, by name: whoever spent their background here, or anywhere inside it, speaks it. */
  language: z.string().max(100).optional(),
  /** The compendium entry this came from (a creature's stat block), when it did. */
  ref: z.string().max(300).optional(),
  /** The GM's private note on this entry. Never shared. */
  dmNote: z.string().max(20000).default(""),
});
export type LoreEntry = z.infer<typeof LoreEntry>;

export const EntryType = z.object({
  id: z.string(),
  name: z.string().max(80),
  /** A lucide icon name, chosen by the GM. */
  icon: z.string().max(40).default("bookmark"),
  /** Field labels a new entry of this type starts with. */
  fields: z.array(z.string().max(120)).default([]),
  /** The broader kind this one is a sort of (Districts and Regions are sorts of Places). */
  parentTypeId: z.string().optional(),
  /** On maps, pins of this kind show only when zoomed in (villages on a world map), so the whole map stays readable. */
  zoomIn: z.boolean().default(false),
});
export type EntryType = z.infer<typeof EntryType>;

/** Every tag used in the world, sorted, for suggestions and filters. */
export const allTags = (entries: LoreEntry[]): string[] => [...new Set(entries.flatMap((e) => e.tags))].sort((a, b) => a.localeCompare(b));

/** Kinds that aren't a sort of another kind (or whose broader kind is gone). */
export function topKinds(types: EntryType[]): EntryType[] {
  const ids = new Set(types.map((t) => t.id));
  return types.filter((t) => !t.parentTypeId || !ids.has(t.parentTypeId) || t.parentTypeId === t.id);
}

/** The sorts of a kind, directly under it. */
export const subKinds = (types: EntryType[], id: string): EntryType[] => types.filter((t) => t.parentTypeId === id && t.id !== id);

/** A kind and every sort of it, however deep (a filter on Places also shows Districts). */
export function kindFamily(types: EntryType[], id: string): Set<string> {
  const out = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const t of types)
      if (t.parentTypeId && out.has(t.parentTypeId) && !out.has(t.id)) {
        out.add(t.id);
        grew = true;
      }
  }
  return out;
}

/** Can kind `id` become a sort of `parentId`? Not of itself or of one of its own sorts. */
export const canNestKind = (types: EntryType[], id: string, parentId: string | undefined): boolean => !parentId || !kindFamily(types, id).has(parentId);

/** Kinds in tree order with their depth, for lists and dropdowns. */
export function kindTree(types: EntryType[]): { type: EntryType; depth: number }[] {
  const out: { type: EntryType; depth: number }[] = [];
  const seen = new Set<string>();
  const walk = (t: EntryType, depth: number) => {
    if (seen.has(t.id)) return;
    seen.add(t.id);
    out.push({ type: t, depth });
    for (const s of subKinds(types, t.id)) walk(s, depth + 1);
  };
  for (const t of topKinds(types)) walk(t, 0);
  for (const t of types) walk(t, 0); // kinds caught in a loop
  return out;
}

/** A story switch the GM flips ("The party met the Baron"). Shared without its name, so it spoils nothing. */
export const Flag = z.object({ id: z.string(), name: z.string().max(200).default(""), on: z.boolean().default(false) });
export type Flag = z.infer<typeof Flag>;

/** A campaign-only role a character can have ("Hometown", "Faction"). */
export const RoleDef = z.object({
  id: z.string(),
  name: z.string().max(80),
  /** Choices; empty = free text. */
  options: z.array(z.string().max(120)).default([]),
  /** Who fills it in: the player (on their character) or the GM. */
  setBy: z.enum(["player", "dm"]).default("player"),
});
export type RoleDef = z.infer<typeof RoleDef>;

export const Lore = z.object({
  types: z.array(EntryType).default([]),
  entries: z.array(LoreEntry).default([]),
  flags: z.array(Flag).default([]),
});
export type Lore = z.infer<typeof Lore>;

export const newId = () => crypto.randomUUID().slice(0, 13);

/** Text as searches compare it: case and accents aside ("aerun" finds "Aerûn"). */
export const searchKey = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Entries whose name has the words typed, those starting with them first. */
export function searchEntries<E extends { name: string }>(list: E[], query: string, max = 8): E[] {
  const q = searchKey(query.trim());
  if (!q) return [];
  const words = q.split(/\s+/);
  const scored = list
    .map((e) => ({ e, k: searchKey(e.name) }))
    .filter(({ k }) => words.every((w) => k.includes(w)))
    .sort((a, b) => Number(!a.k.startsWith(q)) - Number(!b.k.startsWith(q)) || a.k.length - b.k.length);
  return scored.slice(0, max).map(({ e }) => e);
}

/** A starting kind, possibly with sorts of it (Places: Regions, Cities, Districts...). */
export interface StarterKind {
  name: string;
  icon: string;
  fields: string[];
  /** On maps, its pins show only when zoomed in. */
  zoomIn?: boolean;
  sorts?: StarterKind[];
}

/** Starting entry types, from labels in the GM's language. The GM can rename, change or delete all of them. */
export function starterTypes(labels: StarterKind[], parentTypeId?: string): EntryType[] {
  return labels.flatMap((l) => {
    const type: EntryType = { id: newId(), name: l.name, icon: l.icon, fields: l.fields, zoomIn: !!l.zoomIn, ...(parentTypeId ? { parentTypeId } : {}) };
    return [type, ...starterTypes(l.sorts ?? [], type.id)];
  });
}

/**
 * Adds the starting kinds a world doesn't have yet (matched by name, case aside), keeping everything the GM
 * made. A starting sort whose broader kind exists by name goes under it.
 */
export function mergeKinds(types: EntryType[], labels: StarterKind[], parentTypeId?: string): EntryType[] {
  let out = types;
  for (const l of labels) {
    const existing = out.find((t) => t.name.trim().toLowerCase() === l.name.trim().toLowerCase());
    const type: EntryType = existing ?? { id: newId(), name: l.name, icon: l.icon, fields: l.fields, zoomIn: !!l.zoomIn, ...(parentTypeId ? { parentTypeId } : {}) };
    if (!existing) out = [...out, type];
    out = mergeKinds(out, l.sorts ?? [], type.id);
  }
  return out;
}

export function newEntry(type: EntryType, name: string): LoreEntry {
  return LoreEntry.parse({ id: newId(), typeId: type.id, name, fields: type.fields.filter((l) => l.trim()).map((label) => ({ id: newId(), label })) });
}

/** What a player's app knows when deciding what to show: its characters in the campaign. */
export interface RevealContext {
  characters: { id: string; level: number; roles: Record<string, string> }[];
  flags: Record<string, boolean>;
  session: number;
  /** Entries by id, for "when another entry is revealed". */
  entries: LoreEntry[];
}

function conditionHolds(cond: Condition, ch: RevealContext["characters"][number] | undefined, ctx: RevealContext, depth: number): boolean {
  switch (cond.kind) {
    case "flag":
      return !!ctx.flags[cond.flagId];
    case "session":
      return ctx.session >= cond.min;
    case "entry": {
      const e = ctx.entries.find((x) => x.id === cond.entryId);
      return !!e && depth < 8 && revealed(e.reveal, ctx, depth + 1);
    }
    case "role":
      return !!ch && (ch.roles[cond.roleId] ?? "").trim().toLowerCase() === cond.value.trim().toLowerCase();
    case "level":
      return !!ch && ch.level >= cond.min;
  }
}

/** Is something with this rule visible to this player? Character conditions must hold together for one character. */
export function revealed(rule: Reveal, ctx: RevealContext, depth = 0): boolean {
  switch (rule.mode) {
    case "hidden":
      return false;
    case "everyone":
      return true;
    case "characters":
      return ctx.characters.some((c) => rule.ids.includes(c.id));
    case "when": {
      if (!rule.all.length) return false;
      const perCharacter = rule.all.some((c) => c.kind === "role" || c.kind === "level");
      if (!perCharacter) return rule.all.every((c) => conditionHolds(c, undefined, ctx, depth));
      return ctx.characters.some((ch) => rule.all.every((c) => conditionHolds(c, ch, ctx, depth)));
    }
  }
}

const effective = (rule: FieldReveal, entry: LoreEntry): Reveal => (rule.mode === "inherit" ? entry.reveal : rule);

/** The entries around this one, from the outermost down to its parent. Stops at loops and missing parents. */
export function ancestors(entries: LoreEntry[], id: string): LoreEntry[] {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const out: LoreEntry[] = [];
  const seen = new Set([id]);
  let p = byId.get(id)?.parentId;
  while (p && !seen.has(p)) {
    const e = byId.get(p);
    if (!e) break;
    out.unshift(e);
    seen.add(p);
    p = e.parentId;
  }
  return out;
}

/** The language spoken at an entry: its own, else that of the closest place around it that has one. */
export function languageAt(entries: LoreEntry[], id: string): string | undefined {
  const here = entries.find((e) => e.id === id);
  return here && [here, ...ancestors(entries, id).reverse()].map((e) => e.language?.trim()).find(Boolean);
}

/** The entries directly inside this one (or at the top, for undefined). An entry whose parent is gone counts as top level. */
export function childrenOf(entries: LoreEntry[], id: string | undefined): LoreEntry[] {
  if (id) return entries.filter((e) => e.parentId === id);
  const ids = new Set(entries.map((e) => e.id));
  return entries.filter((e) => !e.parentId || !ids.has(e.parentId) || e.parentId === e.id);
}

/** Can `childId` go inside `parentId`? Not inside itself or anything inside it. */
export function canNest(entries: LoreEntry[], childId: string, parentId: string | undefined): boolean {
  if (!parentId) return true;
  if (parentId === childId) return false;
  return !ancestors(entries, parentId).some((e) => e.id === childId);
}

/** Deletes an entry: what was inside it moves up a level, and links, pins and parents pointing at it let go. */
export function removeEntry(lore: Lore, id: string): Lore {
  const gone = lore.entries.find((e) => e.id === id);
  if (!gone) return lore;
  const entries = lore.entries
    .filter((e) => e.id !== id)
    .map((e) => ({
      ...e,
      ...(e.parentId === id ? { parentId: gone.parentId } : {}),
      links: e.links.filter((l) => l.to !== id),
      pins: e.pins.map((p) => (p.entryId === id ? { ...p, entryId: undefined } : p)),
      ...(e.map ? { map: { ...e.map, levels: e.map.levels.filter((x) => x !== id), regions: e.map.regions.map((r) => (r.entryId === id ? { ...r, entryId: undefined } : r)) } } : {}),
    }));
  return { ...lore, entries };
}

/** Relations pointing at an entry, with the entry they come from. */
export function incoming(entries: LoreEntry[], id: string): { from: LoreEntry; link: Relation }[] {
  return entries.flatMap((from) => from.links.filter((l) => l.to === id).map((link) => ({ from, link })));
}

/** With some entries left out, each kept entry sits inside its nearest kept ancestor (or at the top). */
function regroup(all: LoreEntry[], kept: LoreEntry[]): LoreEntry[] {
  const keep = new Set(kept.map((e) => e.id));
  return kept.map((e) => {
    if (!e.parentId || keep.has(e.parentId)) return e;
    const up = ancestors(all, e.id)
      .reverse()
      .find((a) => keep.has(a.id));
    const { parentId: _drop, ...rest } = e;
    return up ? { ...rest, parentId: up.id } : rest;
  });
}

/** A map's drawings, levels and links, keeping only what `keep` allows and entries that are `there`. */
function mapFor(e: LoreEntry, keep: (r: FieldReveal) => boolean, there: Set<string>): Pick<LoreEntry, "map"> {
  if (!e.map) return {};
  const m = e.map;
  const ok = (r: FieldReveal) => keep(r.mode === "inherit" ? e.reveal : r);
  return {
    map: {
      ...m,
      regions: m.regions.filter((r) => ok(r.reveal)).map((r) => (r.entryId && !there.has(r.entryId) ? { ...r, entryId: undefined } : r)),
      routes: m.routes.filter((r) => ok(r.reveal)),
      labels: m.labels.filter((l) => ok(l.reveal)),
      levels: m.levels.filter((id) => there.has(id)),
    },
  };
}

/** The world as this player sees it: only revealed entries, fields, pins and relations, without the GM's notes. */
export function playerView(lore: Lore, ctx: RevealContext): Lore {
  const visible = new Set(lore.entries.filter((e) => revealed(e.reveal, ctx)).map((e) => e.id));
  const kept = lore.entries
    .filter((e) => visible.has(e.id))
    .map((e) => ({
      ...e,
      dmNote: "",
      fields: e.fields.filter((f) => f.value.trim() && revealed(effective(f.reveal, e), ctx)),
      pins: e.pins.filter((p) => revealed(effective(p.reveal, e), ctx) && (!p.entryId || visible.has(p.entryId))),
      links: e.links.filter((l) => visible.has(l.to) && revealed(effective(l.reveal, e), ctx)),
      tags: [],
      ...mapFor(e, (r) => revealed(r as Reveal, ctx), visible),
    }));
  const entries = regroup(lore.entries, kept);
  // Kinds in use, and the broader kinds they're sorts of.
  const used = new Set(entries.map((e) => e.typeId));
  for (let grew = true; grew; ) {
    grew = false;
    for (const t of lore.types)
      if (used.has(t.id) && t.parentTypeId && !used.has(t.parentTypeId)) {
        used.add(t.parentTypeId);
        grew = true;
      }
  }
  return { types: lore.types.filter((t) => used.has(t.id)), entries, flags: [] };
}

/**
 * What goes to the players' devices: everything that could ever be revealed to someone, with rules
 * intact so each app decides; never hidden entries/fields/pins/relations, the GM's notes, or flag names.
 */
export function shareableLore(lore: Lore): Lore {
  const shared = new Set(lore.entries.filter((e) => e.reveal.mode !== "hidden").map((e) => e.id));
  const kept = lore.entries
    .filter((e) => shared.has(e.id))
    .map((e) => ({
      ...e,
      dmNote: "",
      fields: e.fields.filter((f) => effective(f.reveal, e).mode !== "hidden"),
      pins: e.pins.filter((p) => effective(p.reveal, e).mode !== "hidden" && (!p.entryId || shared.has(p.entryId))),
      links: e.links.filter((l) => shared.has(l.to) && effective(l.reveal, e).mode !== "hidden"),
      tags: [],
      ...mapFor(e, (r) => r.mode !== "hidden", shared),
    }));
  return { types: lore.types, entries: regroup(lore.entries, kept), flags: lore.flags.map((f) => ({ id: f.id, name: "", on: f.on })) };
}

/** Nothing of the world at all: what players get while the GM hides it. */
export const emptyLore = (lore: Lore): Lore => ({ types: [], entries: [], flags: lore.flags.map((f) => ({ id: f.id, name: "", on: f.on })) });
