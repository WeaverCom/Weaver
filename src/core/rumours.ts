/**
 * What people say. Each step of a scheme starts three rumours: one true, one only partly, one false. The GM reads
 * them first, and picks the ones the players hear; those join one handout. How true each is stays with the GM.
 */
import type { Campaign, Handout } from "./campaign";
import type { Roller } from "./dice";
import type { Rumour } from "./gmRecords";
import type { WorldDate } from "./worldCalendar";
import { t } from "../i18n";

/** Untold rumours kept at most: the oldest are forgotten. */
const MOST = 60;
const HANDOUT = "rumours";

/** `names`: people and places the players already know of. */
export function draftRumours(news: string, names: string[], roll: Roller, date?: WorldDate): Rumour[] {
  const said = news.trim().replace(/[.!]+$/, "");
  const pick = (list: string[]) => list[Math.min(list.length, Math.max(1, roll(list.length))) - 1];
  const known = names.length ? pick(names) : undefined;
  const make = (truth: Rumour["truth"], text: string): Rumour => ({ id: crypto.randomUUID(), text: text.slice(0, 500), truth, told: false, ...(date ? { date } : {}) });
  return [
    make(
      "true",
      pick([
        t("“{news}”, says a pedlar who was there.", { news: said }),
        t("“{news}”. Two travellers tell it the same way.", { news: said }),
        t("A frightened child keeps saying it: “{news}”.", { news: said }),
      ]),
    ),
    make(
      "partly",
      pick([
        t("“{news}”? Some say it was years ago, others that it happens tomorrow.", { news: said }),
        t("Strangers ask questions at night, and they pay well for the answers."),
        t("Nobody at the market will talk about it, but someone paid for that silence."),
      ]),
    ),
    make(
      "false",
      pick([
        t("“{news}”, and the party was behind it, if you believe the innkeeper.", { news: said }),
        t("“{news}”? All staged, to scare honest people.", { news: said }),
        ...(known ? [t("{name} is dead, and someone else wears their face.", { name: known }), t("{name} arranged all of it, for gold.", { name: known })] : []),
      ]),
    ),
  ];
}

/** Names every player may know: entries shown to everyone. */
export const knownNames = (c: Pick<Campaign, "lore" | "veiled">): string[] => (c.veiled ? [] : c.lore.entries.filter((e) => e.reveal.mode === "everyone" && e.name.trim()).map((e) => e.name));

export function addRumours(c: Campaign, more: Rumour[]): Campaign {
  if (!more.length) return c;
  const all = [...more, ...c.rumours];
  let untold = 0;
  return { ...c, rumours: all.filter((r) => r.told || ++untold <= MOST).slice(0, 500) };
}
export const forgetRumour = (c: Campaign, id: string): Campaign => ({ ...c, rumours: c.rumours.filter((r) => r.id !== id) });

/** The players hear it: it joins the handout of rumours, newest first, with nothing about how true it is. */
export function tellRumour(c: Campaign, id: string, now = new Date().toISOString()): Campaign {
  const r = c.rumours.find((x) => x.id === id);
  if (!r || r.told) return c;
  const line = `- ${r.text}`;
  const old = c.handouts.find((h) => h.id === HANDOUT);
  const next: Handout = old
    ? { ...old, body: `${line}\n${old.body}`.slice(0, 50_000), hidden: false, updatedAt: now }
    : { id: HANDOUT, kind: "handout", title: t("Rumours"), body: line, to: [], status: "open", hidden: false, updatedAt: now };
  return {
    ...c,
    handouts: old ? c.handouts.map((h) => (h === old ? next : h)) : [...c.handouts, next],
    rumours: c.rumours.map((x) => (x === r ? { ...x, told: true } : x)),
  };
}
