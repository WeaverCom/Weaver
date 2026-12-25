/** Preparing the next session: who's likely to turn up, and "Last time on…", drafted from what the GM already wrote. */
import type { Campaign, SessionNote } from "./campaign";
import { changesSince } from "./livingWorld";
import type { LoreEntry } from "./lore";
import { plainMentions } from "./mentions";
import { partyRolls } from "./rollLog";
import { t } from "../i18n";

export const lastSession = (c: Pick<Campaign, "sessions">): SessionNote | undefined => [...c.sessions].sort((a, b) => a.date.localeCompare(b.date)).at(-1);

/** World entries worth having ready that aren't on the list yet: behind a scheme that moved, or named in the last session's notes. */
export function likelyFaces(c: Campaign): LoreEntry[] {
  const moved = new Set(c.living.since ? changesSince(c, c.living.since).flatMap((x) => (x.scheme ? [x.scheme] : [])) : []);
  const behind = new Set(c.living.schemes.filter((s) => moved.has(s.name)).map((s) => s.entryId));
  const notes = (lastSession(c)?.notes ?? "").toLowerCase();
  return c.lore.entries.filter((e) => !c.prep.entryIds.includes(e.id) && !e.image && (behind.has(e.id) || (e.name.trim().length > 2 && notes.includes(e.name.trim().toLowerCase())))).slice(0, 8);
}

const LINES = 5;
/** The first sentence, or as much of it as a screen across the room can show. */
const firstSentence = (line: string) => {
  const s = /^.+?[.!?…](?=\s|$)/.exec(line)?.[0] ?? line;
  return s.length > 180 ? `${s.slice(0, 177).trimEnd()}…` : s;
};

/**
 * "Last time on…", a few lines for the display: what the session's notes say, the party's best roll of that day and
 * the quest still open. A draft: the notes are the GM's own, so the GM reads it before anyone sees it.
 */
export function draftRecap(c: Campaign, s: SessionNote): string {
  // The party's recap (numbers, spell slots) isn't a story: leave out the section Weaver adds to the notes.
  const title = t("Party recap");
  let skipping = false;
  const told = s.notes
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => {
      const heading = /^#+\s*(.*)$/.exec(l);
      if (heading) skipping = heading[1] === title;
      return l && !heading && !skipping;
    })
    .map((l) => firstSentence(plainMentions(l.replace(/^([-*+]|\d+[.)])\s+/, "").replace(/\*\*|__|`/g, ""))))
    .slice(0, LINES);
  const names = new Map(c.party.map((p) => [p.id, p.name]));
  const best = partyRolls(c.party)
    .filter((r) => r.at.slice(0, 10) === s.date && r.label)
    .sort((a, b) => b.total - a.total)
    .at(0);
  const quest = c.handouts.filter((h) => h.kind === "quest" && h.status === "open" && !h.hidden && !h.to.length).at(-1);
  return [
    ...told,
    ...(best ? [t("{name} rolled {n} for {what}.", { name: names.get(best.by ?? "") ?? "", n: best.total, what: best.label })] : []),
    ...(quest ? [t("Still to do: {quest}", { quest: quest.title })] : []),
  ].join("\n");
}
