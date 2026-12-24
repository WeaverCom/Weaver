/**
 * The keepsake book: a character's whole story put in order for reading or printing. Only what its player wrote or
 * can already see; rules and numbers stay on the sheet.
 */
import type { Campaign } from "./campaign";
import type { Character, NotePage } from "./character";
import { notebookPages, sectionPath } from "./notebook";
import { boardOf, visibleTies } from "./party";
import { t } from "../i18n";

export interface Chapter {
  id: string;
  title: string;
  /** Where it was filed ("The Sunken Keep"), when in a section. */
  under?: string;
  parts: { title?: string; text: string }[];
}

/** What the player wrote on a page, without the empty tick boxes pages start with. */
const written = (text: string) => text.replace(/^\s*[-*] \[ \]\s*$/gm, "").trim();

export function keepsake(c: Character, campaign?: Campaign): Chapter[] {
  const pages = notebookPages(c);
  const out: Chapter[] = [];
  const story = [
    { title: t("Backstory"), text: c.story.backstory },
    { title: t("Personality"), text: c.story.personality },
    { title: t("Goals"), text: c.story.goals },
    ...c.story.sections.map((s) => ({ title: s.title, text: s.text })),
  ].filter((p) => p.text.trim());
  if (story.length) out.push({ id: "story", title: t("Story"), parts: story });

  const chapter = (p: NotePage): Chapter | undefined => {
    const under = sectionPath(pages, p.id).at(-1)?.title;
    const place = under ? { under } : {};
    if (p.kind === "log") {
      const entries = [...p.entries].filter((e) => e.text.trim()).sort((a, b) => a.date.localeCompare(b.date));
      return entries.length ? { id: p.id, title: p.title, ...place, parts: entries.map((e) => ({ title: e.date, text: e.text })) } : undefined;
    }
    if (p.kind === "text" && written(p.text)) return { id: p.id, title: p.title, ...place, parts: [{ text: written(p.text) }] };
    return undefined;
  };
  // In the notebook's own order, each section's pages together.
  const walk = (parent: string | undefined) => {
    for (const p of pages.filter((x) => (parent ? x.parentId === parent : !x.parentId || !pages.some((y) => y.id === x.parentId)))) {
      if (p.kind === "section") walk(p.id);
      else {
        const made = chapter(p);
        if (made) out.push(made);
      }
    }
  };
  walk(undefined);

  if (campaign) {
    const board = boardOf(campaign);
    const nameOf = (id: string) => (id === c.id ? c.name : (board.members.find((m) => m.id === id)?.name ?? campaign.party.find((p) => p.id === id)?.name));
    const ties = visibleTies({ board, mine: [c] }, new Set([c.id])).filter((x) => (x.from === c.id || x.to === c.id) && nameOf(x.from) && nameOf(x.to));
    if (ties.length)
      out.push({
        id: "party",
        title: t("Party"),
        parts: ties.map((x) => ({
          title: x.from === c.id ? nameOf(x.to) : t("{name} about {other}", { name: nameOf(x.from)!, other: c.name }),
          text: [x.nickname && `“${x.nickname}”`, x.label, x.note].filter(Boolean).join("\n\n"),
        })),
      });
  }
  return out;
}
