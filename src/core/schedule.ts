/**
 * When the group plays: booked sessions, and polls in which the GM asks everyone when they can.
 *
 * - The GM writes the polls and the booked sessions (Campaign.schedule), with their own answer in the poll.
 * - A player's device writes only that player's characters, so a player's answer (free and busy times, votes,
 *   dates they suggest) is kept on their character (Character.replies) and reaches the GM's device with it.
 *   The GM's device puts every answer on the campaign's board, so the whole group sees them.
 *
 * Every time is a moment in UTC, so each person reads it in their own time zone. A suggested date is worked
 * out to be invalid, never saved as such: change the answer that stood in its way and it's valid again. In the
 * same way a thumbs up counts as a thumbs down while its owner is busy then, and is a thumbs up again after.
 */
import { z } from "zod";

const Moment = z.string().refine((s) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(s) && !Number.isNaN(Date.parse(s)));
const Id = z.string().min(1).max(100);
const Minutes = z.number().int().min(30).max(1440);

/** A stretch of time someone marked. */
export const Slot = z.object({ start: Moment, end: Moment, free: z.boolean() });
export type Slot = z.infer<typeof Slot>;

/** A date someone suggests to play. */
export const Suggestion = z.object({ id: Id, start: Moment });
export type Suggestion = z.infer<typeof Suggestion>;

/** One person's answer to a poll. */
const answer = {
  slots: z.array(Slot).max(1000).default([]),
  /** By the suggestion's id. */
  votes: z.record(z.string().max(100), z.enum(["up", "down"])).default({}),
  suggestions: z.array(Suggestion).max(20).default([]),
};
export const Answer = z.object(answer);
export type Answer = z.infer<typeof Answer>;
export const NO_ANSWER: Answer = { slots: [], votes: {}, suggestions: [] };

/** An answer kept on a player's character. */
export const PollReply = z.object({ pollId: Id, ...answer, at: z.string() });
export type PollReply = z.infer<typeof PollReply>;

/** The GM asks when everyone can play. */
export const Poll = z.object({
  id: Id,
  /** What the GM asks, in their words. */
  title: z.string().max(200).default(""),
  /** How long the session should last. */
  minutes: Minutes.default(240),
  /** The times a session may be booked in: one stretch per day, in order. */
  windows: z
    .array(z.object({ start: Moment, end: Moment }))
    .min(1)
    .max(62),
  gm: Answer.default(NO_ANSWER),
  /** No more answers: a session was booked from it, or the GM closed it. */
  closed: z.boolean().default(false),
  createdAt: z.string(),
});
export type Poll = z.infer<typeof Poll>;

/** A session with a date. */
export const Booking = z.object({
  id: Id,
  title: z.string().max(200).default(""),
  start: Moment,
  minutes: Minutes.default(240),
  note: z.string().max(2000).default(""),
});
export type Booking = z.infer<typeof Booking>;

export const Schedule = z.object({ polls: z.array(Poll).max(50).default([]), bookings: z.array(Booking).max(1000).default([]) });
export type Schedule = z.infer<typeof Schedule>;
export const EMPTY_SCHEDULE: Schedule = { polls: [], bookings: [] };

const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
const ms = (s: string) => Date.parse(s);
const iso = (n: number) => new Date(n).toISOString();
export const endOf = (x: { start: string; minutes: number }) => iso(ms(x.start) + x.minutes * MINUTE);

/** Marks a stretch as free or busy, or clears it (`free` undefined). What was marked there before goes; the rest stays. */
export function mark(slots: readonly Slot[], start: string, end: string, free: boolean | undefined): Slot[] {
  const [from, to] = [ms(start), ms(end)];
  const parts = slots.flatMap((s) => {
    const [a, b] = [ms(s.start), ms(s.end)];
    if (b <= from || a >= to) return [{ a, b, free: s.free }];
    return [
      { a, b: from, free: s.free },
      { a: to, b, free: s.free },
    ].filter((x) => x.b > x.a);
  });
  if (free !== undefined && to > from) parts.push({ a: from, b: to, free });
  parts.sort((x, y) => x.a - y.a);
  const out: typeof parts = [];
  for (const p of parts) {
    const last = out[out.length - 1];
    if (last && last.free === p.free && last.b >= p.a) last.b = Math.max(last.b, p.b);
    else out.push({ ...p });
  }
  return out.map((p) => ({ start: iso(p.a), end: iso(p.b), free: p.free }));
}

/** What someone said about a stretch: busy when any of it is, free only when all of it is. */
export function during(slots: readonly Slot[], start: string, end: string): "free" | "busy" | undefined {
  const [from, to] = [ms(start), ms(end)];
  if (slots.some((s) => !s.free && ms(s.start) < to && ms(s.end) > from)) return "busy";
  let reached = from;
  for (const s of slots.filter((x) => x.free).sort((a, b) => ms(a.start) - ms(b.start))) if (ms(s.start) <= reached) reached = Math.max(reached, ms(s.end));
  return reached >= to ? "free" : undefined;
}

/** Someone taking part in a poll. */
export interface Person {
  /** "gm", or their character's id. */
  id: string;
  name: string;
  answer: Answer;
  /** They have said something. */
  answered: boolean;
}

export const hasAnswered = (a: Answer) => a.slots.length > 0 || a.suggestions.length > 0 || Object.keys(a.votes).length > 0;

/** Why a suggested date can't be: who is busy, who voted against it, or that it's outside the times asked for. */
export interface Verdict {
  suggestion: Suggestion;
  by: Person;
  up: Person[];
  down: Person[];
  /** Those of `down` who gave a thumbs up, but are busy then. */
  turned: Person[];
  busy: Person[];
  /** Free the whole time. */
  free: Person[];
  outside: boolean;
  valid: boolean;
}

export const inWindows = (poll: Pick<Poll, "windows">, start: string, minutes: number) => {
  const [from, to] = [ms(start), ms(start) + minutes * MINUTE];
  return poll.windows.some((w) => ms(w.start) <= from && ms(w.end) >= to);
};

/**
 * When a session suggested by picking the time `at` starts: then, or as late as still fits in that day's times.
 * Undefined when it doesn't fit or would have started already.
 */
export function startAt(poll: Pick<Poll, "windows" | "minutes">, at: string, now = Date.now()): string | undefined {
  const w = poll.windows.find((x) => ms(x.start) <= ms(at) && ms(at) < ms(x.end));
  if (!w) return undefined;
  const start = Math.min(ms(at), ms(w.end) - poll.minutes * MINUTE);
  return start < ms(w.start) || start < now ? undefined : iso(start);
}

/** Stretches of time as columns side by side: each one's place (`lane`) among those it overlaps with (`lanes`). */
export function sideBySide<T extends { start: string; end: string }>(items: readonly T[]): (T & { lane: number; lanes: number })[] {
  const out: (T & { lane: number; lanes: number })[] = [];
  let group: typeof out = [];
  /** When each lane of the group is free again. */
  let ends: number[] = [];
  for (const item of [...items].sort((a, b) => ms(a.start) - ms(b.start))) {
    if (ends.every((e) => e <= ms(item.start))) [group, ends] = [[], []];
    const free = ends.findIndex((e) => e <= ms(item.start));
    const lane = free < 0 ? ends.length : free;
    ends[lane] = ms(item.end);
    const placed = { ...item, lane, lanes: 1 };
    group.push(placed);
    out.push(placed);
    for (const x of group) x.lanes = ends.length;
  }
  return out;
}

/** Every suggested date with what the group makes of it: the valid ones first, best liked on top. */
export function verdicts(poll: Poll, people: readonly Person[]): Verdict[] {
  const seen = new Set<string>();
  return people
    .flatMap((by) => by.answer.suggestions.map((suggestion) => ({ by, suggestion })))
    .filter(({ suggestion }) => !seen.has(suggestion.id) && seen.add(suggestion.id))
    .map(({ by, suggestion }) => {
      const end = endOf({ start: suggestion.start, minutes: poll.minutes });
      const said = (what: "free" | "busy") => people.filter((p) => during(p.answer.slots, suggestion.start, end) === what);
      // Suggesting a date is a vote for it, until its author says otherwise.
      const vote = (p: Person) => p.answer.votes[suggestion.id] ?? (p.id === by.id ? "up" : undefined);
      const busy = said("busy");
      const liked = people.filter((p) => vote(p) === "up");
      const turned = liked.filter((p) => busy.includes(p));
      const down = people.filter((p) => vote(p) === "down" || turned.includes(p));
      const outside = !inWindows(poll, suggestion.start, poll.minutes);
      return { suggestion, by, up: liked.filter((p) => !turned.includes(p)), down, turned, busy, free: said("free"), outside, valid: !down.length && !busy.length && !outside };
    })
    .sort((a, b) => Number(b.valid) - Number(a.valid) || b.up.length - a.up.length || b.free.length - a.free.length || ms(a.suggestion.start) - ms(b.suggestion.start));
}

/**
 * The best times nobody has suggested yet: nobody is busy, and as many as possible said they're free. One per
 * day at most, and none on a day that already has a date everyone can make, so the group gets real alternatives.
 */
export function bestTimes(poll: Poll, people: readonly Person[], count = 3, now = Date.now()): { start: string; free: number }[] {
  const taken = new Set(people.flatMap((p) => p.answer.suggestions.map((s) => ms(s.start))));
  const fine = verdicts(poll, people).filter((v) => v.valid);
  const best = poll.windows.flatMap((w) => {
    if (fine.some((v) => v.suggestion.start >= w.start && v.suggestion.start < w.end)) return [];
    let top: { start: string; free: number } | undefined;
    for (let at = ms(w.start); at + poll.minutes * MINUTE <= ms(w.end); at += HOUR) {
      if (at < now || taken.has(at)) continue;
      const said = people.map((p) => during(p.answer.slots, iso(at), iso(at + poll.minutes * MINUTE)));
      if (said.includes("busy")) continue;
      const free = said.filter((x) => x === "free").length;
      if (free && free > (top?.free ?? 0)) top = { start: iso(at), free };
    }
    return top ? [top] : [];
  });
  return best.sort((a, b) => b.free - a.free || ms(a.start) - ms(b.start)).slice(0, count);
}

/** One stretch per chosen day, between two hours (24 and over: past midnight), in this device's time zone. */
export function windowsFor(from: string, to: string, days: readonly number[], fromHour: number, toHour: number): Poll["windows"] {
  const [y, m, d] = from.split("-").map(Number);
  const out: Poll["windows"] = [];
  for (let i = 0; i < 62; i++) {
    const day = new Date(y, m - 1, d + i);
    if (Number.isNaN(day.getTime()) || dayKey(day) > to) break;
    if (!days.includes(day.getDay()) || toHour <= fromHour) continue;
    const at = (hour: number) => new Date(y, m - 1, d + i, hour).toISOString();
    out.push({ start: at(fromHour), end: at(toHour) });
  }
  return out;
}

/** A date's day on this device, as YYYY-MM-DD. */
export const dayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** The weeks of a month's page, each day as a Date at noon (so clock changes can't move it). `first`: 0 Sunday, 1 Monday… */
export function monthPage(year: number, month: number, first: number): Date[][] {
  const lead = (new Date(year, month, 1).getDay() - first + 7) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: Math.ceil((lead + days) / 7) }, (_, w) => Array.from({ length: 7 }, (_, d) => new Date(year, month, 1 - lead + w * 7 + d, 12)));
}

/** The next booked session that hasn't ended. */
export const nextBooking = (s: Schedule, now = Date.now()): Booking | undefined => s.bookings.filter((b) => ms(endOf(b)) > now).sort((a, b) => ms(a.start) - ms(b.start))[0];

/** `replies` with this poll's answer replaced. Answers to polls the campaign no longer has are dropped. */
export function withReply(replies: readonly PollReply[], pollId: string, next: Answer, polls: readonly { id: string }[]): PollReply[] {
  const known = new Set(polls.map((p) => p.id));
  return [...replies.filter((r) => r.pollId !== pollId && known.has(r.pollId)), { pollId, ...next, at: new Date().toISOString() }];
}
