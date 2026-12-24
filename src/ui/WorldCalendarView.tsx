/**
 * The world's own calendar on screen: today in the game, a month at a time, moons, holidays and the campaign's
 * timeline. The GM names the months and writes what happened; players read what was shared.
 */
import { useState } from "react";
import { ChevronLeft, ChevronRight, Moon, Pencil, Plus, Trash2 } from "lucide-react";
import type { Campaign } from "../core/campaign";
import type { LoreEntry } from "../core/lore";
import {
  addWorldDays,
  dayNumber,
  eventsOn,
  fit,
  moonPhase,
  newWorldCalendar,
  type Phase,
  sameDay,
  timeline,
  type WorldCalendar,
  type WorldDate,
  worldDateText,
  type WorldEvent,
  weekdayIndex,
} from "../core/worldCalendar";
import { ask } from "./confirm";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Badge, Button, cx, Disclosure, Field, inputClass, Paged, SelectBox } from "./kit";
import { MentionArea, MentionText } from "./mentions";
import { FindBox } from "./world/FindBox";
import { getLocale, msg, t } from "@/i18n";

const PHASE_NAMES: Record<Phase, string> = { full: msg("full"), waning: msg("waning"), new: msg("new"), waxing: msg("waxing") };
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const capital = (s: string) => s.charAt(0).toLocaleUpperCase(getLocale()) + s.slice(1);

/** A date in the world: day, month, year. */
export function WorldDateInput({ cal, value, onChange }: { cal: WorldCalendar; value: WorldDate; onChange: (d: WorldDate) => void }) {
  const d = fit(cal, value);
  const num = (v: string, low: number, high: number, now: number) => (v.trim() === "" || Number.isNaN(Number(v)) ? now : Math.min(high, Math.max(low, Math.round(Number(v)))));
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <input
        type="number"
        aria-label={t("Day")}
        min={1}
        max={cal.months[d.month - 1].days}
        className={cx(inputClass, "w-16")}
        value={d.day}
        onChange={(e) => onChange({ ...d, day: num(e.target.value, 1, cal.months[d.month - 1].days, d.day) })}
      />
      <SelectBox
        className="w-auto"
        aria-label={t("Month")}
        value={String(d.month)}
        onValueChange={(v) => onChange(fit(cal, { ...d, month: Number(v) }))}
        options={cal.months.map((m, i) => ({ value: String(i + 1), label: m.name }))}
      />
      <input type="number" aria-label={t("Year")} className={cx(inputClass, "w-24")} value={d.year} onChange={(e) => onChange({ ...d, year: num(e.target.value, -1_000_000, 1_000_000, d.year) })} />
    </span>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="grid size-8 shrink-0 place-items-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink">
      {children}
    </button>
  );
}

export function WorldCalendarView({ campaign: c, entries, onSave }: { campaign: Campaign /** The world entries this reader may see. */; entries: LoreEntry[]; onSave: (c: Campaign) => void }) {
  const cal = c.worldCalendar;
  const dm = c.role === "dm";
  if (!cal) {
    if (!dm) return <p className="text-ink-soft">{t("Your GM hasn't set the world's calendar yet.")}</p>;
    const start = (kind: "even" | "ordinary") => {
      const month = (n: number) => (kind === "even" ? t("Month {n}", { n: ROMAN[n - 1] }) : capital(new Date(2023, n - 1, 1).toLocaleDateString(getLocale(), { month: "long" })));
      // 2 January 2023 was a Monday.
      const day = (n: number) => (kind === "even" ? t("Day {n}", { n: ROMAN[n - 1] }) : capital(new Date(2023, 0, 1 + n).toLocaleDateString(getLocale(), { weekday: "long" })));
      onSave({ ...c, worldCalendar: newWorldCalendar(kind, month, day, t("Moon")) });
    };
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="max-w-[60ch] text-ink-soft">{t("Give your world a date: months, moons and holidays of its own, and a timeline of what happened. You can rename everything afterwards.")}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => start("even")}>
            {t("12 months of 30 days")}
          </Button>
          <Button onClick={() => start("ordinary")}>{t("The months we all know")}</Button>
        </div>
      </div>
    );
  }
  return <Calendar campaign={c} cal={cal} entries={entries} onSave={onSave} />;
}

function Calendar({ campaign: c, cal, entries, onSave }: { campaign: Campaign; cal: WorldCalendar; entries: LoreEntry[]; onSave: (c: Campaign) => void }) {
  const dm = c.role === "dm";
  const today = fit(cal, cal.today);
  const [picked, setPicked] = useState<WorldDate>();
  const day = fit(cal, picked ?? today);
  const [editing, setEditing] = useState<WorldEvent | null>(null);
  const set = (patch: Partial<WorldCalendar>) => onSave({ ...c, worldCalendar: { ...cal, ...patch } });
  const month = cal.months[day.month - 1];
  const step = (n: number) => {
    const at = day.month - 1 + n;
    const year = day.year + Math.floor(at / cal.months.length);
    setPicked(fit(cal, { year, month: (((at % cal.months.length) + cal.months.length) % cal.months.length) + 1, day: day.day }));
  };
  const advance = (n: number) => {
    const next = addWorldDays(cal, today, n);
    set({ today: next });
    setPicked(next);
  };
  const columns = cal.weekdays.length || 10;
  // The first letters tell the days apart; when they don't ("Day I", "Day II"), their place in the week does.
  const letters = cal.weekdays.map((w) => w.slice(0, columns > 8 ? 2 : 3));
  const shorts = new Set(letters).size === letters.length ? letters : letters.map((_, i) => String(i + 1));
  const lead = weekdayIndex(cal, { ...day, day: 1 }) ?? 0;
  const onDay = eventsOn(cal, day);
  const sessions = c.sessions.filter((s) => s.worldDate && sameDay(cal, s.worldDate, day));
  const moments = timeline(cal, c.sessions);
  const about = (id?: string) => entries.find((e) => e.id === id)?.name;
  const weekday = weekdayIndex(cal, day);

  return (
    <div className="@container flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto">
          <span className="text-ink-soft">{t("Today in the world:")}</span> <strong className="font-serif text-xl">{worldDateText(cal, today)}</strong>
        </p>
        {dm && (
          <>
            <Button size="sm" onClick={() => advance(-1)}>
              {t("Back a day")}
            </Button>
            <Button size="sm" variant="primary" onClick={() => advance(1)}>
              {t("Next day")}
            </Button>
            {cal.weekdays.length > 1 && (
              <Button size="sm" onClick={() => advance(cal.weekdays.length)}>
                {t("Next week")}
              </Button>
            )}
          </>
        )}
      </div>
      <div className="grid gap-6 @xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex items-center gap-1">
            <h4 aria-live="polite" className="min-w-0 flex-1 truncate font-serif text-xl font-bold">
              {month.name}, {day.year}
              {cal.era && ` ${cal.era}`}
            </h4>
            {!sameDay(cal, day, today) && (
              <Button size="sm" variant="quiet" onClick={() => setPicked(undefined)}>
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
          <div role="group" aria-label={t("Calendar")} className="grid gap-1" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
            {cal.weekdays.map((w, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: two days may share a name
              <span key={i} title={w} className="truncate text-center text-xs text-ink-soft">
                {shorts[i]}
              </span>
            ))}
            {Array.from({ length: month.days }, (_, i) => {
              const d = { ...day, day: i + 1 };
              const here = eventsOn(cal, d);
              const full = cal.moons.some((m) => moonPhase(cal, m, d) === "full");
              const isToday = sameDay(cal, d, today);
              const isPicked = d.day === day.day;
              return (
                <button
                  key={d.day}
                  type="button"
                  style={i === 0 && cal.weekdays.length ? { gridColumnStart: lead + 1 } : undefined}
                  aria-pressed={isPicked}
                  aria-current={isToday ? "date" : undefined}
                  aria-label={[worldDateText(cal, d), ...here.map((e) => e.title), full ? t("full moon") : ""].filter(Boolean).join(", ")}
                  onClick={() => setPicked(d)}
                  className={cx(
                    "relative grid h-10 min-w-0 place-items-center rounded-md border text-sm tabular-nums",
                    isPicked ? "border-indigo bg-indigo text-on-indigo" : isToday ? "border-gold bg-gold-wash font-bold" : "border-transparent hover:bg-sunken",
                  )}
                >
                  {d.day}
                  {full && <Moon aria-hidden className={cx("absolute top-0.5 right-0.5 size-3 fill-current", isPicked ? "" : "text-gold")} />}
                  {here.length > 0 && <span aria-hidden className={cx("absolute bottom-1 size-1.5 rounded-full", isPicked ? "bg-on-indigo" : "bg-madder")} />}
                </button>
              );
            })}
          </div>
        </div>

        <section aria-label={t("Selected day")} className="flex min-w-0 flex-col gap-3">
          <div>
            <h4 className="font-serif text-xl font-bold">{worldDateText(cal, day)}</h4>
            <p className="text-sm text-ink-soft">
              {[weekday !== undefined && cal.weekdays[weekday], ...cal.moons.map((m) => `${m.name}: ${t(PHASE_NAMES[moonPhase(cal, m, day)])}`)].filter(Boolean).join(" · ")}
            </p>
          </div>
          {onDay.map((e) => (
            <article key={e.id} className="flex items-start gap-2 rounded-lg border border-gold/50 bg-gold-wash/50 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="font-medium break-words">
                  {e.title} {e.yearly && <Badge>{t("every year")}</Badge>} {dm && !e.shared && <Badge>{t("only you")}</Badge>}
                </p>
                {about(e.entryId) && <p className="text-sm text-ink-soft">{about(e.entryId)}</p>}
                {e.notes.trim() && <MentionText text={e.notes} className="text-sm" />}
              </div>
              {dm && (
                <IconButton label={t("Change {name}", { name: e.title })} onClick={() => setEditing(e)}>
                  <Pencil className="size-4" />
                </IconButton>
              )}
            </article>
          ))}
          {sessions.map((s) => (
            <p key={s.id} className="rounded-lg border border-line px-3 py-2 font-medium">
              {s.title || t("Session")}
            </p>
          ))}
          {!onDay.length && !sessions.length && <p className="text-sm text-ink-soft">{t("Nothing on this day.")}</p>}
          {dm && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setEditing({ id: "", date: day, title: "", notes: "", yearly: false, shared: false })}>
                <Plus /> {t("Add an event")}
              </Button>
              {!sameDay(cal, day, today) && (
                <Button size="sm" variant="quiet" onClick={() => set({ today: day })}>
                  {t("Make this today")}
                </Button>
              )}
            </div>
          )}
        </section>
      </div>

      {moments.length > 0 && (
        <section className="flex flex-col gap-2">
          <h4 className="font-serif text-xl font-bold">{t("Timeline")}</h4>
          <Paged items={[...moments].reverse()} size={10}>
            {(shown) => (
              <ol className="ml-1 border-l-2 border-line">
                {shown.map((m) => (
                  <li key={`${m.kind}:${m.id}`} className="relative py-1 pl-4">
                    <span aria-hidden className={cx("absolute top-3 -left-[5px] size-2 rounded-full", m.kind === "session" ? "bg-indigo" : "bg-gold")} />
                    <button type="button" className="text-left hover:text-indigo" onClick={() => setPicked(m.date)}>
                      <span className="block text-xs text-ink-soft">{worldDateText(cal, m.date)}</span>
                      <span className="font-medium break-words">{m.title || t("Session")}</span>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </Paged>
        </section>
      )}
      {dm && (
        <Disclosure summary={<span className="text-sm font-medium text-indigo">{t("Months, days and moons")}</span>}>
          <Shape key={`${cal.months.length}`} cal={cal} day={day} onChange={set} />
          <Button
            size="sm"
            variant="quiet"
            onClick={async () => {
              if (await ask({ title: t("Remove the world's calendar?"), body: t("Its events go with it."), action: t("Remove"), danger: true })) onSave({ ...c, worldCalendar: undefined });
            }}
          >
            <Trash2 /> {t("Remove the calendar")}
          </Button>
        </Disclosure>
      )}
      {editing && (
        <EventDialog
          key={editing.id || "new"}
          cal={cal}
          value={editing}
          entries={entries}
          onClose={() => setEditing(null)}
          onSave={(e) => {
            const made = { ...e, id: e.id || crypto.randomUUID() };
            set({ events: cal.events.some((x) => x.id === made.id) ? cal.events.map((x) => (x.id === made.id ? made : x)) : [...cal.events, made] });
            setPicked(e.date);
            setEditing(null);
          }}
          onDelete={
            editing.id
              ? () => {
                  set({ events: cal.events.filter((x) => x.id !== editing.id) });
                  setEditing(null);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

/** "Rainfall 30": a name, then a number. */
const nameAndNumber = (text: string, otherwise: number) =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = /^(.*?)[\s:,]+(\d+(?:[.,]\d+)?)$/.exec(l);
      return { name: (m?.[1] || l).slice(0, 60), n: m ? Number(m[2].replace(",", ".")) : otherwise };
    });

/** The calendar's shape, typed as plain lists and read when the box is left. */
function Shape({ cal, day, onChange }: { cal: WorldCalendar; day: WorldDate; onChange: (patch: Partial<WorldCalendar>) => void }) {
  return (
    <div className="my-3 grid gap-4 sm:grid-cols-3">
      <Field label={t("Months")} hint={t("One a line, with how many days it has.")}>
        <textarea
          rows={12}
          className={inputClass}
          defaultValue={cal.months.map((m) => `${m.name} ${m.days}`).join("\n")}
          onBlur={(e) => {
            const months = nameAndNumber(e.target.value, 30)
              .slice(0, 100)
              .map((m) => ({ name: m.name, days: Math.min(1_000, Math.max(1, Math.round(m.n))) }));
            if (months.length && JSON.stringify(months) !== JSON.stringify(cal.months)) onChange({ months });
          }}
        />
      </Field>
      <Field label={t("Days of the week")} hint={t("One a line. Empty: no weeks.")}>
        <textarea
          rows={12}
          className={inputClass}
          defaultValue={cal.weekdays.join("\n")}
          onBlur={(e) =>
            onChange({
              weekdays: e.target.value
                .split("\n")
                .flatMap((x) => x.trim().slice(0, 60) || [])
                .slice(0, 50),
            })
          }
        />
      </Field>
      <div className="flex flex-col gap-4">
        <Field label={t("Moons")} hint={t("One a line, with the days from one full moon to the next.")}>
          <textarea
            rows={3}
            className={inputClass}
            defaultValue={cal.moons.map((m) => `${m.name} ${m.cycle}`).join("\n")}
            onBlur={(e) =>
              onChange({
                moons: nameAndNumber(e.target.value, 28)
                  .slice(0, 10)
                  .map((m) => ({ name: m.name, cycle: Math.min(10_000, Math.max(1, m.n)), offset: cal.moons.find((x) => x.name === m.name)?.offset ?? 0 })),
              })
            }
          />
        </Field>
        {cal.moons.map((m) => (
          <Button
            key={m.name}
            size="sm"
            onClick={() => {
              const offset = ((-dayNumber(cal, day) % m.cycle) + m.cycle) % m.cycle;
              onChange({ moons: cal.moons.map((x) => (x === m ? { ...x, offset } : x)) });
            }}
          >
            {t("{moon} is full on the selected day", { moon: m.name })}
          </Button>
        ))}
        <Field label={t("Written after the year")}>
          <input className={inputClass} maxLength={40} value={cal.era} onChange={(e) => onChange({ era: e.target.value })} />
        </Field>
      </div>
    </div>
  );
}

function EventDialog({
  cal,
  value,
  entries,
  onClose,
  onSave,
  onDelete,
}: {
  cal: WorldCalendar;
  value: WorldEvent;
  entries: LoreEntry[];
  onClose: () => void;
  onSave: (e: WorldEvent) => void;
  onDelete?: () => void;
}) {
  const [e, setE] = useState(value);
  const about = entries.find((x) => x.id === e.entryId);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto">
        <DialogTitle className="font-serif text-2xl font-bold">{value.id ? t("Change the event") : t("New event")}</DialogTitle>
        <DialogDescription className="sr-only">{t("Something that happened, or happens, in the world.")}</DialogDescription>
        <Field label={t("What happened")}>
          <input autoFocus className={inputClass} maxLength={200} value={e.title} onChange={(ev) => setE({ ...e, title: ev.target.value })} />
        </Field>
        <Field label={t("When")}>
          <WorldDateInput cal={cal} value={e.date} onChange={(date) => setE({ ...e, date })} />
        </Field>
        <Field label={t("Notes")}>
          <MentionArea rows={3} className={inputClass} maxLength={10_000} value={e.notes} onChange={(ev) => setE({ ...e, notes: ev.target.value })} />
        </Field>
        {entries.length > 0 &&
          (about ? (
            <p className="flex items-center gap-2 text-sm">
              {t("About {name}", { name: about.name })}
              <Button size="sm" variant="quiet" onClick={() => setE({ ...e, entryId: undefined })}>
                {t("Remove")}
              </Button>
            </p>
          ) : (
            <FindBox items={entries} placeholder={t("About someone or somewhere in the world…")} onPick={(x) => setE({ ...e, entryId: x.id })} />
          ))}
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={e.yearly} onCheckedChange={(yearly) => setE({ ...e, yearly })} /> {t("Every year")}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={e.shared} onCheckedChange={(shared) => setE({ ...e, shared })} /> {t("Players see it")}
        </label>
        <DialogFooter>
          {onDelete && (
            <Button variant="quiet" className="mr-auto" onClick={onDelete}>
              <Trash2 /> {t("Delete")}
            </Button>
          )}
          <Button onClick={onClose}>{t("Cancel")}</Button>
          <Button variant="primary" disabled={!e.title.trim()} onClick={() => onSave({ ...e, title: e.title.trim() })}>
            {t("Save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** On a world entry: when it shows up in the world's calendar. */
export function EntryDates({ cal, entryId }: { cal?: WorldCalendar; entryId: string }) {
  const list = cal?.events.filter((e) => e.entryId === entryId) ?? [];
  if (!cal || !list.length) return null;
  return (
    <ul aria-label={t("In the calendar")} className="flex flex-col gap-0.5 text-sm">
      {[...list]
        .sort((a, b) => dayNumber(cal, a.date) - dayNumber(cal, b.date))
        .map((e) => (
          <li key={e.id}>
            <span className="text-ink-soft">{worldDateText(cal, e.date)}:</span> {e.title}
          </li>
        ))}
    </ul>
  );
}
