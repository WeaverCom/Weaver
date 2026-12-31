/**
 * The character's notebook: pages the player names, orders, nests in sections and fills. A new notebook
 * starts with pages a 5e table uses (what's happening now, quests, people, places, loot and debts, a session
 * log), and takes in the old "Campaign notes" from Story so nothing written there is lost. Quests, People and
 * Places also fill themselves from the campaign (see `autoList`), above what the player writes.
 *
 * Some pages can't be removed (`isLocked`): the Story page, which every notebook has, and the pages of the
 * campaign the character is in (`fitCampaign` makes them when it joins). When it leaves or switches, that
 * campaign's pages move to "Previous campaigns", minus what came from the GM: their story stays with the
 * character, the GM's world (quests, people and places they shared) stays with the GM.
 */
import type { Handout } from "./campaign";
import { handoutsFor } from "./campaign";
import { type Character, newCharacter, type NotePage } from "./character";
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
  if (c.notebook) return withStory(c.notebook.pages);
  // Fixed ids, so the starter pages are the same pages from one look to the next until the notebook is saved.
  const pages: NotePage[] = STARTER.map(([kind, title, text, auto], i) => ({ id: `starter-${i}`, title: t(title), kind, text, entries: [], ...(auto ? { auto } : {}) }));
  if (c.story.campaignNotes.trim()) pages.splice(1, 0, { id: "starter-notes", title: t("Campaign notes"), kind: "text", text: c.story.campaignNotes, entries: [] });
  return withStory(pages);
}

/** Every notebook has a Story page: added at the top the first time, then wherever the player puts it. */
function withStory(pages: NotePage[]): NotePage[] {
  if (pages.some((p) => p.kind === "story")) return pages;
  return [{ id: "story", title: t("Story"), kind: "story", text: "", entries: [] }, ...pages];
}

/** Pages that can't be removed: the Story page, and the pages of the campaign the character is in. */
export const isLocked = (c: Character, p: NotePage) => p.kind === "story" || (!!p.campaignId && p.campaignId === c.campaignId);

/** A section is a Previous campaigns section, or one campaign kept in it. */
export const isArchive = (pages: NotePage[], p: NotePage) => p.holds === "previous" || sectionPath(pages, p.id).some((s) => s.holds === "previous");

/** Whether a page the GM's handouts fill (quests, people, places) holds anything the player wrote. */
const ownText = (p: NotePage) => p.text.replace(/^\s*[-*] \[ \]\s*$/gm, "").trim() !== "";

/**
 * Makes the notebook fit the campaign the character is in. Joining: a section named after the campaign, with
 * Quests, People, Places, a Session log and Campaign notes (pages that already fill in from the campaign, or
 * an unlinked session log, move into it rather than having twins). Leaving or switching: the old campaign's
 * section goes into Previous campaigns with the player's own pages; pages only the GM's handouts filled are
 * dropped, and those the player also wrote on keep that text, no longer filling in. Returns the character
 * unchanged when it already fits. `campaignName` is needed to join (the section's name).
 */
export function fitCampaign(c: Character, campaignName?: string): Character {
  let pages = notebookPages(c);
  const current = c.campaignId;
  const stale = pages.some((p) => p.campaignId && p.campaignId !== current);
  const joining = !!current && !!campaignName && !pages.some((p) => p.campaignId === current && p.kind === "section");
  // Campaign sections made before the Party page existed get one.
  const partyless = !joining && !!current && !pages.some((p) => p.campaignId === current && p.kind === "party");
  if (!stale && !joining && !partyless) return c;

  if (stale) {
    let prev = pages.find((p) => p.holds === "previous");
    if (!prev) {
      prev = { id: id(), title: t("Previous campaigns"), kind: "section", holds: "previous", text: "", entries: [] };
      pages = [...pages, prev];
    }
    const prevId = prev.id;
    pages = pages.flatMap((p): NotePage[] => {
      if (!p.campaignId || p.campaignId === current) return [p];
      const { campaignId: _, ...rest } = p;
      if (p.kind === "section") return [{ ...rest, parentId: prevId }];
      // The Party page shows the campaign's party as it is now: nothing of the player's own to keep.
      if (p.kind === "party") return [];
      if (p.auto) {
        if (!ownText(p)) return [];
        const { auto: __, ...mine } = rest;
        return [mine];
      }
      return [rest];
    });
  }

  if (joining) {
    const section: NotePage = { id: id(), title: campaignName!, kind: "section", campaignId: current, text: "", entries: [] };
    const linked = (p: NotePage): NotePage => ({ ...p, campaignId: current, parentId: section.id });
    const adopted = new Set<string>();
    const adopt = (match: (p: NotePage) => boolean) => {
      const found = pages.find((p) => !p.campaignId && !adopted.has(p.id) && !isArchive(pages, p) && match(p));
      if (found) adopted.add(found.id);
      return found;
    };
    const make = (kind: NotePage["kind"], title: string, auto?: NotePage["auto"], text = ""): NotePage => ({ id: id(), title, kind, text, entries: [], ...(auto ? { auto } : {}) });
    const kids = [
      adopt((p) => p.auto === "quests") ?? make("text", t("Quests"), "quests", "- [ ] "),
      adopt((p) => p.auto === "people") ?? make("text", t("People"), "people"),
      adopt((p) => p.auto === "places") ?? make("text", t("Places"), "places"),
      make("party", t("Party")),
      adopt((p) => p.kind === "log") ?? make("log", t("Session log")),
      make("text", t("Campaign notes")),
    ].map(linked);
    pages = [...pages.filter((p) => !adopted.has(p.id)), section, ...kids];
  }
  if (partyless) {
    const section = pages.find((p) => p.campaignId === current && p.kind === "section");
    if (section) pages = [...pages, { id: id(), title: t("Party"), kind: "party", campaignId: current, parentId: section.id, text: "", entries: [] }];
  }
  return save(c, pages);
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

/** Removes a page; a section's pages and sections move up to where the section was. Locked pages stay. */
export function removePage(c: Character, pageId: string): Character {
  const gone = notebookPages(c).find((p) => p.id === pageId);
  if (!gone || isLocked(c, gone)) return c;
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

/**
 * A copy of the character for another campaign: a separate character with the same build, inventory and
 * story (backstory, personality, goals and the player's own story sections), starting fresh in play (hit
 * points, slots, conditions) and with a new notebook. Nothing of the old campaign comes along: its pages,
 * its roles and places, the GM's gifts already taken, a level waiting for approval, when its player could play, what it thinks of that
 * party and what it sent them (items and gold on their way stay with the original, so nothing is doubled).
 */
export function copyForCampaign(c: Character, campaignId: string): Character {
  const now = new Date().toISOString();
  const { campaignNotes: _, backgroundPlace: __, now: ___, ...story } = c.story;
  return {
    ...c,
    id: crypto.randomUUID(),
    campaignId,
    campaignRoles: {},
    claimedGifts: [],
    replies: [],
    lent: undefined,
    levelRequest: undefined,
    party: { bonds: [], outbox: [], answered: [] },
    play: newCharacter(c.name, c.ruleset).play,
    tapestry: [],
    story: { ...story, campaignNotes: "" },
    notebook: undefined,
    createdAt: now,
    updatedAt: now,
  };
}
