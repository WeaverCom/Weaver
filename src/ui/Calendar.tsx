/**
 * A campaign's calendar: the month with booked sessions and suggested dates, and the GM's polls on when
 * everyone can play. The GM says when they can first, then asks the players. See core/schedule.ts for what
 * is kept where and when a suggested date counts as invalid.
 */
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import {
  CalendarCheck,
  CalendarPlus,
  CalendarX,
  Check,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  ExternalLink,
  FileDown,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from "lucide-react";
import { linkedOnline, type Campaign } from "../core/campaign";
import type { Character } from "../core/character";
import { googleCalendarLink, sessionFile } from "../core/calendarExport";
import { boardOf } from "../core/party";
import {
  bestTimes,
  dayKey,
  during,
  endOf,
  hasAnswered,
  HOUR,
  inWindows,
  mark,
  monthPage,
  nextBooking,
  NO_ANSWER,
  sideBySide,
  startAt,
  verdicts,
  windowsFor,
  withReply,
  type Answer,
  type Booking,
  type Person,
  type Poll,
  type Schedule,
  type Slot,
  type Verdict,
} from "../core/schedule";
import { Button, Chip, cx, Disclosure, Field, inputClass, Note, SelectBox } from "./kit";
import { ask } from "./confirm";
import { saveTextFile } from "../platform/files";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { getLocale, t, tn } from "@/i18n";

const MINUTE = 60_000;
const fmtDay = (d: Date) => d.toLocaleDateString(getLocale(), { weekday: "short", day: "numeric", month: "short" });
const fmtTime = (d: Date) => d.toLocaleTimeString(getLocale(), { hour: "numeric", minute: "2-digit" });
/** Short, for the side of the hours: "6 PM" where clocks have twelve hours. */
const fmtHour = (d: Date) =>
  d.getMinutes() || !new Intl.DateTimeFormat(getLocale(), { hour: "numeric" }).resolvedOptions().hour12 ? fmtTime(d) : d.toLocaleTimeString(getLocale(), { hour: "numeric" });
const fmtHours = (minutes: number) => new Intl.NumberFormat(getLocale(), { style: "unit", unit: "hour", unitDisplay: "long" }).format(minutes / 60);
const fmtSpan = (x: { start: string; minutes: number }) => `${fmtTime(new Date(x.start))} – ${fmtTime(new Date(endOf(x)))}`;
const names = (people: readonly Person[]) => new Intl.ListFormat(getLocale()).format(people.map((p) => p.name));
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);

/** The first day of the week where this device is: 0 Sunday, 1 Monday… */
function firstWeekday(): number {
  try {
    const l = new Intl.Locale(navigator.language) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    return ((l.getWeekInfo?.() ?? l.weekInfo)?.firstDay ?? 1) % 7;
  } catch {
    return 1;
  }
}

const DURATIONS = [60, 90, 120, 150, 180, 210, 240, 300, 360, 420, 480, 600, 720];
const durationOptions = (now: number) => [...new Set([...DURATIONS, now])].sort((a, b) => a - b).map((m) => ({ value: String(m), label: fmtHours(m) }));

/** The player's character that answers for them. */
const answering = (mine: readonly Character[], pollId?: string) => mine.find((c) => c.replies.some((r) => r.pollId === pollId)) ?? mine.find((c) => c.status === "active") ?? mine[0];

/** Everyone in a poll, this device's person first. */
function peopleIn(c: Campaign, poll: Poll, mine: readonly Character[]): Person[] {
  const person = (id: string, name: string, answer: Answer): Person => ({ id, name, answer, answered: hasAnswered(answer) });
  const dm = c.role === "dm";
  const me = dm ? undefined : answering(mine, poll.id);
  const board = boardOf(c);
  const away = new Set(dm ? c.party.filter((p) => p.status !== "active").map((p) => p.id) : []);
  const own = new Set(dm ? [] : mine.map((m) => m.id));
  const others = board.members
    .filter((m) => !own.has(m.id))
    .map((m) => person(m.id, m.name, board.replies.find((r) => r.by === m.id && r.pollId === poll.id) ?? NO_ANSWER))
    .filter((p) => p.answered || !away.has(p.id));
  const gm = person("gm", dm ? t("You") : t("GM"), poll.gm);
  if (dm || !me) return [gm, ...others];
  return [person(me.id, t("You"), me.replies.find((r) => r.pollId === poll.id) ?? NO_ANSWER), gm, ...others];
}

/** Polls the player hasn't answered yet. */
export const pollsToAnswer = (c: Campaign, mine: readonly Character[]): Poll[] =>
  c.role === "dm" || !mine.length ? [] : c.schedule.polls.filter((p) => !p.closed && !mine.some((m) => m.replies.some((r) => r.pollId === p.id && hasAnswered(r))));

/** The next session and, for players, a question that waits for their answer: on the campaign's first page. */
export function CalendarNotices({ campaign: c, mine, onGo }: { campaign: Campaign; mine: Character[]; onGo: () => void }) {
  const next = nextBooking(c.schedule);
  const waiting = pollsToAnswer(c, mine).length > 0;
  if (!next && !waiting) return null;
  return (
    <div className="flex flex-col gap-2">
      {waiting && (
        <Note tone="warn">
          <span className="flex flex-wrap items-center gap-3">
            {t("Your GM asks when you can play.")}
            <Button size="sm" onClick={onGo}>
              {t("Answer")}
            </Button>
          </span>
        </Note>
      )}
      {next && (
        <button type="button" onClick={onGo} className="flex items-center gap-3 rounded-lg border border-gold/50 bg-gold-wash/50 px-4 py-3 text-left hover:border-gold">
          <CalendarCheck aria-hidden className="size-5 shrink-0 text-gold" />
          <span className="min-w-0">
            <span className="block text-sm text-ink-soft">{next.title || t("Next session")}</span>
            <span className="block font-serif text-lg leading-tight font-bold">
              {fmtDay(new Date(next.start))}, {fmtSpan(next)}
            </span>
          </span>
        </button>
      )}
    </div>
  );
}

/** A booked session, to show beside the hours asked about. `campaign`: the other campaign it's from. */
interface Planned {
  booking: Booking;
  campaign?: string;
}

export function CalendarSection({
  campaign: c,
  campaigns,
  mine,
  onSave,
  onUpdateCharacter,
}: {
  campaign: Campaign;
  /** Every campaign on this device: their sessions show beside the hours, only here. */
  campaigns: Campaign[];
  mine: Character[];
  onSave: (c: Campaign) => void;
  onUpdateCharacter: (c: Character) => void;
}) {
  const dm = c.role === "dm";
  const [day, setDay] = useState(() => dayKey(new Date()));
  const [asking, setAsking] = useState(false);
  const [booking, setBooking] = useState<{ value: Booking; pollId?: string } | null>(null);
  const save = (patch: Partial<Schedule>) => onSave({ ...c, schedule: { ...c.schedule, ...patch } });
  const setPoll = (p: Poll) => save({ polls: c.schedule.polls.map((x) => (x.id === p.id ? p : x)) });

  const planned: Planned[] = [
    ...c.schedule.bookings.map((booking) => ({ booking })),
    ...campaigns.filter((x) => x.id !== c.id).flatMap((x) => x.schedule.bookings.map((booking) => ({ booking, campaign: x.name || t("Another campaign") }))),
  ];

  const open = c.schedule.polls.filter((p) => !p.closed).reverse();
  const closed = c.schedule.polls.filter((p) => p.closed).reverse();
  const views = open.map((poll) => {
    const people = peopleIn(c, poll, mine);
    const me = dm ? people[0] : people.find((p) => mine.some((m) => m.id === p.id));
    const answer = (next: Answer) => {
      if (dm) return setPoll({ ...poll, gm: next });
      const ch = answering(mine, poll.id);
      if (ch) onUpdateCharacter({ ...ch, replies: withReply(ch.replies, poll.id, next, c.schedule.polls), updatedAt: new Date().toISOString() });
    };
    const book = dm ? (v: Verdict) => setBooking({ value: { id: crypto.randomUUID(), title: poll.title, start: v.suggestion.start, minutes: poll.minutes, note: "" }, pollId: poll.id }) : undefined;
    return { poll, people, me, answer, book, dates: verdicts(poll, people) };
  });

  function saveBooking(value: Booking) {
    const known = c.schedule.bookings.some((b) => b.id === value.id);
    save({
      bookings: known ? c.schedule.bookings.map((b) => (b.id === value.id ? value : b)) : [...c.schedule.bookings, value],
      polls: c.schedule.polls.map((p) => (p.id === booking?.pollId ? { ...p, closed: true } : p)),
    });
    setDay(dayKey(new Date(value.start)));
    setBooking(null);
  }

  if (asking)
    return (
      <AskForm
        planned={planned}
        onCancel={() => setAsking(false)}
        onAsk={(poll) => {
          save({ polls: [...c.schedule.polls, poll] });
          setAsking(false);
        }}
      />
    );

  const sessions = c.schedule.bookings.filter((b) => dayKey(new Date(b.start)) === day).sort((a, b) => a.start.localeCompare(b.start));
  const suggested = views.flatMap((v) => v.dates.filter((d) => dayKey(new Date(d.suggestion.start)) === day).map((verdict) => ({ ...v, verdict })));
  const shownDay = new Date(`${day}T12:00`);

  return (
    <div className="@container">
      <div className="grid gap-6 @xl:grid-cols-[15.5rem_minmax(0,1fr)] @xl:gap-5 @4xl:grid-cols-[19rem_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <Month day={day} onDay={setDay} bookings={c.schedule.bookings} polls={views} />
          <section aria-label={t("Selected day")} className="flex flex-col gap-2">
            <h4 className="font-serif text-lg font-bold">{shownDay.toLocaleDateString(getLocale(), { weekday: "long", day: "numeric", month: "long" })}</h4>
            {sessions.map((b) => (
              <article key={b.id} className="flex items-start gap-2 rounded-lg border border-gold/50 bg-gold-wash/50 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="font-medium break-words">{b.title || t("Session")}</p>
                  <p className="text-sm text-ink-soft">{fmtSpan(b)}</p>
                  {b.note && <p className="mt-1 text-sm break-words whitespace-pre-line">{b.note}</p>}
                </div>
                <span className="-mr-1 flex shrink-0">
                  <AddToCalendar booking={b} campaign={c.name} />
                  {dm && (
                    <>
                      <IconButton label={t("Edit session")} onClick={() => setBooking({ value: b })}>
                        <Pencil className="size-4" />
                      </IconButton>
                      <IconButton
                        label={t("Delete session")}
                        onClick={async () => {
                          if (await ask({ title: t("Delete {name}?", { name: b.title || t("this session") }), action: t("Delete session"), danger: true }))
                            save({ bookings: c.schedule.bookings.filter((x) => x.id !== b.id) });
                        }}
                      >
                        <Trash2 className="size-4" />
                      </IconButton>
                    </>
                  )}
                </span>
              </article>
            ))}
            {suggested.length > 0 && (
              <ul className="flex flex-col gap-2">
                {suggested.map((s) => (
                  <DateRow key={s.verdict.suggestion.id} verdict={s.verdict} minutes={s.poll.minutes} me={s.me} onAnswer={s.answer} onBook={s.book} />
                ))}
              </ul>
            )}
            {!sessions.length && !suggested.length && <p className="text-sm text-ink-soft">{t("Nothing planned.")}</p>}
            {dm && (
              <div>
                <Button
                  size="sm"
                  onClick={() => setBooking({ value: { id: crypto.randomUUID(), title: "", start: new Date(`${day}T19:00`).toISOString(), minutes: views[0]?.poll.minutes ?? 240, note: "" } })}
                >
                  <CalendarPlus /> {t("Schedule a session")}
                </Button>
              </div>
            )}
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          {dm && (
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" onClick={() => setAsking(true)}>
                <Plus /> {t("Ask when everyone can play")}
              </Button>
              {!open.length && <p className="text-sm text-ink-soft">{t("Say when you can, then your players answer.")}</p>}
            </div>
          )}
          {!dm && !open.length && <p className="text-ink-soft">{t("Your GM isn't asking for dates right now.")}</p>}
          {!dm && open.length > 0 && !mine.length && <Note>{t("Add a character to this campaign (Your characters) to answer.")}</Note>}
          {!linkedOnline(c.link) && open.length > 0 && (dm || mine.length > 0) && (
            <Note>{dm ? t("Share the campaign file so your players can answer; they send you their character files.") : t("When you're done, send your character file to your GM.")}</Note>
          )}
          {views.map((v) => (
            <section key={v.poll.id} aria-label={v.poll.title || t("Next session")} className="flex flex-col gap-4 rounded-lg border border-line p-4 max-md:p-3">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <h4 className="font-serif text-xl leading-tight font-bold break-words">{v.poll.title || t("Next session")}</h4>
                  <p className="text-sm text-ink-soft">
                    {fmtRange(v.poll)}, {t("about {duration}", { duration: fmtHours(v.poll.minutes) })}
                  </p>
                </div>
                {dm && <PollMenu poll={v.poll} onChange={setPoll} onDelete={() => save({ polls: c.schedule.polls.filter((p) => p.id !== v.poll.id) })} />}
              </div>
              <AnswerEditor poll={v.poll} people={v.people} me={v.me} dates={v.dates} planned={planned} onAnswer={v.answer} onBook={v.book} />
            </section>
          ))}
          {closed.length > 0 && (
            <Disclosure summary={t("Earlier questions")}>
              <ul className="flex flex-col gap-1">
                {closed.map((p) => (
                  <li key={p.id} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="font-medium break-words">{p.title || t("Next session")}</span> <span className="text-ink-soft">{fmtRange(p)}</span>
                    </span>
                    {dm && <PollMenu poll={p} onChange={setPoll} onDelete={() => save({ polls: c.schedule.polls.filter((x) => x.id !== p.id) })} />}
                  </li>
                ))}
              </ul>
            </Disclosure>
          )}
        </div>
      </div>
      {booking && <BookingDialog key={booking.value.id} value={booking.value} onClose={() => setBooking(null)} onSave={saveBooking} />}
    </div>
  );
}

const fmtRange = (p: Pick<Poll, "windows">) => {
  const [a, b] = [new Date(p.windows[0].start), new Date(p.windows[p.windows.length - 1].start)];
  return dayKey(a) === dayKey(b) ? fmtDay(a) : `${fmtDay(a)} – ${fmtDay(b)}`;
};

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="grid size-8 place-items-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink">
      {children}
    </button>
  );
}

/** Puts a copy of a booked session in the person's own calendar. */
function AddToCalendar({ booking: b, campaign }: { booking: Booking; campaign: string }) {
  const title = [campaign, b.title || t("Session")].filter(Boolean).join(": ");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={t("Add to your calendar")} title={t("Add to your calendar")} className="grid size-8 place-items-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink">
        <CalendarPlus className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-max">
        <DropdownMenuItem asChild>
          <a href={googleCalendarLink(b, title)} target="_blank" rel="noopener noreferrer">
            <ExternalLink /> {t("Google Calendar")}
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => void saveTextFile(`weaver-session-${dayKey(new Date(b.start))}.ics`, sessionFile(b, title), { name: t("Calendar file (.ics)"), ext: "ics", mime: "text/calendar" })}
        >
          <FileDown /> {t("Calendar file (.ics)")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PollMenu({ poll, onChange, onDelete }: { poll: Poll; onChange: (p: Poll) => void; onDelete: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="quiet" aria-label={t("Question options")} className="px-2">
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => onChange({ ...poll, closed: !poll.closed })}>
          {poll.closed ? <LockOpen /> : <Lock />} {poll.closed ? t("Ask again") : t("Stop asking")}
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          onSelect={async () => {
            if (await ask({ title: t("Delete this question?"), body: t("Everyone's answers to it go too."), action: t("Delete question"), danger: true })) onDelete();
          }}
        >
          <Trash2 /> {t("Delete question")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The month: booked days filled in gold, days the GM asks about washed, a mark for each suggested date. */
function Month({ day, onDay, bookings, polls }: { day: string; onDay: (day: string) => void; bookings: Booking[]; polls: { poll: Poll; dates: Verdict[] }[] }) {
  const selected = new Date(`${day}T12:00`);
  const [year, month] = [selected.getFullYear(), selected.getMonth()];
  const first = firstWeekday();
  const weeks = monthPage(year, month, first);
  const today = dayKey(new Date());
  const booked = new Set(bookings.map((b) => dayKey(new Date(b.start))));
  const asked = new Set(polls.flatMap((p) => p.poll.windows.map((w) => dayKey(new Date(w.start)))));
  const dates = polls.flatMap((p) => p.dates);
  const box = useRef<HTMLDivElement>(null);
  const go = (d: Date, focus = false) => {
    onDay(dayKey(d));
    if (focus) requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-day="${dayKey(d)}"]`)?.focus());
  };
  const step = (n: number) => go(new Date(year, month + n, Math.min(selected.getDate(), new Date(year, month + n + 1, 0).getDate()), 12));
  const onKey = (e: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!by) return;
    e.preventDefault();
    go(addDays(selected, by), true);
  };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1">
        <h4 aria-live="polite" className="min-w-0 flex-1 font-serif text-xl leading-tight font-bold first-letter:uppercase">
          {selected.toLocaleDateString(getLocale(), { month: "long", year: "numeric" })}
        </h4>
        {day !== today && (
          <Button size="sm" variant="quiet" onClick={() => go(new Date())}>
            {t("Today")}
          </Button>
        )}
        <IconButton label={t("Previous month")} onClick={() => step(-1)}>
          <ChevronLeft className="size-4" />
        </IconButton>
        <IconButton label={t("Next month")} onClick={() => step(1)}>
          <ChevronRight className="size-4" />
        </IconButton>
      </div>
      <div ref={box} role="group" aria-label={t("Calendar")} onKeyDown={onKey} className="grid grid-cols-7 gap-1">
        {weeks[0].map((d) => (
          <span key={d.getDay()} aria-hidden className="text-center text-xs whitespace-nowrap text-ink-soft">
            <span className="@max-3xs:hidden">{d.toLocaleDateString(getLocale(), { weekday: "short" })}</span>
            <span className="@3xs:hidden">{d.toLocaleDateString(getLocale(), { weekday: "narrow" })}</span>
          </span>
        ))}
        {weeks.flat().map((d) => {
          const key = dayKey(d);
          const here = dates.filter((x) => dayKey(new Date(x.suggestion.start)) === key);
          const valid = here.filter((x) => x.valid).length;
          const invalid = here.length - valid;
          const said = [
            d.toLocaleDateString(getLocale(), { weekday: "long", day: "numeric", month: "long" }),
            booked.has(key) && t("session booked"),
            valid > 0 && tn(valid, "{n} suggested date", "{n} suggested dates"),
            invalid > 0 && tn(invalid, "{n} invalid date", "{n} invalid dates"),
          ].filter(Boolean);
          return (
            <button
              key={key}
              type="button"
              data-day={key}
              tabIndex={key === day ? 0 : -1}
              aria-pressed={key === day}
              aria-current={key === today ? "date" : undefined}
              aria-label={said.join(", ")}
              onClick={() => go(d)}
              className={cx(
                "flex h-10 flex-col items-center justify-center gap-0.5 rounded-md border border-transparent text-sm leading-none tabular-nums transition-colors hover:border-indigo/60",
                d.getMonth() !== month && "text-ink-soft",
                asked.has(key) && "bg-indigo-wash/70",
                booked.has(key) && "bg-gold-fill/30 border-gold font-bold",
                key === today && "font-bold text-indigo underline decoration-2 underline-offset-2",
                key === day && "ring-2 ring-indigo",
              )}
            >
              {d.getDate()}
              {here.length > 0 && (
                <span aria-hidden className="flex h-2 items-center gap-0.5">
                  {valid > 0 && <span className="size-2 rounded-full bg-moss" />}
                  {invalid > 0 && <X className="size-2.5 text-madder" strokeWidth={4} />}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const MAX_SUGGESTIONS = 20;

const takeBack = (a: Answer, id: string): Answer => {
  const { [id]: _, ...votes } = a.votes;
  return { ...a, votes, suggestions: a.suggestions.filter((s) => s.id !== id) };
};

/** One person's answer to a poll: when they can, and the suggested dates with everyone's thumbs. */
function AnswerEditor({
  poll,
  people,
  me,
  dates,
  planned,
  onAnswer,
  onBook,
}: {
  poll: Poll;
  people: Person[];
  me: Person | undefined;
  dates: Verdict[];
  planned: Planned[];
  onAnswer: (a: Answer) => void;
  onBook?: (v: Verdict) => void;
}) {
  /** Suggests a date; picking your own suggestion again takes it back. */
  const suggest = (start: string) => {
    if (!me) return;
    const same = dates.find((d) => Date.parse(d.suggestion.start) === Date.parse(start));
    if (same) {
      if (same.by.id === me.id) onAnswer(takeBack(me.answer, same.suggestion.id));
    } else if (me.answer.suggestions.length < MAX_SUGGESTIONS) onAnswer({ ...me.answer, suggestions: [...me.answer.suggestions, { id: crypto.randomUUID(), start }] });
  };
  const waiting = people.filter((p) => !p.answered);
  const best = me && people.length > 1 && me.answer.suggestions.length < MAX_SUGGESTIONS ? bestTimes(poll, people) : [];
  return (
    <>
      <Times poll={poll} people={people} me={me} dates={dates} planned={planned} onChange={(slots) => me && onAnswer({ ...me.answer, slots })} onSuggest={suggest} />
      {(dates.length > 0 || best.length > 0) && (
        <div className="flex flex-col gap-2">
          <h5 className="font-serif text-lg font-bold">{t("Suggested dates")}</h5>
          {dates.length > 0 && (
            <ul className="flex flex-col gap-2">
              {dates.map((v) => (
                <DateRow key={v.suggestion.id} verdict={v} minutes={poll.minutes} me={me} onAnswer={onAnswer} onBook={onBook} />
              ))}
            </ul>
          )}
          {best.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-ink-soft">{t("Best so far:")}</span>
              {best.map((b) => (
                <Button key={b.start} size="sm" onClick={() => suggest(b.start)} title={t("Suggest this date")}>
                  <Plus /> {fmtDay(new Date(b.start))}, {fmtTime(new Date(b.start))} ({tn(b.free, "{n} free", "{n} free")})
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
      {people.length > 1 && waiting.length > 0 && <p className="text-sm text-ink-soft">{t("No answer yet: {names}", { names: names(waiting) })}</p>}
    </>
  );
}

/** A suggested date: what everyone thinks of it, and why it can't be when it can't. Invalid ones stay listed. */
function DateRow({ verdict: v, minutes, me, onAnswer, onBook }: { verdict: Verdict; minutes: number; me: Person | undefined; onAnswer: (a: Answer) => void; onBook?: (v: Verdict) => void }) {
  const { id, start } = v.suggestion;
  const when = `${fmtDay(new Date(start))}, ${fmtSpan({ start, minutes })}`;
  const vote = (side: "up" | "down") => {
    if (!me) return;
    const { [id]: now, ...rest } = me.answer.votes;
    onAnswer({ ...me.answer, votes: now === side ? rest : { ...rest, [id]: side } });
  };
  const isBusy = !!me && v.busy.some((p) => p.id === me.id);
  /** Their thumbs up counts as a thumbs down for now, so neither can be pressed: what changes it is their time. */
  const turned = !!me && v.turned.some((p) => p.id === me.id);
  const against = v.down.filter((p) => !v.busy.includes(p));
  const thumb = (side: "up" | "down", who: Person[]) => {
    const on = !!me && who.some((p) => p.id === me.id);
    const label = side === "up" ? t("Thumbs up for {date}", { date: when }) : t("Thumbs down for {date}", { date: when });
    const Icon = side === "up" ? ThumbsUp : ThumbsDown;
    return (
      <button
        type="button"
        aria-label={`${label} (${who.length})`}
        aria-pressed={on}
        title={who.length ? names(who) : label}
        disabled={!me || turned || (side === "up" && isBusy)}
        onClick={() => vote(side)}
        className={cx(
          "inline-flex h-8 min-w-11 items-center justify-center gap-1 rounded-md border px-2 text-sm font-medium tabular-nums",
          on ? (side === "up" ? "border-moss bg-moss-wash text-moss" : "border-madder bg-madder-wash text-madder") : "border-line text-ink-soft enabled:hover:border-indigo enabled:hover:text-ink",
        )}
      >
        <Icon aria-hidden className="size-4" /> {who.length}
      </button>
    );
  };
  return (
    <li className={cx("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2", v.valid ? "border-line" : "border-madder/40 bg-madder-wash/40")}>
      <div className="min-w-[min(100%,11rem)] flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={cx("font-medium", !v.valid && "text-ink-soft line-through")}>{when}</span>
          {!v.valid && (
            <span className="inline-flex h-5 items-center gap-1 rounded-md border border-madder/50 bg-madder-wash px-2 text-xs font-medium text-madder">
              <X aria-hidden className="size-3" strokeWidth={3} /> {t("Invalid")}
            </span>
          )}
        </p>
        <p className="text-sm text-ink-soft">
          {v.valid
            ? v.by.id === me?.id
              ? t("Your suggestion")
              : t("Suggested by {name}", { name: v.by.name })
            : [
                v.busy.length > 0 && t("Busy: {names}", { names: names(v.busy) }),
                against.length > 0 && t("Thumbs down: {names}", { names: names(against) }),
                v.outside && t("Outside the times asked for"),
              ]
                .filter(Boolean)
                .join(". ")}
        </p>
        {turned && <p className="text-sm text-ink-soft">{t("Your thumbs up comes back once you're not busy then.")}</p>}
      </div>
      <div className="flex items-center gap-1.5">
        {thumb("up", v.up)}
        {thumb("down", v.down)}
        {me?.id === v.by.id && (
          <IconButton label={t("Take back {date}", { date: when })} onClick={() => onAnswer(takeBack(me.answer, id))}>
            <Trash2 className="size-4" />
          </IconButton>
        )}
        {onBook && v.valid && (
          <Button size="sm" variant="primary" onClick={() => onBook(v)}>
            {t("Schedule")}
          </Button>
        )}
      </div>
    </li>
  );
}

interface Cell {
  start: string;
  end: string;
}

/** So many days at a time. A day whose hours begin at another time of day starts a new page, so each row is one hour. */
function pagesOf(windows: Poll["windows"], days: number): Cell[][][] {
  const pages: Cell[][][] = [];
  let clock = "";
  for (const w of windows) {
    const [from, to] = [Date.parse(w.start), Date.parse(w.end)];
    const cells: Cell[] = [];
    for (let at = from; at < to; at += HOUR) cells.push({ start: new Date(at).toISOString(), end: new Date(Math.min(at + HOUR, to)).toISOString() });
    const begins = new Date(from).toTimeString().slice(0, 5);
    const last = pages[pages.length - 1];
    if (last && last.length < days && begins === clock) last.push(cells);
    else pages.push([cells]);
    clock = begins;
  }
  return pages;
}

interface Drag {
  from: [number, number];
  to: [number, number];
  set: boolean | undefined;
}

/** Something drawn over the hours: a session (of this campaign or another), a suggested date, or where one would go. */
interface Block {
  id: string;
  kind: "session" | "other" | "suggested" | "aim";
  start: string;
  end: string;
  label: string;
  invalid?: boolean;
}
const BLOCKS = {
  session: { Icon: CalendarCheck, box: "border-moss", text: "text-moss" },
  other: { Icon: CalendarX, box: "border-madder", text: "text-madder" },
  suggested: { Icon: CalendarPlus, box: "border-gold", text: "text-gold" },
  aim: { Icon: CalendarPlus, box: "border-dashed border-gold", text: "text-gold" },
};
const overlaps = (a: Cell, b: Cell) => Date.parse(a.start) < Date.parse(b.end) && Date.parse(a.end) > Date.parse(b.start);

/** A day's blocks, over its column of hours. They let every click through to the hours. */
function DayBlocks({ blocks, cells, rows, column }: { blocks: Block[]; cells: Cell[]; rows: number; column: number }) {
  const day = { start: cells[0].start, end: cells[cells.length - 1].end };
  const [from, to] = [Date.parse(day.start), Date.parse(day.end)];
  const here = sideBySide(blocks.filter((b) => overlaps(b, day)));
  if (!here.length) return null;
  const at = (time: number) => `${((Math.min(to, Math.max(from, time)) - from) / HOUR / rows) * 100}%`;
  return (
    <div aria-hidden className="pointer-events-none relative z-[1]" style={{ gridColumn: column, gridRow: `2 / span ${rows}` }}>
      {here.map((b) => {
        const { Icon, box, text } = BLOCKS[b.kind];
        return (
          <div
            key={b.id}
            data-block={b.kind}
            className={cx("@container absolute overflow-hidden rounded-md border-2", box, b.invalid && "opacity-60")}
            style={{
              top: at(Date.parse(b.start)),
              height: at(from + Math.min(to, Date.parse(b.end)) - Math.max(from, Date.parse(b.start))),
              left: `${(b.lane / b.lanes) * 100}%`,
              width: `${100 / b.lanes}%`,
            }}
          >
            <span className={cx("flex w-fit max-w-full items-center gap-1 rounded-br-md bg-surface px-1 py-0.5 text-xs font-medium @max-[5rem]:p-px @max-[1.25rem]:hidden", text)}>
              <Icon className="size-3.5 shrink-0 @max-[5rem]:size-3" />
              <span className={cx("truncate @max-[5rem]:hidden", b.invalid && "line-through")}>{b.label}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * The hours asked about, a column a day: paint them free or busy (drag with a mouse, tap on a phone, arrows
 * and Enter on a keyboard; a day's name marks all of it), suggest a date by picking its start, or see
 * everyone's together. Sessions already booked and suggested dates are drawn over them.
 */
function Times({
  poll,
  people,
  me,
  dates,
  planned,
  onChange,
  onSuggest,
}: {
  poll: Poll;
  people: Person[];
  me: Person | undefined;
  dates: Verdict[];
  planned: Planned[];
  onChange: (slots: Slot[]) => void;
  onSuggest: (start: string) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  /** How wide the hours are, in rem. */
  const [width, setWidth] = useState(40);
  /** A week at a time; fewer days where big text on a small screen would leave no room to tap an hour. */
  const days = width < 15 ? 4 : 7;
  useLayoutEffect(() => {
    const box = root.current;
    if (!box) return;
    const fit = () => setWidth(Math.round(box.clientWidth / Number.parseFloat(getComputedStyle(document.documentElement).fontSize)));
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    fit();
    return () => watch.disconnect();
  }, []);
  const pages = useMemo(() => pagesOf(poll.windows, days), [poll.windows, days]);
  const [at, setAt] = useState(0);
  const [group, setGroup] = useState(false);
  const [tool, setTool] = useState<"free" | "busy" | "suggest">("free");
  const brush = tool === "free";
  /** The hour pointed at while suggesting. */
  const [aim, setAim] = useState<string>();
  const [drag, setDrag] = useState<Drag | null>(null);
  const [cursor, setCursor] = useState<[number, number]>([0, 0]);
  const pointer = useRef("");
  const grid = useRef<HTMLDivElement>(null);
  const page = Math.min(at, pages.length - 1);
  const columns = pages[page];
  const rows = Math.max(...columns.map((c) => c.length));
  const everyone = group || !me;
  const slots = me?.answer.slots ?? [];
  const suggesting = tool === "suggest" && !everyone;

  const blocks: Block[] = [
    ...planned.map(({ booking: b, campaign }): Block => ({ id: b.id, kind: campaign ? "other" : "session", start: b.start, end: endOf(b), label: campaign ?? (b.title || t("Session")) })),
    ...dates.map(
      ({ suggestion: s, valid }): Block => ({ id: s.id, kind: "suggested", start: s.start, end: endOf({ start: s.start, minutes: poll.minutes }), label: t("Suggestion"), invalid: !valid }),
    ),
  ];
  const aimed = suggesting && aim ? startAt(poll, aim) : undefined;
  const preview: Block | undefined =
    aimed && !dates.some((d) => Date.parse(d.suggestion.start) === Date.parse(aimed))
      ? { id: "aim", kind: "aim", start: aimed, end: endOf({ start: aimed, minutes: poll.minutes }), label: fmtTime(new Date(aimed)) }
      : undefined;
  const inView = blocks.filter((b) => columns.some((cells) => cells.some((cell) => overlaps(b, cell))));
  const key = [...new Map(inView.map((b) => [`${b.kind}:${b.label}`, b])).values()];
  const blockWords = (b: Block) => (b.kind === "session" ? t("session booked") : b.kind === "other" ? t("session in {campaign}", { campaign: b.label }) : t("suggested date"));

  const paint = ({ from, to, set }: Drag) => {
    let next = slots;
    for (let d = Math.min(from[0], to[0]); d <= Math.max(from[0], to[0]); d++) {
      const cells = columns[d].slice(Math.min(from[1], to[1]), Math.max(from[1], to[1]) + 1);
      if (cells.length) next = mark(next, cells[0].start, cells[cells.length - 1].end, set);
    }
    return next;
  };
  const shown = drag ? paint(drag) : slots;
  /** What painting over a cell does: marking it the same again clears it. */
  const next = (cell: Cell) => (during(slots, cell.start, cell.end) === (brush ? "free" : "busy") ? undefined : brush);
  const stroke = (d: number, h: number) => onChange(paint({ from: [d, h], to: [d, h], set: next(columns[d][h]) }));
  const wholeDay = (d: number) => {
    const cells = columns[d];
    const all = during(slots, cells[0].start, cells[cells.length - 1].end) === (brush ? "free" : "busy") && (brush || cells.every((x) => during(slots, x.start, x.end) === "busy"));
    onChange(paint({ from: [d, 0], to: [d, cells.length - 1], set: all ? undefined : brush }));
  };

  const down = (e: PointerEvent, d: number, h: number) => {
    pointer.current = e.pointerType;
    if (everyone || suggesting || e.pointerType !== "mouse" || e.button !== 0) return;
    let now: Drag = { from: [d, h], to: [d, h], set: next(columns[d][h]) };
    setDrag(now);
    const move = (ev: globalThis.PointerEvent) => {
      const cell = (ev.target as Element | null)?.closest?.<HTMLElement>("[data-cell]");
      if (!cell || !grid.current?.contains(cell)) return;
      const [x, y] = cell.dataset.cell!.split(",").map(Number);
      if (x === now.to[0] && y === now.to[1]) return;
      now = { ...now, to: [x, y] };
      setDrag(now);
    };
    const stop = (ev: Event) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      setDrag(null);
      if (ev.type === "pointerup") onChange(paint(now));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };
  const onKey = (e: KeyboardEvent) => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!by || !(e.target as HTMLElement).dataset.cell) return;
    e.preventDefault();
    const d = Math.max(0, Math.min(columns.length - 1, cursor[0] + by[0]));
    const h = Math.max(0, Math.min(columns[d].length - 1, cursor[1] + by[1]));
    setCursor([d, h]);
    grid.current?.querySelector<HTMLElement>(`[data-cell="${d},${h}"]`)?.focus();
  };

  const here = columns[Math.min(cursor[0], columns.length - 1)];
  const cursorCell: [number, number] = [Math.min(cursor[0], columns.length - 1), Math.min(cursor[1], here.length - 1)];
  const said = (cell: Cell, what: "free" | "busy") => people.filter((p) => during(p.answer.slots, cell.start, cell.end) === what);
  const looked = here[cursorCell[1]];
  const lookedAt = { free: said(looked, "free"), busy: said(looked, "busy") };

  return (
    <div ref={root} className="flex flex-col gap-2">
      <h5 className="font-serif text-lg font-bold">{everyone ? t("Everyone's times") : t("When can you play?")}</h5>
      <div className="flex flex-wrap items-center gap-2">
        {!everyone && (
          <div role="group" aria-label={t("Mark hours as")} className="flex flex-wrap gap-2">
            <Chip on={tool === "free"} onClick={() => setTool("free")}>
              <Check aria-hidden className="size-4" /> {t("Free")}
            </Chip>
            <Chip on={tool === "busy"} onClick={() => setTool("busy")}>
              <X aria-hidden className="size-4" /> {t("Busy")}
            </Chip>
            <Chip on={tool === "suggest"} title={t("Pick when the session starts")} onClick={() => setTool("suggest")}>
              <CalendarPlus aria-hidden className="size-4" /> {t("Suggest")}
            </Chip>
          </div>
        )}
        {me && people.length > 1 && (
          <Button size="sm" className="ml-auto" onClick={() => setGroup(!group)}>
            {group ? t("Your times") : t("Everyone's times")}
          </Button>
        )}
      </div>
      {pages.length > 1 && (
        <div className="flex items-center gap-1">
          <Button size="sm" variant="quiet" aria-label={t("Earlier days")} disabled={page === 0} onClick={() => setAt(page - 1)} className="px-2">
            <ChevronLeft />
          </Button>
          <span className="text-sm text-ink-soft">{fmtRange({ windows: columns.map((c) => c[0]) })}</span>
          <Button size="sm" variant="quiet" aria-label={t("Later days")} disabled={page === pages.length - 1} onClick={() => setAt(page + 1)} className="px-2">
            <ChevronRight />
          </Button>
        </div>
      )}
      <div
        ref={grid}
        role="group"
        aria-label={everyone ? t("Everyone's times") : t("Your times")}
        onKeyDown={onKey}
        onPointerLeave={() => setAim(undefined)}
        className="grid max-h-[22rem] gap-px overflow-y-auto select-none"
        style={{ gridTemplateColumns: `auto repeat(${columns.length}, minmax(0, 1fr))` }}
      >
        <span className="sticky top-0 z-10 bg-surface" style={{ gridColumn: 1, gridRow: 1 }} />
        {columns.map((cells, d) => {
          const date = new Date(cells[0].start);
          const label = (
            <>
              <span className="block truncate text-xs text-ink-soft">{date.toLocaleDateString(getLocale(), { weekday: "short" })}</span>
              <span className="block text-sm font-medium tabular-nums">{date.getDate()}</span>
            </>
          );
          const place = { gridColumn: d + 2, gridRow: 1 };
          return everyone || suggesting ? (
            <span key={cells[0].start} style={place} className="sticky top-0 z-10 bg-surface pb-1 text-center">
              {label}
            </span>
          ) : (
            <button
              key={cells[0].start}
              type="button"
              aria-label={t("Mark all of {day}", { day: fmtDay(date) })}
              title={t("Mark all of {day}", { day: fmtDay(date) })}
              onClick={() => wholeDay(d)}
              style={place}
              className="sticky top-0 z-10 min-w-0 rounded-t-md bg-surface pb-1 text-center hover:bg-sunken"
            >
              {label}
            </button>
          );
        })}
        {Array.from({ length: rows }, (_, h) => {
          const tallest = columns.find((c) => c[h])!;
          return [
            <span key={`h${h}`} style={{ gridColumn: 1, gridRow: h + 2 }} className="pr-2 text-right text-xs whitespace-nowrap text-ink-soft tabular-nums">
              {fmtHour(new Date(tallest[h].start))}
            </span>,
            ...columns.map((cells, d) => {
              const cell = cells[h];
              if (!cell) return null;
              const when = `${fmtDay(new Date(cell.start))}, ${fmtTime(new Date(cell.start))}`;
              const free = everyone ? said(cell, "free") : [];
              const busy = everyone ? said(cell, "busy") : [];
              const state = everyone ? (busy.length ? "busy" : free.length ? "free" : undefined) : during(shown, cell.start, cell.end);
              const words = everyone
                ? `${tn(free.length, "{n} free", "{n} free")}, ${tn(busy.length, "{n} busy", "{n} busy")}`
                : state === "free"
                  ? t("Free")
                  : state === "busy"
                    ? t("Busy")
                    : t("not marked");
              const over = [...new Set(blocks.filter((b) => overlaps(b, cell)).map(blockWords))];
              return (
                <button
                  key={`${d},${h}`}
                  type="button"
                  data-cell={`${d},${h}`}
                  data-state={state}
                  tabIndex={cursorCell[0] === d && cursorCell[1] === h ? 0 : -1}
                  aria-label={`${when}: ${[words, ...over].join(", ")}`}
                  title={over.join(", ") || undefined}
                  style={{ gridColumn: d + 2, gridRow: h + 2 }}
                  onFocus={(e) => {
                    setCursor([d, h]);
                    if (e.currentTarget.matches(":focus-visible")) setAim(cell.start);
                  }}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setAim(cell.start)}
                  onPointerDown={(e) => down(e, d, h)}
                  onClick={(e) => {
                    setCursor([d, h]);
                    if (suggesting) {
                      const start = startAt(poll, cell.start);
                      if (start) onSuggest(start);
                      return;
                    }
                    // A mouse already painted while pressed.
                    if (!everyone && (e.detail === 0 || pointer.current !== "mouse")) stroke(d, h);
                  }}
                  className={cx(
                    "grid h-7 min-w-0 place-items-center rounded-sm border text-xs font-medium tabular-nums pointer-coarse:h-9",
                    state === "free" ? "border-moss/50 bg-moss-wash text-moss" : state === "busy" ? "border-madder/50 bg-madder-wash text-madder" : "border-line bg-sunken/50 hover:border-indigo/60",
                  )}
                >
                  {state === "busy" ? (
                    <X aria-hidden className="size-3.5" strokeWidth={2.5} />
                  ) : state === "free" ? (
                    everyone ? (
                      free.length
                    ) : (
                      <Check aria-hidden className="size-3.5" strokeWidth={2.5} />
                    )
                  ) : null}
                </button>
              );
            }),
          ];
        })}
        {columns.map((cells, d) => (
          <DayBlocks key={cells[0].start} blocks={preview ? [...blocks, preview] : blocks} cells={cells} rows={rows} column={d + 2} />
        ))}
      </div>
      {/* Where the days are too narrow for names on the blocks. */}
      {width / columns.length < 7 && key.length > 0 && (
        <ul aria-label={t("On these days")} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {key.map((b) => {
            const { Icon, text } = BLOCKS[b.kind];
            return (
              <li key={`${b.kind}:${b.label}`} className="flex min-w-0 items-center gap-1.5">
                <Icon aria-hidden className={cx("size-4 shrink-0", text)} />
                <span className="min-w-0 break-words">{b.label}</span>
              </li>
            );
          })}
        </ul>
      )}
      {everyone && (
        <p className="min-h-10 text-sm text-ink-soft" aria-live="polite">
          {fmtDay(new Date(looked.start))}, {fmtTime(new Date(looked.start))}.{" "}
          {[lookedAt.free.length > 0 && t("Free: {names}", { names: names(lookedAt.free) }), lookedAt.busy.length > 0 && t("Busy: {names}", { names: names(lookedAt.busy) })]
            .filter(Boolean)
            .join(". ") || t("Nobody marked this hour.")}
        </p>
      )}
    </div>
  );
}

type Range = "this" | "next" | "two" | "month";
function rangeOf(r: Range): [string, string] {
  const now = new Date();
  const week = addDays(now, -((now.getDay() - firstWeekday() + 7) % 7));
  if (r === "this") return [dayKey(now), dayKey(addDays(week, 6))];
  if (r === "next") return [dayKey(addDays(week, 7)), dayKey(addDays(week, 13))];
  if (r === "two") return [dayKey(addDays(week, 7)), dayKey(addDays(week, 20))];
  return [dayKey(new Date(now.getFullYear(), now.getMonth() + 1, 1)), dayKey(new Date(now.getFullYear(), now.getMonth() + 2, 0))];
}

/** The GM's question: which days and hours, how long, and first of all when the GM can. */
function AskForm({ planned, onCancel, onAsk }: { planned: Planned[]; onCancel: () => void; onAsk: (p: Poll) => void }) {
  const [title, setTitle] = useState("");
  const [[from, to], setRange] = useState<[string, string]>(() => rangeOf("next"));
  const [days, setDays] = useState([0, 1, 2, 3, 4, 5, 6]);
  const [fromHour, setFromHour] = useState(18);
  const [toHour, setToHour] = useState(24);
  const [minutes, setMinutes] = useState(240);
  const [gm, setGm] = useState<Answer>(NO_ANSWER);
  const [id] = useState(() => crypto.randomUUID());
  const windows = useMemo(() => windowsFor(from, to, days, fromHour, toHour), [from, to, days, fromHour, toHour]);
  const poll: Poll = { id, title: title.trim(), minutes, windows, gm, closed: false, createdAt: "" };
  const me: Person = { id: "gm", name: t("You"), answer: gm, answered: hasAnswered(gm) };
  const fits = windows.some((w) => Date.parse(w.end) - Date.parse(w.start) >= minutes * MINUTE);
  const mineIn = gm.slots.filter((s) => windows.some((w) => w.start < s.end && w.end > s.start));
  const clock = (h: number) => {
    const time = fmtTime(new Date(2027, 0, 4, h));
    return h > 24 ? t("{time} next day", { time }) : h === 24 ? t("midnight") : time;
  };
  const first = firstWeekday();
  const ranges: [Range, string][] = [
    ["this", t("This week")],
    ["next", t("Next week")],
    ["two", t("Next two weeks")],
    ["month", t("Next month")],
  ];
  return (
    <div className="@container flex flex-col gap-5">
      <div>
        <button type="button" onClick={onCancel} className="inline-flex items-center gap-1 text-sm text-ink-soft hover:text-indigo">
          <ChevronLeft className="size-4" /> {t("Back to the calendar")}
        </button>
      </div>
      <div className="grid gap-6 @xl:grid-cols-[15.5rem_minmax(0,1fr)] @xl:gap-5 @4xl:grid-cols-[19rem_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <Field label={t("What to ask")}>
            <input className={inputClass} maxLength={200} value={title} placeholder={t("Next session")} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <div role="group" aria-label={t("Dates to choose from")} className="flex flex-col gap-2">
            <span className="text-sm font-medium">{t("Dates to choose from")}</span>
            <div className="flex flex-wrap gap-1.5">
              {ranges.map(([r, label]) => {
                const x = rangeOf(r);
                return (
                  <Chip key={r} on={x[0] === from && x[1] === to} onClick={() => setRange(x)}>
                    {label}
                  </Chip>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="date" aria-label={t("First day")} className={inputClass} value={from} onChange={(e) => e.target.value && setRange([e.target.value, [e.target.value, to].sort()[1]])} />
              <input type="date" aria-label={t("Last day")} className={inputClass} min={from} value={to} onChange={(e) => e.target.value && setRange([from, e.target.value])} />
            </div>
            <div className="grid grid-cols-7 gap-1">
              {monthPage(2027, 1, first)[0].map((d) => {
                const on = days.includes(d.getDay());
                return (
                  <Chip
                    key={d.getDay()}
                    on={on}
                    aria-label={d.toLocaleDateString(getLocale(), { weekday: "long" })}
                    className="w-full min-w-0 justify-center rounded-md px-0 text-xs"
                    onClick={() => setDays(on ? days.filter((x) => x !== d.getDay()) : [...days, d.getDay()])}
                  >
                    {d.toLocaleDateString(getLocale(), { weekday: "short" }).replace(".", "").slice(0, 3)}
                  </Chip>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t("From")}>
              <SelectBox
                aria-label={t("From")}
                value={String(fromHour)}
                onValueChange={(v) => {
                  setFromHour(Number(v));
                  if (Number(v) >= toHour) setToHour(Math.min(30, Number(v) + 4));
                }}
                options={Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: clock(h) }))}
              />
            </Field>
            <Field label={t("Until")}>
              <SelectBox
                aria-label={t("Until")}
                value={String(toHour)}
                onValueChange={(v) => setToHour(Number(v))}
                options={Array.from({ length: 30 - fromHour }, (_, i) => fromHour + 1 + i).map((h) => ({ value: String(h), label: clock(h) }))}
              />
            </Field>
          </div>
          <Field label={t("Estimated duration")}>
            <SelectBox aria-label={t("Estimated duration")} value={String(minutes)} onValueChange={(v) => setMinutes(Number(v))} options={durationOptions(minutes)} />
          </Field>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          {!windows.length ? (
            <Note tone="warn">{t("No days left to choose from. Pick more days or a longer stretch.")}</Note>
          ) : !fits ? (
            <Note tone="warn">{t("The session is longer than the hours you allow each day.")}</Note>
          ) : (
            <AnswerEditor poll={poll} people={[me]} me={me} dates={verdicts(poll, [me])} planned={planned} onAnswer={setGm} />
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              disabled={!fits || !mineIn.length}
              onClick={() => onAsk({ ...poll, createdAt: new Date().toISOString(), gm: { ...gm, slots: mineIn, suggestions: gm.suggestions.filter((s) => inWindows(poll, s.start, minutes)) } })}
            >
              {t("Ask the players")}
            </Button>
            {fits && !mineIn.length && <span className="text-sm text-ink-soft">{t("Mark your own times first.")}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

function BookingDialog({ value, onClose, onSave }: { value: Booking; onClose: () => void; onSave: (b: Booking) => void }) {
  const start = new Date(value.start);
  const [title, setTitle] = useState(value.title);
  const [date, setDate] = useState(dayKey(start));
  const [time, setTime] = useState(start.toTimeString().slice(0, 5));
  const [minutes, setMinutes] = useState(value.minutes);
  const [note, setNote] = useState(value.note);
  const at = new Date(`${date}T${time}`);
  const ok = !Number.isNaN(at.getTime()) && at.getFullYear() < 10_000;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl">{t("Schedule a session")}</DialogTitle>
          <DialogDescription>{t("Your players see it on their calendar.")}</DialogDescription>
        </DialogHeader>
        <Field label={t("Title")}>
          <input className={inputClass} maxLength={200} value={title} placeholder={t("Session")} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("Date")}>
            <input type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label={t("Start")}>
            <input type="time" className={inputClass} value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
        </div>
        <Field label={t("Estimated duration")}>
          <SelectBox aria-label={t("Estimated duration")} value={String(minutes)} onValueChange={(v) => setMinutes(Number(v))} options={durationOptions(minutes)} />
        </Field>
        <Field label={t("Note for the players")}>
          <textarea rows={2} className={inputClass} maxLength={2000} value={note} placeholder={t("Where you play, what to bring…")} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <DialogFooter>
          <Button onClick={onClose}>{t("Cancel")}</Button>
          <Button variant="primary" disabled={!ok} onClick={() => onSave({ ...value, title: title.trim(), start: at.toISOString(), minutes, note: note.trim() })}>
            {t("Schedule")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
