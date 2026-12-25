/** Downtime (core/downtime.ts): the GM gives free days and writes how they went; players say what they do with them. */
import { useState } from "react";
import { Hammer, Hourglass } from "lucide-react";
import { toast } from "sonner";
import type { Campaign } from "../core/campaign";
import type { Character } from "../core/character";
import { choosePlan, downtimeEnds, openDowntime, planFor, resultFor, writeResult } from "../core/downtime";
import type { Downtime } from "../core/gmRecords";
import type { ContentRegistry } from "../core/registry";
import { worldDateText } from "../core/worldCalendar";
import { ask } from "./confirm";
import { Badge, Button, Chip, cx, Field, inputClass } from "./kit";
import { PassTime } from "./LivingWorld";
import { MentionArea, MentionInput, MentionText } from "./mentions";
import { StartCalendar } from "./WorldCalendarView";
import { t, tn } from "@/i18n";

const usual = () => [t("Craft something"), t("Train"), t("Research"), t("Work for pay"), t("Meet people"), t("Rest")];

export function DowntimePage({ campaign: c, registry, onSave }: { campaign: Campaign; registry: ContentRegistry; onSave: (c: Campaign) => void }) {
  const cal = c.worldCalendar;
  const d = c.downtime;
  if (!cal) return <StartCalendar campaign={c} onSave={onSave} />;
  if (!d) return <GiveDays campaign={c} onSave={onSave} />;
  const end = downtimeEnds(c, d)!;
  const close = async () => {
    if (d.done || (await ask({ title: t("Call off the free days?"), body: t("What the players chose and what you wrote is removed."), action: t("Call off"), danger: true })))
      onSave({ ...c, downtime: undefined });
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="mr-auto">
          <strong className="font-serif text-xl">{tn(d.days, "{n} free day", "{n} free days")}</strong>{" "}
          <span className="text-ink-soft">{d.done ? t("over, and the players have the results") : t("until {date}", { date: worldDateText(cal, end) })}</span>
        </p>
        <Button size="sm" variant={d.done ? "primary" : "quiet"} onClick={close}>
          {d.done ? t("Clear") : t("Call off")}
        </Button>
      </div>
      {!d.done && <PassTime campaign={c} cal={cal} registry={registry} onSave={onSave} />}
      {!c.party.length && <p className="text-ink-soft">{t("No characters in the party yet.")}</p>}
      <ul className="flex flex-col gap-3">
        {c.party.map((ch) => {
          const plan = planFor(d, ch);
          const r = resultFor(d, ch.id);
          return (
            <li key={ch.id} aria-label={ch.name} className="flex flex-col gap-2 rounded-lg border border-line p-3">
              <p className="flex flex-wrap items-center gap-2">
                <strong className="font-serif text-lg">{ch.name}</strong>
                {plan ? <Badge tone="official">{plan.activity}</Badge> : <span className="text-sm text-ink-soft">{t("hasn't chosen yet")}</span>}
                {plan?.note && (
                  <span className="min-w-0 text-sm [overflow-wrap:anywhere]">
                    <MentionText text={plan.note} />
                  </span>
                )}
              </p>
              {d.done ? (
                <p className="font-serif whitespace-pre-line">
                  <MentionText text={r.text} />
                  {r.gp > 0 && ` (${t("{n} gp", { n: r.gp })})`}
                </p>
              ) : (
                <div className="flex flex-wrap items-end gap-2">
                  <Field label={t("How it goes")} className="min-w-[min(14rem,100%)] flex-1">
                    <MentionArea
                      rows={1}
                      maxLength={2000}
                      className={cx(inputClass, "field-sizing-content min-h-9 resize-none font-serif")}
                      placeholder={t("They read it once the days are over…")}
                      value={r.text}
                      onChange={(e) => onSave(writeResult(c, ch.id, { text: e.target.value }))}
                    />
                  </Field>
                  <Field label={t("Gold earned")} className="w-28">
                    <input
                      type="number"
                      min={0}
                      className={inputClass}
                      placeholder="0"
                      value={r.gp || ""}
                      onChange={(e) => onSave(writeResult(c, ch.id, { gp: Math.min(10_000_000, Math.max(0, Math.round(Number(e.target.value) || 0))) }))}
                    />
                  </Field>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function GiveDays({ campaign: c, onSave }: { campaign: Campaign; onSave: (c: Campaign) => void }) {
  const [days, setDays] = useState("7");
  const [text, setText] = useState(() => usual().join("\n"));
  const n = Math.min(10_000, Math.max(0, Math.round(Number(days) || 0)));
  const activities = [...new Set(text.split("\n").flatMap((x) => x.trim().slice(0, 100) || []))].slice(0, 40);
  return (
    <form
      className="flex max-w-lg flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (n && activities.length) onSave(openDowntime(c, n, activities));
      }}
    >
      <p className="text-ink-soft">{t("Give the characters some free days. Each player says on their own device what theirs does, and reads how it went once those days pass in the world.")}</p>
      <Field label={t("Free days")}>
        <input type="number" min={1} max={10000} className={cx(inputClass, "w-28")} value={days} onChange={(e) => setDays(e.target.value)} />
      </Field>
      <Field label={t("What they can do, one a line")}>
        <textarea rows={6} className={inputClass} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <div>
        <Button variant="primary" type="submit" disabled={!n || !activities.length}>
          <Hourglass /> {t("Give them these days")}
        </Button>
      </div>
    </form>
  );
}

/** The player's side, on the campaign's overview. */
export function DowntimeCard({ campaign: c, mine, onUpdateCharacter }: { campaign: Campaign; mine: Character[]; onUpdateCharacter: (c: Character) => void }) {
  const d = c.downtime;
  const who = mine.filter((m) => m.status === "active" && (!d?.done || d.results.some((r) => r.characterId === m.id)));
  if (!d || !who.length) return null;
  return (
    <section aria-label={t("Free days")} className="flex flex-col gap-3 rounded-lg border border-gold/60 bg-gold-wash/40 p-3">
      <h3 className="flex items-center gap-2 font-serif text-xl font-bold">
        <Hammer aria-hidden className="size-5 text-gold" /> {d.done ? t("How your free days went") : tn(d.days, "{n} free day", "{n} free days")}
      </h3>
      {who.map((ch) => (d.done ? <Result key={ch.id} name={ch.name} r={resultFor(d, ch.id)} /> : <Choose key={`${d.id}:${ch.id}`} character={ch} downtime={d} onSave={onUpdateCharacter} />))}
    </section>
  );
}

const Result = ({ name, r }: { name: string; r: Downtime["results"][number] }) => (
  <p className="font-serif [overflow-wrap:anywhere] whitespace-pre-line">
    <strong>{name}:</strong> <MentionText text={r.text} /> {r.gp > 0 && t("Earned {n} gp.", { n: r.gp })}
  </p>
);

function Choose({ character: ch, downtime: d, onSave }: { character: Character; downtime: Downtime; onSave: (c: Character) => void }) {
  const plan = planFor(d, ch);
  const [activity, setActivity] = useState(plan?.activity ?? "");
  const [note, setNote] = useState(plan?.note ?? "");
  const same = activity === (plan?.activity ?? "") && note.trim() === (plan?.note ?? "");
  return (
    <form
      aria-label={ch.name}
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(choosePlan(ch, d, activity, note));
        toast.success(t("Your GM will see it."));
      }}
    >
      <p>{t("What does {name} do?", { name: ch.name })}</p>
      <div className="flex flex-wrap gap-1.5">
        {d.activities.map((x) => (
          <Chip key={x} on={activity === x} className="h-auto min-h-8 text-left" onClick={() => setActivity(activity === x ? "" : x)}>
            {x}
          </Chip>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <MentionInput
          wrapperClassName="min-w-[min(12rem,100%)] flex-1"
          aria-label={t("Details")}
          placeholder={t("Details: what, where, with whom…")}
          maxLength={500}
          className={inputClass}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <Button type="submit" variant="primary" disabled={same || (!activity && !plan)}>
          {t("Tell your GM")}
        </Button>
      </div>
    </form>
  );
}
