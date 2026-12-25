/**
 * Downtime: the GM gives the characters some free days, each player says on their own device what theirs does with
 * them (kept on the character), and the GM writes how it went. The results reach the players once those days have
 * passed in the world's calendar, with any gold they earned as a gift.
 */
import type { Campaign } from "./campaign";
import type { Character } from "./character";
import type { Downtime } from "./gmRecords";
import { addWorldDays, dayNumber, type WorldDate } from "./worldCalendar";
import { t } from "../i18n";

export type Plan = Character["downtime"][number];
type Result = Downtime["results"][number];

export function openDowntime(c: Campaign, days: number, activities: string[]): Campaign {
  const cal = c.worldCalendar;
  return cal ? { ...c, downtime: { id: crypto.randomUUID(), days, start: cal.today, activities, done: false, results: [] } } : c;
}
export const planFor = (d: Pick<Downtime, "id"> | undefined, ch: Pick<Character, "downtime">): Plan | undefined => ch.downtime.find((p) => p.id === d?.id);

/** The player's choice. An empty activity takes it back. */
export function choosePlan(ch: Character, d: Downtime, activity: string, note: string, now = new Date().toISOString()): Character {
  const others = ch.downtime.filter((p) => p.id !== d.id);
  return { ...ch, downtime: activity.trim() ? [...others, { id: d.id, activity: activity.trim().slice(0, 100), note: note.trim().slice(0, 500) }].slice(-20) : others, updatedAt: now };
}

export const resultFor = (d: Downtime, characterId: string): Result => d.results.find((r) => r.characterId === characterId) ?? { characterId, text: "", gp: 0 };
export function writeResult(c: Campaign, characterId: string, patch: Partial<Result>): Campaign {
  const d = c.downtime;
  return d ? { ...c, downtime: { ...d, results: [...d.results.filter((r) => r.characterId !== characterId), { ...resultFor(d, characterId), ...patch, characterId }] } } : c;
}

/** The day its results come. */
export const downtimeEnds = (c: Pick<Campaign, "worldCalendar">, d: Downtime): WorldDate | undefined => c.worldCalendar && addWorldDays(c.worldCalendar, d.start, d.days);

/** Called whenever days pass: once downtime is over its results go out, and what they earned is given. */
export function finishDowntime(c: Campaign, now = new Date().toISOString()): Campaign {
  const { downtime: d, worldCalendar: cal } = c;
  const end = d && downtimeEnds(c, d);
  if (!d || !cal || !end || d.done || dayNumber(cal, cal.today) < dayNumber(cal, end)) return c;
  const results = c.party.flatMap((ch): Result[] => {
    const plan = planFor(d, ch);
    const r = resultFor(d, ch.id);
    if (!plan && !r.text.trim() && !r.gp) return [];
    return [{ ...r, text: r.text.trim() || (plan ? t("It went as hoped.") : "") }];
  });
  const gifts = results.filter((r) => r.gp > 0).map((r) => ({ id: crypto.randomUUID(), characterId: r.characterId, name: t("Gold"), quantity: 1, notes: "", gp: r.gp, at: now }));
  return { ...c, downtime: { ...d, done: true, results }, gifts: [...c.gifts, ...gifts] };
}
