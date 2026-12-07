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
 * Fields and pins can also "inherit" the entry's rule.
 *
 * Players' apps work out what applies to them from the shared campaign. Entries kept for some
 * characters or behind conditions travel in the shared campaign (encrypted, but readable by anyone in
 * the group who digs into the data), so true secrets stay "hidden" until the moment they're revealed.
 */
import { z } from "zod";
import { isSafeImageUrl } from "./packSecurity";

export const Condition = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("flag"), flagId: z.string() }),
  z.object({ kind: z.literal("role"), roleId: z.string(), value: z.string().max(200) }),
  z.object({ kind: z.literal("level"), min: z.number().int().min(1).max(30) }),
  z.object({ kind: z.literal("session"), min: z.number().int().min(1).max(1000) }),
  z.object({ kind: z.literal("entry"), entryId: z.string() }),
]);
export type Condition = z.infer<typeof Condition>;

export const Reveal = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("hidden") }),
  z.object({ mode: z.literal("everyone") }),
  z.object({ mode: z.literal("characters"), ids: z.array(z.string()).default([]) }),
  z.object({ mode: z.literal("when"), all: z.array(Condition).default([]) }),
]);
export type Reveal = z.infer<typeof Reveal>;
export const FieldReveal = z.union([z.object({ mode: z.literal("inherit") }), Reveal]);
export type FieldReveal = z.infer<typeof FieldReveal>;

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
  reveal: FieldReveal.default({ mode: "inherit" }),
});
export type Pin = z.infer<typeof Pin>;

export const LoreEntry = z.object({
  id: z.string(),
  typeId: z.string(),
  name: z.string().max(200),
  /** A portrait, a map, a handout: a data URL, already shrunk to share well. */
  image: z.string().max(3_000_000).refine(isSafeImageUrl, "must be a picture (PNG, JPEG, WebP or GIF) embedded as a data URL").optional(),
  fields: z.array(LoreField).default([]),
  /** Places on the image (maps). */
  pins: z.array(Pin).default([]),
  reveal: Reveal.default({ mode: "hidden" }),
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
});
export type EntryType = z.infer<typeof EntryType>;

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

/** Starting entry types, from labels in the GM's language. The GM can rename, change or delete all of them. */
export function starterTypes(labels: { name: string; icon: string; fields: string[] }[]): EntryType[] {
  return labels.map((l) => ({ id: newId(), name: l.name, icon: l.icon, fields: l.fields }));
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

/** The world as this player sees it: only revealed entries, fields and pins, without the GM's notes. */
export function playerView(lore: Lore, ctx: RevealContext): Lore {
  const entries = lore.entries
    .filter((e) => revealed(e.reveal, ctx))
    .map((e) => ({
      ...e,
      dmNote: "",
      fields: e.fields.filter((f) => f.value.trim() && revealed(effective(f.reveal, e), ctx)),
      pins: e.pins.filter((p) => revealed(effective(p.reveal, e), ctx) && (!p.entryId || lore.entries.some((x) => x.id === p.entryId && revealed(x.reveal, ctx)))),
    }));
  return { types: lore.types.filter((t) => entries.some((e) => e.typeId === t.id)), entries, flags: [] };
}

/**
 * What goes to the players' devices: everything that could ever be revealed to someone, with rules
 * intact so each app decides; never hidden entries/fields/pins, the GM's notes, or flag names.
 */
export function shareableLore(lore: Lore): Lore {
  const entries = lore.entries
    .filter((e) => e.reveal.mode !== "hidden")
    .map((e) => ({
      ...e,
      dmNote: "",
      fields: e.fields.filter((f) => effective(f.reveal, e).mode !== "hidden"),
      pins: e.pins.filter((p) => effective(p.reveal, e).mode !== "hidden"),
    }));
  return { types: lore.types, entries, flags: lore.flags.map((f) => ({ id: f.id, name: "", on: f.on })) };
}
