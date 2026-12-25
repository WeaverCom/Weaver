/**
 * The world's own calendar: its months, weekdays, moons and holidays, today's date in the game, and what
 * happened when. Every year has the same length. Days are counted from the first day of year 0, so weekdays and
 * moons work out for any year, past or future. (When the group meets is another thing: core/schedule.ts.)
 */
import { z } from "zod";

/** A day in the world. `month` and `day` start at 1. */
export const WorldDate = z.object({ year: z.number().int().min(-1_000_000).max(1_000_000), month: z.number().int().min(1).max(100), day: z.number().int().min(1).max(1_000) });
export type WorldDate = z.infer<typeof WorldDate>;

export const WorldEvent = z.object({
  id: z.string().min(1),
  date: WorldDate,
  title: z.string().min(1).max(200),
  notes: z.string().max(10_000).default(""),
  /** The world entry it's about. */
  entryId: z.string().max(100).optional(),
  /** Comes back every year on that day: a holiday. */
  yearly: z.boolean().default(false),
  /** Players see it. */
  shared: z.boolean().default(false),
  /** A step of this scheme (core/livingWorld.ts). */
  schemeId: z.string().max(100).optional(),
});
export type WorldEvent = z.infer<typeof WorldEvent>;

export const WorldCalendar = z.object({
  months: z
    .array(z.object({ name: z.string().min(1).max(60), days: z.number().int().min(1).max(1_000) }))
    .min(1)
    .max(100),
  /** Names of the days of the week, in order. Empty: the world has no weeks. */
  weekdays: z.array(z.string().min(1).max(60)).max(50).default([]),
  /** `cycle`: days from one full moon to the next. `offset`: days since a full moon on the first day of year 0. */
  moons: z
    .array(z.object({ name: z.string().min(1).max(60), cycle: z.number().min(1).max(10_000), offset: z.number().min(0).max(10_000).default(0) }))
    .max(10)
    .default([]),
  /** Written after the year ("AR"). */
  era: z.string().max(40).default(""),
  today: WorldDate,
  events: z.array(WorldEvent).max(5_000).default([]),
});
export type WorldCalendar = z.infer<typeof WorldCalendar>;

/** Calendars to start from. The month names are plain on purpose: every GM renames them. */
export const CALENDAR_STARTS = {
  even: { months: 12, days: 30, week: 6 },
  ordinary: { months: [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], week: 7 },
} as const;

/** A new calendar. `monthName` and `dayName` give the names (from the reader's language). */
export function newWorldCalendar(start: keyof typeof CALENDAR_STARTS, monthName: (n: number) => string, dayName: (n: number) => string, moon: string): WorldCalendar {
  const s = CALENDAR_STARTS[start];
  const days = typeof s.months === "number" ? Array.from({ length: s.months }, () => ("days" in s ? s.days : 30)) : [...s.months];
  return WorldCalendar.parse({
    months: days.map((d, i) => ({ name: monthName(i + 1), days: d })),
    weekdays: Array.from({ length: s.week }, (_, i) => dayName(i + 1)),
    moons: [{ name: moon, cycle: start === "even" ? 30 : 29.5 }],
    today: { year: 1, month: 1, day: 1 },
  });
}

const mod = (a: number, n: number) => ((a % n) + n) % n;
export const yearLength = (cal: Pick<WorldCalendar, "months">) => cal.months.reduce((n, m) => n + m.days, 0);

/** The nearest day that exists: months may have been shortened or removed since the date was written. */
export function fit(cal: Pick<WorldCalendar, "months">, d: WorldDate): WorldDate {
  const month = Math.min(d.month, cal.months.length);
  return { year: d.year, month, day: Math.min(d.day, cal.months[month - 1].days) };
}

/** Days since the first day of year 0. */
export function dayNumber(cal: Pick<WorldCalendar, "months">, date: WorldDate): number {
  const d = fit(cal, date);
  return d.year * yearLength(cal) + cal.months.slice(0, d.month - 1).reduce((n, m) => n + m.days, 0) + d.day - 1;
}

export function dateOf(cal: Pick<WorldCalendar, "months">, n: number): WorldDate {
  const len = yearLength(cal);
  let left = mod(n, len);
  let month = 0;
  while (left >= cal.months[month].days) left -= cal.months[month++].days;
  return { year: Math.floor(n / len), month: month + 1, day: left + 1 };
}

export const addWorldDays = (cal: Pick<WorldCalendar, "months">, d: WorldDate, n: number): WorldDate => dateOf(cal, dayNumber(cal, d) + n);
export const sameDay = (cal: Pick<WorldCalendar, "months">, a: WorldDate, b: WorldDate) => dayNumber(cal, a) === dayNumber(cal, b);

/** Place in the week (0 = its first day), or undefined in a world without weeks. */
export const weekdayIndex = (cal: Pick<WorldCalendar, "months" | "weekdays">, d: WorldDate): number | undefined => (cal.weekdays.length ? mod(dayNumber(cal, d), cal.weekdays.length) : undefined);

export const PHASES = ["full", "waning", "new", "waxing"] as const;
export type Phase = (typeof PHASES)[number];
/** The phase of a moon that day. Full and new are the days nearest to them; the rest is waning or waxing. */
export function moonPhase(cal: Pick<WorldCalendar, "months">, moon: WorldCalendar["moons"][number], d: WorldDate): Phase {
  const age = mod(dayNumber(cal, d) + moon.offset, moon.cycle);
  const near = (at: number) => Math.min(Math.abs(age - at), moon.cycle - Math.abs(age - at)) <= 0.5;
  if (near(0)) return "full";
  if (near(moon.cycle / 2)) return "new";
  return age < moon.cycle / 2 ? "waning" : "waxing";
}

export const eventsOn = (cal: WorldCalendar, d: WorldDate): WorldEvent[] =>
  cal.events.filter((e) => {
    const at = fit(cal, e.date);
    return e.yearly ? at.month === d.month && at.day === d.day : sameDay(cal, at, d);
  });

/** "3 Rainfall, 1204 AR" */
export const worldDateText = (cal: Pick<WorldCalendar, "months" | "era">, date: WorldDate): string => {
  const d = fit(cal, date);
  return `${d.day} ${cal.months[d.month - 1].name}, ${d.year}${cal.era ? ` ${cal.era}` : ""}`;
};

/** What players get: the calendar and the events shared with them. */
export const sharedCalendar = (cal: WorldCalendar, veiled = false): WorldCalendar => ({ ...cal, events: veiled ? [] : cal.events.filter((e) => e.shared).map(({ schemeId: _, ...e }) => e) });

export interface Moment {
  id: string;
  date: WorldDate;
  title: string;
  notes: string;
  kind: "event" | "session";
  entryId?: string;
  shared?: boolean;
}
/** The campaign's timeline, oldest first: events of one day only (not holidays), and the sessions with a date in the world. */
export function timeline(cal: WorldCalendar, sessions: { id: string; title: string; notes: string; worldDate?: WorldDate }[] = []): Moment[] {
  const out: Moment[] = [
    ...cal.events
      .filter((e) => !e.yearly)
      .map((e): Moment => ({ id: e.id, date: fit(cal, e.date), title: e.title, notes: e.notes, kind: "event", shared: e.shared, ...(e.entryId ? { entryId: e.entryId } : {}) })),
    ...sessions.flatMap((s): Moment[] => (s.worldDate ? [{ id: s.id, date: fit(cal, s.worldDate), title: s.title, notes: s.notes, kind: "session" }] : [])),
  ];
  return out.sort((a, b) => dayNumber(cal, a.date) - dayNumber(cal, b.date) || a.title.localeCompare(b.title));
}
