/**
 * The world while the players are away (GM only): let days pass, read what changed, and keep the rivals' schemes
 * and the weather going. The date is the world's own calendar's (WorldCalendarView.tsx), never the players'.
 */
import { useState } from "react";
import { Check, CloudSun, Flag, Moon, Pause, Pencil, Play, Plus, RotateCcw, Sparkles, StepBack, StepForward, Trash2, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import type { Campaign, CampaignTable, Scheme } from "../core/campaign";
import { type Change, changesSince, newScheme, nextTurnOf, passTime, rollWeather, schemeOver, setWeather, stepBack, stepNow, weatherOn, weatherSince } from "../core/livingWorld";
import type { ContentRegistry } from "../core/registry";
import { allTables } from "../core/tables";
import { addWorldDays, dayNumber, fit, type WorldCalendar, type WorldDate, worldDateText } from "../core/worldCalendar";
import { chanceOf } from "../core/standing";
import { Switch } from "@/components/ui/switch";
import { StandingSection } from "./Standing";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { ask } from "./confirm";
import { rollDie } from "./dice";
import { Badge, Button, cx, Field, inputClass, SelectBox } from "./kit";
import { StartCalendar } from "./WorldCalendarView";
import { MentionArea, MentionText } from "./mentions";
import { FindBox } from "./world/FindBox";
import { t, tn } from "@/i18n";

type Save = (c: Campaign) => void;
const MOST_DAYS = 10_000;

/** The buttons that move today: a day back, a day, a week, or as many days as it takes. */
export function PassTime({ campaign: c, cal, registry, onSave, onMoved }: { campaign: Campaign; cal: WorldCalendar; registry: ContentRegistry; onSave: Save; onMoved?: (d: WorldDate) => void }) {
  const [days, setDays] = useState("10");
  const today = fit(cal, cal.today);
  const n = Math.min(MOST_DAYS, Math.max(0, Math.round(Number(days) || 0)));
  const pass = (by: number) => {
    const to = addWorldDays(cal, today, by);
    const next = passTime(c, to, registry, rollDie);
    onSave(next);
    onMoved?.(to);
    // On the calendar page the news is one tab away: say there is some.
    const news = onMoved && by > 0 ? changesSince(next, today).filter((x) => x.kind === "step" || x.kind === "over" || x.kind === "setback").length : 0;
    if (news) toast(tn(news, "{n} turn in the schemes. See While they're away.", "{n} turns in the schemes. See While they're away."));
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" onClick={() => pass(-1)}>
        {t("Back a day")}
      </Button>
      <Button size="sm" variant="primary" onClick={() => pass(1)}>
        {t("Next day")}
      </Button>
      {cal.weekdays.length > 1 && (
        <Button size="sm" onClick={() => pass(cal.weekdays.length)}>
          {t("Next week")}
        </Button>
      )}
      <form
        className="flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (n) pass(n);
        }}
      >
        <input type="number" min={1} max={MOST_DAYS} aria-label={t("Days to pass")} className={cx(inputClass, "h-8 w-20")} value={days} onChange={(e) => setDays(e.target.value)} />
        <Button size="sm" type="submit" disabled={!n}>
          {t("Pass these days")}
        </Button>
      </form>
    </div>
  );
}

const LOOK: Record<Change["kind"], { icon: LucideIcon; tone: string }> = {
  step: { icon: StepForward, tone: "text-madder" },
  over: { icon: Flag, tone: "text-madder" },
  setback: { icon: RotateCcw, tone: "text-moss" },
  event: { icon: Sparkles, tone: "text-indigo" },
  holiday: { icon: Sparkles, tone: "text-gold" },
  full: { icon: Moon, tone: "text-gold" },
  new: { icon: Moon, tone: "text-ink-soft" },
};
const says = (x: Change): string => {
  if (x.kind === "setback") return t("{name}: a setback, no progress.", { name: x.text });
  if (x.kind === "full") return t("{moon} is full.", { moon: x.text });
  if (x.kind === "new") return t("{moon} is new.", { moon: x.text });
  return x.text;
};

export function WhatChanged({ campaign: c, cal, onSave }: { campaign: Campaign; cal: WorldCalendar; onSave: Save }) {
  const since = c.living.since;
  const days = since ? dayNumber(cal, cal.today) - dayNumber(cal, since) : 0;
  if (!since || days <= 0) return <p className="text-ink-soft">{t("Let some days pass, and what changed in the world shows here.")}</p>;
  const changes = changesSince(c, since);
  const weather = weatherSince(c, since);
  return (
    <section aria-label={t("What changed")} className="flex flex-col gap-2 rounded-lg border border-gold/60 bg-gold-wash/40 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-serif text-xl font-bold">{t("What changed")}</h4>
        <span className="mr-auto text-sm text-ink-soft">{tn(days, "{n} day, since {date}", "{n} days, since {date}", { date: worldDateText(cal, since) })}</span>
        <Button size="sm" onClick={() => onSave({ ...c, living: { ...c.living, since: undefined } })}>
          <Check /> {t("I've read it")}
        </Button>
      </div>
      {changes.length ? (
        <ul className="flex max-h-72 flex-col gap-1.5 overflow-y-auto">
          {changes.map((x) => {
            const { icon: Icon, tone } = LOOK[x.kind];
            return (
              <li key={x.key} className="flex items-start gap-2">
                <Icon aria-hidden className={cx("mt-1 size-4 shrink-0", tone)} />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {says(x)} {x.kind === "over" && <Badge>{t("scheme complete")}</Badge>}
                  <span className="block text-xs text-ink-soft">
                    {worldDateText(cal, x.date)}
                    {x.scheme && x.kind !== "setback" && ` · ${x.scheme}`}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p>{t("All quiet: nothing happened.")}</p>
      )}
      {weather.length > 0 && (
        <p className="flex items-start gap-2 text-sm">
          <CloudSun aria-hidden className="size-4 shrink-0 translate-y-0.5 text-ink-soft" />
          <span>
            {weather
              .slice(0, 5)
              .map((w) => (w.days > 1 ? tn(w.days, "{weather} ({n} day)", "{weather} ({n} days)", { weather: w.text }) : w.text))
              .join(" · ")}
            {weather.length > 5 && " …"}
          </span>
        </p>
      )}
    </section>
  );
}

const OWN_WEATHER = "__new__";
/** A first weather table, in the GM's language: theirs to change. */
const plainWeather = (): CampaignTable => ({
  id: crypto.randomUUID(),
  name: t("Weather"),
  category: "weather",
  rows: [
    { weight: 5, text: t("Clear sky") },
    { weight: 4, text: t("Cloudy") },
    { weight: 3, text: t("Rain") },
    { weight: 2, text: t("Strong wind") },
    { weight: 2, text: t("Fog") },
    { weight: 1, text: t("Storm") },
  ],
});

function Weather({ campaign: c, cal, registry, onSave }: { campaign: Campaign; cal: WorldCalendar; registry: ContentRegistry; onSave: Save }) {
  const all = allTables(c, registry);
  const tables = all.filter((x) => x.category === "weather" || x.key === c.living.weatherTable);
  const today = weatherOn(cal, c.living, cal.today);
  const choose = (v: string) => {
    if (v !== OWN_WEATHER) return onSave(setWeather(c, v || undefined, registry, rollDie));
    const made = plainWeather();
    onSave(setWeather({ ...c, tables: [...c.tables, made] }, made.id, registry, rollDie));
  };
  return (
    <section aria-label={t("Weather")} className="flex flex-col gap-2">
      <h4 className="font-serif text-xl font-bold">{t("Weather")}</h4>
      <div className="flex flex-wrap items-center gap-2">
        <SelectBox
          className="w-auto max-w-full"
          aria-label={t("Where the weather comes from")}
          value={all.some((x) => x.key === c.living.weatherTable) ? c.living.weatherTable! : ""}
          onValueChange={choose}
          options={[{ value: "", label: t("No weather") }, ...tables.map((x) => ({ value: x.key, label: x.name })), { value: OWN_WEATHER, label: t("New weather table") }]}
        />
        {c.living.weatherTable && (
          <>
            {today && <span className="[overflow-wrap:anywhere]">{t("Today: {weather}", { weather: today })}</span>}
            <Button size="sm" variant="quiet" onClick={() => onSave(rollWeather(c, registry, rollDie))}>
              <CloudSun /> {t("Change today's")}
            </Button>
          </>
        )}
      </div>
      <p className="text-sm text-ink-soft">{t("Write or change weather tables in Rolls & tables.")}</p>
    </section>
  );
}

export function LivingWorldView({ campaign: c, registry, onSave }: { campaign: Campaign; registry: ContentRegistry; onSave: Save }) {
  const [editing, setEditing] = useState<Scheme | null>(null);
  const cal = c.worldCalendar;
  if (!cal) return <StartCalendar campaign={c} onSave={onSave} />;
  const { schemes } = c.living;
  const setSchemes = (next: Scheme[]) => onSave({ ...c, living: { ...c.living, schemes: next } });
  const patch = (s: Scheme, p: Partial<Scheme>) => setSchemes(schemes.map((x) => (x.id === s.id ? { ...x, ...p } : x)));
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto">
          <span className="text-ink-soft">{t("Today in the world:")}</span> <strong className="font-serif text-xl">{worldDateText(cal, cal.today)}</strong>
        </p>
        <PassTime campaign={c} cal={cal} registry={registry} onSave={onSave} />
      </div>
      <WhatChanged campaign={c} cal={cal} onSave={onSave} />
      <section aria-label={t("Schemes")} className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="font-serif text-xl font-bold">{t("Schemes")}</h4>
          <span className="mr-auto text-xs text-ink-soft">{t("Only you see them.")}</span>
          <Button size="sm" onClick={() => setEditing(newScheme("", cal.today))}>
            <Plus /> {t("New scheme")}
          </Button>
        </div>
        {!schemes.length && <p className="text-ink-soft">{t("What are the players' rivals up to? Give a faction a plan, step by step, and it moves on as days pass.")}</p>}
        <ul className="grid gap-3 md:grid-cols-2">
          {schemes.map((s) => (
            <SchemeCard
              key={s.id}
              scheme={s}
              cal={cal}
              who={c.lore.entries.find((e) => e.id === s.entryId)?.name}
              onEdit={async () => {
                if (s.secret && !(await ask({ title: t("Look at the whole plan?"), body: t("You'd read what comes next, and that's no surprise anymore."), action: t("Look") }))) return;
                setEditing(s);
              }}
              onPause={() => patch(s, { paused: !s.paused, last: cal.today })}
              onStep={() => onSave(stepNow(c, s.id, rollDie))}
              onBack={() => onSave(stepBack(c, s.id))}
            />
          ))}
        </ul>
      </section>
      <StandingSection campaign={c} onSave={onSave} />
      <Weather campaign={c} cal={cal} registry={registry} onSave={onSave} />
      {editing && (
        <SchemeDialog
          campaign={c}
          value={editing}
          isNew={!schemes.some((s) => s.id === editing.id)}
          onClose={() => setEditing(null)}
          onSave={(s) => {
            setSchemes(schemes.some((x) => x.id === s.id) ? schemes.map((x) => (x.id === s.id ? s : x)) : [...schemes, s]);
            setEditing(null);
          }}
          onDelete={async () => {
            if (!(await ask({ title: t("Delete {name}?", { name: editing.name }), body: t("What it already did stays in the calendar."), action: t("Delete"), danger: true }))) return;
            setSchemes(schemes.filter((x) => x.id !== editing.id));
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function SchemeCard({
  scheme: s,
  cal,
  who,
  onEdit,
  onPause,
  onStep,
  onBack,
}: {
  scheme: Scheme;
  cal: WorldCalendar;
  who?: string;
  onEdit: () => void;
  onPause: () => void;
  onStep: () => void;
  onBack: () => void;
}) {
  const next = nextTurnOf(cal, s);
  const over = schemeOver(s);
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-lg border border-line p-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-serif text-lg leading-tight font-bold [overflow-wrap:anywhere]">{s.name}</p>
          {who && <p className="text-sm text-ink-soft">{who}</p>}
        </div>
        <Button size="sm" variant="quiet" className="px-2" aria-label={t("Change {name}", { name: s.name })} title={t("Change {name}", { name: s.name })} onClick={onEdit}>
          <Pencil />
        </Button>
      </div>
      <div role="img" aria-label={t("{n} of {of} steps done", { n: s.done, of: s.steps.length })} className="flex gap-1">
        {s.steps.map((_, i) => (
          <span key={i} className={cx("h-2 flex-1 rounded-full", i < s.done ? "bg-madder" : "bg-sunken")} />
        ))}
      </div>
      <p className="text-sm [overflow-wrap:anywhere]">
        {over ? (
          s.steps.length ? (
            <Badge>{t("scheme complete")}</Badge>
          ) : (
            t("No steps yet.")
          )
        ) : (
          <>
            {s.secret ? (
              <span className="text-ink-soft">{t("Nobody knows what comes next.")}</span>
            ) : (
              <>
                <span className="text-ink-soft">{t("Next:")}</span> <MentionText text={s.steps[s.done]} />
              </>
            )}
            <span className="block text-xs text-ink-soft">{s.paused ? t("Paused") : next && t("Around {date}", { date: worldDateText(cal, next) })}</span>
          </>
        )}
      </p>
      <div className="mt-auto flex flex-wrap gap-1.5">
        {!over && (
          <>
            <Button size="sm" onClick={onStep}>
              <StepForward /> {t("Happens now")}
            </Button>
            <Button size="sm" variant="quiet" onClick={onPause}>
              {s.paused ? <Play /> : <Pause />} {s.paused ? t("Go on") : t("Pause")}
            </Button>
          </>
        )}
        {s.done > 0 && (
          <Button size="sm" variant="quiet" onClick={onBack} title={t("The party got in the way: the last step is lost")}>
            <StepBack /> {t("Lose a step")}
          </Button>
        )}
      </div>
    </li>
  );
}

function SchemeDialog({
  campaign: c,
  value,
  isNew,
  onClose,
  onSave,
  onDelete,
}: {
  campaign: Campaign;
  value: Scheme;
  isNew: boolean;
  onClose: () => void;
  onSave: (s: Scheme) => void;
  onDelete: () => void;
}) {
  const [s, setS] = useState(value);
  const [steps, setSteps] = useState(value.steps.join("\n"));
  const [every, setEvery] = useState(String(value.every));
  const who = c.lore.entries.find((e) => e.id === s.entryId);
  const chances = [
    [100, t("Always")],
    [75, t("Usually")],
    [50, t("Half the time")],
    [25, t("Rarely")],
  ] as const;
  const save = () => {
    const list = steps
      .split("\n")
      .flatMap((x) => x.trim().slice(0, 200) || [])
      .slice(0, 50);
    onSave({ ...s, name: s.name.trim(), steps: list, done: Math.min(s.done, list.length), every: Math.min(MOST_DAYS, Math.max(1, Math.round(Number(every) || 7))) });
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto">
        <DialogTitle className="font-serif text-2xl font-bold">{isNew ? t("New scheme") : t("Change the scheme")}</DialogTitle>
        <DialogDescription className="sr-only">{t("A plan that moves on as days pass in the world. Only you see it.")}</DialogDescription>
        <Field label={t("Name")}>
          <input autoFocus className={inputClass} maxLength={200} value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} />
        </Field>
        {c.lore.entries.length > 0 &&
          (who ? (
            <p className="flex items-center gap-2 text-sm">
              {t("Behind it: {name}", { name: who.name })}
              <Button size="sm" variant="quiet" onClick={() => setS({ ...s, entryId: undefined })}>
                {t("Remove")}
              </Button>
            </p>
          ) : (
            <FindBox items={c.lore.entries} placeholder={t("Who is behind it, from your world…")} onPick={(x) => setS({ ...s, entryId: x.id })} />
          ))}
        <Field label={t("Steps, one a line")} hint={t("Write each as news: when it happens, it goes in the calendar.")}>
          <MentionArea rows={5} className={inputClass} value={steps} onChange={(e) => setSteps(e.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-4">
          <Field label={t("Days for a step")}>
            <input type="number" min={1} max={MOST_DAYS} className={cx(inputClass, "w-24")} value={every} onChange={(e) => setEvery(e.target.value)} />
          </Field>
          <Field label={t("How often it works")}>
            <SelectBox
              className="w-auto"
              value={String(s.chance)}
              onValueChange={(v) => setS({ ...s, chance: Number(v) })}
              options={[
                ...chances.map(([n, label]) => ({ value: String(n), label: `${label} (${n}%)` })),
                ...(chances.some(([n]) => n === s.chance) ? [] : [{ value: String(s.chance), label: `${s.chance}%` }]),
              ]}
            />
          </Field>
        </div>
        {who && (
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={s.swayed} onCheckedChange={(swayed) => setS({ ...s, swayed })} />
            <span>
              {t("What they think of the party changes it")}
              {s.swayed && ` (${t("now {n}%", { n: chanceOf(c, s) })})`}
            </span>
          </label>
        )}
        <DialogFooter>
          {!isNew && (
            <Button variant="quiet" className="mr-auto" onClick={onDelete}>
              <Trash2 /> {t("Delete")}
            </Button>
          )}
          <Button onClick={onClose}>{t("Cancel")}</Button>
          <Button variant="primary" disabled={!s.name.trim()} onClick={save}>
            {t("Save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
