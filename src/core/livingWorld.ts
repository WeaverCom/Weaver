/**
 * The world moves on by itself. When days pass in the world's calendar, every scheme (a rival's plan, step by step)
 * gets its turns, each new day gets its weather from a random table, and what changed since the GM last looked is
 * listed: schemes, events, holidays and moons. Going back in time never undoes or repeats anything.
 * Only for the GM: a scheme's finished steps land in the calendar as private events, which they may share.
 */
import type { Campaign, LivingWorld, Scheme } from "./campaign";
import type { Roller } from "./dice";
import { finishDowntime } from "./downtime";
import { addRumours, draftRumours, knownNames } from "./rumours";
import { chanceOf } from "./standing";
import { plainMentions } from "./mentions";
import type { ContentRegistry } from "./registry";
import { allTables, rollTable } from "./tables";
import { addWorldDays, dateOf, dayNumber, eventsOn, fit, moonPhase, type WorldCalendar, type WorldDate, type WorldEvent } from "./worldCalendar";

/** Days of weather made and kept at most, and turns one scheme gets in one go. */
const WEATHER_DAYS = 400;
const MOST_TURNS = 1_000;
const MOST_SETBACKS = 300;

export const newScheme = (name: string, today: WorldDate): Scheme => ({ id: crypto.randomUUID(), name, steps: [], done: 0, every: 7, chance: 75, paused: false, swayed: false, last: today });
export const schemeOver = (s: Scheme) => s.done >= s.steps.length;

/** When a scheme gets its next turn; nothing when it's over, paused or empty. */
export const nextTurnOf = (cal: WorldCalendar, s: Scheme): WorldDate | undefined => (s.paused || schemeOver(s) ? undefined : addWorldDays(cal, fit(cal, s.last), s.every));

const stepEvent = (s: Scheme, date: WorldDate): WorldEvent => ({
  id: crypto.randomUUID(),
  date,
  // A title is short text everywhere it shows, so references become names.
  title: plainMentions(s.steps[s.done]),
  notes: "",
  yearly: false,
  shared: false,
  schemeId: s.id,
  ...(s.entryId ? { entryId: s.entryId } : {}),
});

/** A scheme's next step happens today, because the GM says so. People talk about it, given a `roll` to pick the words. */
export function stepNow(c: Campaign, id: string, roll?: Roller): Campaign {
  const cal = c.worldCalendar;
  const s = c.living.schemes.find((x) => x.id === id);
  if (!cal || !s || schemeOver(s)) return c;
  const today = fit(cal, cal.today);
  const event = stepEvent(s, today);
  const moved: Campaign = {
    ...c,
    worldCalendar: { ...cal, events: [...cal.events, event] },
    living: { ...c.living, schemes: c.living.schemes.map((x) => (x === s ? { ...s, done: s.done + 1, last: today } : x)) },
  };
  return roll ? addRumours(moved, draftRumours(event.title, knownNames(c), roll, today)) : moved;
}

/** The party got in the way: the scheme loses its last step and starts over on it. */
export function stepBack(c: Campaign, id: string): Campaign {
  const today = c.worldCalendar?.today;
  if (!today) return c;
  return { ...c, living: { ...c.living, schemes: c.living.schemes.map((x) => (x.id === id ? { ...x, done: Math.max(0, x.done - 1), last: today } : x)) } };
}

const weatherOf = (c: Campaign, reg: ContentRegistry, roll: Roller): string | undefined => {
  const table = allTables(c, reg).find((x) => x.key === c.living.weatherTable);
  const text = table
    ? rollTable(table, reg, roll)
        .map((r) => plainMentions(r.text))
        .filter(Boolean)
        .join(", ")
    : "";
  return text.slice(0, 300) || undefined;
};

export const weatherOn = (cal: WorldCalendar, living: LivingWorld, d: WorldDate): string | undefined => {
  const n = dayNumber(cal, d);
  return living.weather.find((w) => dayNumber(cal, w.date) === n)?.text;
};

/** Weather for the days from..to that have none yet (`again`: also for those that do). */
function withWeather(c: Campaign, cal: WorldCalendar, from: number, to: number, reg: ContentRegistry, roll: Roller, again = false): LivingWorld["weather"] {
  const days = new Map(c.living.weather.map((w) => [dayNumber(cal, w.date), w.text]));
  if (c.living.weatherTable)
    for (let n = Math.max(from, to - WEATHER_DAYS + 1); n <= to; n++) {
      if (days.has(n) && !again) continue;
      const text = weatherOf(c, reg, roll);
      if (text) days.set(n, text);
    }
  return [...days]
    .sort(([a], [b]) => a - b)
    .slice(-WEATHER_DAYS)
    .map(([n, text]) => ({ date: dateOf(cal, n), text }));
}

/** Where the weather comes from: a table's key, or nothing for no weather. Today gets its weather at once. */
export function setWeather(c: Campaign, table: string | undefined, reg: ContentRegistry, roll: Roller): Campaign {
  const next: Campaign = { ...c, living: { ...c.living, weatherTable: table } };
  return table ? rollWeather(next, reg, roll) : next;
}
/** Another weather for today. */
export function rollWeather(c: Campaign, reg: ContentRegistry, roll: Roller): Campaign {
  const cal = c.worldCalendar;
  if (!cal) return c;
  const today = dayNumber(cal, cal.today);
  return { ...c, living: { ...c.living, weather: withWeather(c, cal, today, today, reg, roll, true) } };
}

/** Moves today to another date. Forward, the world moves with it; back, only the date changes. */
export function passTime(c: Campaign, to: WorldDate, reg: ContentRegistry, roll: Roller): Campaign {
  const cal = c.worldCalendar;
  if (!cal) return c;
  const from = dayNumber(cal, cal.today);
  const today = fit(cal, to);
  const end = dayNumber(cal, today);
  if (end <= from) return { ...c, worldCalendar: { ...cal, today } };
  const events: WorldEvent[] = [];
  const setbacks = [...c.living.setbacks];
  const schemes = c.living.schemes.map((scheme) => {
    let s = scheme;
    for (let turn = 0; !s.paused && !schemeOver(s); turn++) {
      const due = dayNumber(cal, s.last) + s.every;
      if (due > end) break;
      if (turn === MOST_TURNS) {
        s = { ...s, last: today };
        break;
      }
      const date = dateOf(cal, due);
      if (roll(100) <= chanceOf(c, s)) {
        events.push(stepEvent(s, date));
        s = { ...s, done: s.done + 1, last: date };
      } else {
        setbacks.push({ schemeId: s.id, date });
        s = { ...s, last: date };
      }
    }
    return s;
  });
  const names = knownNames(c);
  const moved: Campaign = {
    ...c,
    worldCalendar: { ...cal, today, events: [...cal.events, ...events] },
    living: {
      ...c.living,
      schemes,
      setbacks: setbacks.slice(-MOST_SETBACKS),
      weather: withWeather(c, cal, from + 1, end, reg, roll),
      // Several stretches add up until the GM has read them.
      since: c.living.since && dayNumber(cal, c.living.since) < from ? c.living.since : cal.today,
    },
  };
  // The newest talk first, and only of what's recent: after years, nobody remembers how it began.
  const talk = events
    .slice(-10)
    .reverse()
    .flatMap((e) => draftRumours(e.title, names, roll, e.date));
  return finishDowntime(addRumours(moved, talk));
}

export interface Change {
  key: string;
  date: WorldDate;
  kind: "step" | "over" | "setback" | "event" | "holiday" | "full" | "new";
  /** What happened, or the scheme's or moon's name. */
  text: string;
  scheme?: string;
}

/** What changed after `from`, up to and with today, oldest first. */
export function changesSince(c: Pick<Campaign, "worldCalendar" | "living">, from: WorldDate): Change[] {
  const cal = c.worldCalendar;
  if (!cal) return [];
  const start = dayNumber(cal, from);
  const end = dayNumber(cal, cal.today);
  const within = (d: WorldDate) => {
    const n = dayNumber(cal, d);
    return n > start && n <= end;
  };
  const schemes = new Map(c.living.schemes.map((s) => [s.id, s]));
  const out: Change[] = [];
  const lastStep = new Map<string, string>();
  for (const e of cal.events) if (e.schemeId) lastStep.set(e.schemeId, e.id);
  for (const e of cal.events) {
    if (e.yearly || !within(e.date)) continue;
    const s = e.schemeId ? schemes.get(e.schemeId) : undefined;
    out.push({ key: e.id, date: fit(cal, e.date), kind: s ? (schemeOver(s) && lastStep.get(s.id) === e.id ? "over" : "step") : "event", text: e.title, ...(s ? { scheme: s.name } : {}) });
  }
  for (const b of c.living.setbacks) {
    const s = schemes.get(b.schemeId);
    if (s && within(b.date)) out.push({ key: `${b.schemeId}:${dayNumber(cal, b.date)}`, date: fit(cal, b.date), kind: "setback", text: s.name, scheme: s.name });
  }
  // Holidays and moons: the last stretch only, when the world slept for years.
  const yearly = { ...cal, events: cal.events.filter((e) => e.yearly) };
  for (let n = Math.max(start + 1, end - WEATHER_DAYS + 1); n <= end; n++) {
    const d = dateOf(cal, n);
    for (const e of eventsOn(yearly, d)) out.push({ key: `${e.id}:${n}`, date: d, kind: "holiday", text: e.title });
    cal.moons.forEach((m, i) => {
      // A moon this quick is always full and new.
      if (m.cycle < 4) return;
      const phase = moonPhase(cal, m, d);
      if ((phase === "full" || phase === "new") && moonPhase(cal, m, dateOf(cal, n - 1)) !== phase) out.push({ key: `moon${i}:${n}`, date: d, kind: phase, text: m.name });
    });
  }
  return out.sort((a, b) => dayNumber(cal, a.date) - dayNumber(cal, b.date));
}

/** The weather of those days, most common first. */
export function weatherSince(c: Pick<Campaign, "worldCalendar" | "living">, from: WorldDate): { text: string; days: number }[] {
  const cal = c.worldCalendar;
  if (!cal) return [];
  const start = dayNumber(cal, from);
  const end = dayNumber(cal, cal.today);
  const count = new Map<string, number>();
  for (const w of c.living.weather) {
    const n = dayNumber(cal, w.date);
    if (n > start && n <= end) count.set(w.text, (count.get(w.text) ?? 0) + 1);
  }
  return [...count].map(([text, days]) => ({ text, days })).sort((a, b) => b.days - a.days);
}
