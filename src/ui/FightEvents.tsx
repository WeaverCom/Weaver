/** What a fight still has in store (core/fightEvents.ts), GM only: written ahead or on the spot, announced at its round. */
import { useState } from "react";
import { BellRing, Hourglass, Trash2 } from "lucide-react";
import type { Combat } from "../core/campaign";
import { comingUp, eventsAt } from "../core/fightEvents";
import type { FightEvent } from "../core/gmRecords";
import { Button, cx, inputClass } from "./kit";
import { plainMentions } from "../core/mentions";
import { MentionInput, MentionText } from "./mentions";
import { list, t } from "@/i18n";

const MOST = 1_000;
const round = (v: string, otherwise: number) => Math.min(MOST, Math.max(1, Math.round(Number(v)) || otherwise));

export function EventsEditor({ events, onChange, from = 1 }: { events: FightEvent[]; onChange: (e: FightEvent[]) => void; from?: number }) {
  const [text, setText] = useState("");
  const [at, setAt] = useState("");
  const patch = (id: string, p: Partial<FightEvent>) => onChange(events.map((e) => (e.id === id ? { ...e, ...p } : e)));
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {events.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center gap-1.5 text-sm">
            <label className="flex items-center gap-1.5 text-ink-soft">
              {t("Round")}
              <input type="number" min={1} max={MOST} className={cx(inputClass, "h-8 w-16")} value={e.round} onChange={(ev) => patch(e.id, { round: round(ev.target.value, e.round) })} />
            </label>
            <MentionInput
              wrapperClassName="min-w-[min(12rem,100%)] flex-1"
              aria-label={t("What happens")}
              maxLength={500}
              className={cx(inputClass, "h-8")}
              value={e.text}
              onChange={(ev) => ev.target.value && patch(e.id, { text: ev.target.value })}
            />
            <label className="flex items-center gap-1.5 text-ink-soft" title={t("Empty: it happens once.")}>
              {t("again every")}
              <input
                type="number"
                min={1}
                max={MOST}
                placeholder="–"
                className={cx(inputClass, "h-8 w-16")}
                value={e.every ?? ""}
                onChange={(ev) => patch(e.id, { every: ev.target.value === "" ? undefined : round(ev.target.value, 1) })}
              />
            </label>
            <button
              type="button"
              aria-label={t("Remove {name}", { name: plainMentions(e.text) })}
              className="grid size-7 place-items-center rounded text-ink-soft hover:bg-sunken"
              onClick={() => onChange(events.filter((x) => x.id !== e.id))}
            >
              <Trash2 className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      {events.length < 100 && (
        <form
          className="flex flex-wrap items-center gap-1.5"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (!text.trim()) return;
            onChange([...events, { id: crypto.randomUUID(), round: round(at, from + 1), text: text.trim() }]);
            setText("");
            setAt("");
          }}
        >
          <input
            type="number"
            min={1}
            max={MOST}
            aria-label={t("In round")}
            placeholder={String(from + 1)}
            title={t("In round")}
            className={cx(inputClass, "h-8 w-16")}
            value={at}
            onChange={(e) => setAt(e.target.value)}
          />
          <MentionInput
            wrapperClassName="min-w-0 flex-1"
            aria-label={t("New event")}
            placeholder={t("The bridge gives way, the water rises…")}
            maxLength={500}
            className={cx(inputClass, "h-8")}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <Button size="sm" type="submit" disabled={!text.trim()}>
            {t("Add")}
          </Button>
        </form>
      )}
    </div>
  );
}

/** Above the fighters: what happens this round, and a hint of what's next. */
export function RoundNews({ combat }: { combat: Combat }) {
  const now = combat.active ? eventsAt(combat, combat.round) : [];
  const joined = combat.active ? combat.combatants.filter((x) => x.joined === combat.round) : [];
  const next = comingUp(combat);
  if (!now.length && !joined.length && !next) return null;
  return (
    <div className="flex flex-col gap-1.5">
      {(now.length > 0 || joined.length > 0) && (
        <div role="status" aria-label={t("This round")} className="flex items-start gap-2 rounded-lg border border-gold bg-gold-wash/60 px-3 py-2">
          <BellRing aria-hidden className="mt-1 size-4 shrink-0 text-gold" />
          <div className="min-w-0 font-serif text-lg leading-snug [overflow-wrap:anywhere]">
            {now.map((e) => (
              <p key={e.id}>
                <MentionText text={e.text} />
              </p>
            ))}
            {joined.length > 0 && <p>{t("They join the fight: {names}", { names: list(joined.map((x) => x.name)) })}</p>}
          </div>
        </div>
      )}
      {next && (
        <p className="flex items-center gap-1.5 text-sm text-ink-soft">
          <Hourglass aria-hidden className="size-3.5 shrink-0" />
          <span className="min-w-0 truncate">
            {t("Round {n}: {what}", {
              n: next.round,
              what: [...next.events.map((e) => plainMentions(e.text)), ...(next.foes.length ? [t("joining: {names}", { names: list(next.foes) })] : [])].join(" · "),
            })}
          </span>
        </p>
      )}
    </div>
  );
}
