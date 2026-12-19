/**
 * The character's notebook: pages the player names, orders, nests in sections and fills. A new notebook
 * starts with pages a 5e table uses (what's happening now, quests, people, places, loot and debts, a session
 * log), and takes in the old "Campaign notes" from Story so nothing written there is lost. Quests, People and
 * Places also fill themselves from the campaign (see `autoList`), above what the player writes.
 */
import type { Handout } from "./campaign";
import { handoutsFor } from "./campaign";
import type { Character, NotePage } from "./character";
import type { LoreEntry } from "./lore";
import { splitMentions } from "./mentions";
import { searchKey } from "./lore";
import { mapPlaceOf } from "./whereabouts";
import { msg, t } from "../i18n";

const STARTER: [NotePage["kind"], string, string, NotePage["auto"]?][] = [
  ["now", msg("Now"), ""],
  ["text", msg("Quests"), "- [ ] ", "quests"],
  ["text", msg("People"), "", "people"],
  ["text", msg("Places"), "", "places"],
  ["text", msg("Loot & debts"), ""],
  ["log", msg("Session log"), ""],
];

const id = () => crypto.randomUUID();

/** The notebook's pages: the character's own, or the starter set (with the old campaign notes) if it has none yet. */
export function notebookPages(c: Character): NotePage[] {
  if (c.notebook) return c.notebook.pages;
  // Fixed ids, so the starter pages are the same pages from one look to the next until the notebook is saved.
  const pages: NotePage[] = STARTER.map(([kind, title, text, auto], i) => ({ id: `starter-${i}`, title: t(title), kind, text, entries: [], ...(auto ? { auto } : {}) }));
  if (c.story.campaignNotes.trim()) pages.splice(1, 0, { id: "starter-notes", title: t("Campaign notes"), kind: "text", text: c.story.campaignNotes, entries: [] });
  return pages;
}

const save = (c: Character, pages: NotePage[]): Character => ({ ...c, notebook: { pages }, updatedAt: new Date().toISOString() });

export const setPage = (c: Character, page: NotePage) =>
  save(
    c,
    notebookPages(c).map((p) => (p.id === page.id ? page : p)),
  );

/** A new page (or section), at the end of a section or of the top level. */
export function addPage(c: Character, kind: NotePage["kind"], title: string, parentId?: string): { character: Character; id: string } {
  const page: NotePage = { id: id(), title, kind, text: "", entries: [], ...(parentId ? { parentId } : {}) };
  return { character: save(c, [...notebookPages(c), page]), id: page.id };
}

/** Removes a page; a section's pages and sections move up to where the section was. */
export function removePage(c: Character, pageId: string): Character {
  const gone = notebookPages(c).find((p) => p.id === pageId);
  return save(
    c,
    notebookPages(c)
      .filter((p) => p.id !== pageId)
      .map((p) => (p.parentId === pageId ? { ...p, parentId: gone?.parentId } : p)),
  );
}

/** The sections a page is inside, outermost first. */
export function sectionPath(pages: NotePage[], pageId: string): NotePage[] {
  const out: NotePage[] = [];
  let at = pages.find((p) => p.id === pageId)?.parentId;
  while (at && !out.some((p) => p.id === at)) {
    const s = pages.find((p) => p.id === at);
    if (!s) break;
    out.unshift(s);
    at = s.parentId;
  }
  return out;
}

/** Puts a page in a section (or at the top level). A section can't go inside itself or its own pages. */
export function moveInto(c: Character, pageId: string, sectionId: string | undefined): Character {
  const pages = notebookPages(c);
  if (sectionId && (sectionId === pageId || sectionPath(pages, sectionId).some((s) => s.id === pageId))) return c;
  return save(
    c,
    pages.map((p) => (p.id === pageId ? { ...p, parentId: sectionId } : p)),
  );
}

/** Moves a page up or down among the pages of its own section. */
export function movePage(c: Character, pageId: string, by: -1 | 1): Character {
  const pages = [...notebookPages(c)];
  const i = pages.findIndex((p) => p.id === pageId);
  if (i < 0) return c;
  const siblings = pages.map((p, k) => [p, k] as const).filter(([p]) => p.parentId === pages[i].parentId);
  const at = siblings.findIndex(([, k]) => k === i);
  const other = siblings[at + by];
  if (!other) return c;
  [pages[i], pages[other[1]]] = [pages[other[1]], pages[i]];
  return save(c, pages);
}

/**
 * Drops a page beside another one (before or after it, in the other's section) or inside a section, as a
 * drag in the page list does. A section can't go inside itself or its own pages.
 */
export function placePage(c: Character, pageId: string, targetId: string, where: "before" | "after" | "inside"): Character {
  const pages = notebookPages(c);
  const moving = pages.find((p) => p.id === pageId);
  const target = pages.find((p) => p.id === targetId);
  if (!moving || !target || pageId === targetId) return c;
  if (where === "inside" && target.kind !== "section") return c;
  const parentId = where === "inside" ? target.id : target.parentId;
  if (parentId && (parentId === pageId || sectionPath(pages, parentId).some((s) => s.id === pageId))) return c;
  const rest = pages.filter((p) => p.id !== pageId);
  const moved = { ...moving, parentId };
  if (where === "inside") return save(c, [...rest, moved]);
  const at = rest.findIndex((p) => p.id === targetId) + (where === "after" ? 1 : 0);
  return save(c, [...rest.slice(0, at), moved, ...rest.slice(at)]);
}

/** A new log entry, dated today, at the top. */
export function addEntry(c: Character, pageId: string, date = new Date().toISOString().slice(0, 10)): Character {
  return save(
    c,
    notebookPages(c).map((p) => (p.id === pageId ? { ...p, entries: [{ id: id(), date, text: "" }, ...p.entries] } : p)),
  );
}

/** Ticks or unticks the n-th "- [ ]" checklist item of a text. */
export function toggleCheck(text: string, n: number): string {
  let k = -1;
  return text.replace(/^(\s*[-*] \[)([ xX])(\])/gm, (all, a: string, mark: string, b: string) => (++k === n ? `${a}${mark === " " ? "x" : " "}${b}` : all));
}

/** Kinds of world entries that are people, by their icon; the rest that sit on a map are places. */
const PEOPLE = new Set(["user", "users", "crown", "skull", "swords", "shield"]);
const PLACES = new Set(["map-pin", "castle", "home", "landmark", "building", "map", "mountain", "tent", "trees", "ship"]);

export interface AutoItem {
  name: string;
  /** What it is or where it comes from ("Quest from your GM", "Party", "Where you are now"). */
  note?: string;
  status?: Handout["status"];
  body?: string;
}

type CampaignLike = {
  handouts: Handout[];
  party: { id: string; name: string }[];
  lore: { types: { id: string; icon: string }[]; entries: LoreEntry[] };
};

/**
 * What a page fills in by itself from the campaign, so it keeps up as the game goes on: the quests the GM
 * shared; the people (NPC handouts, the party, people mentioned anywhere in the notebook); the places (where
 * the character is now, where they spent their background, places mentioned in the notebook).
 */
export function autoList(c: Character, campaign: CampaignLike | undefined, auto: NotePage["auto"]): AutoItem[] {
  if (!campaign || !auto) return [];
  const mine = handoutsFor(campaign, [c.id]);
  if (auto === "quests") return mine.filter((h) => h.kind === "quest").map((h) => ({ name: h.title, status: h.status, body: h.body }));
  const { entries, types } = campaign.lore;
  const iconOf = (e: LoreEntry) => types.find((ty) => ty.id === e.typeId)?.icon ?? "";
  // Every @-reference written in the notebook, by name.
  const written = notebookPages(c)
    .flatMap((p) => [p.text, ...p.entries.map((e) => e.text)])
    .join("\n");
  const mentioned = new Set(
    splitMentions(written)
      .flatMap((x) => (typeof x !== "string" && x.trigger === "@" ? [searchKey(x.name)] : []))
      .concat([c.story.now?.doing ?? "", c.story.now?.note ?? ""].flatMap((s) => splitMentions(s).flatMap((x) => (typeof x !== "string" && x.trigger === "@" ? [searchKey(x.name)] : [])))),
  );
  const named = (e: LoreEntry) => mentioned.has(searchKey(e.name));
  const out: AutoItem[] = [];
  const add = (item: AutoItem) => !out.some((o) => searchKey(o.name) === searchKey(item.name)) && out.push(item);
  if (auto === "people") {
    for (const h of mine) if (h.kind === "npc") add({ name: h.title, note: t("From your GM"), body: h.body });
    for (const p of campaign.party) if (p.id !== c.id) add({ name: p.name, note: t("Party") });
    for (const e of entries) if (named(e) && (PEOPLE.has(iconOf(e)) || campaign.party.some((p) => p.name === e.name))) add({ name: e.name, note: t("Mentioned in your notes") });
    return out;
  }
  const here = mapPlaceOf(entries, c.id)?.name ?? c.story.now?.place;
  if (here) add({ name: here, note: t("Where you are now") });
  if (c.story.backgroundPlace) add({ name: c.story.backgroundPlace.name, note: t("Where you spent your background") });
  const onMap = new Set(entries.flatMap((m) => [...m.pins.map((p) => p.entryId), ...(m.map?.regions.map((r) => r.entryId) ?? [])]).filter(Boolean));
  for (const e of entries) if (named(e) && (PLACES.has(iconOf(e)) || onMap.has(e.id)) && !PEOPLE.has(iconOf(e))) add({ name: e.name, note: t("Mentioned in your notes") });
  return out;
}
