/** What factions and people think of the party (core/standing.ts), GM only. */
import { useState } from "react";
import { Minus, Plus, X } from "lucide-react";
import type { Campaign } from "../core/campaign";
import type { Standing } from "../core/gmRecords";
import { addDeed, dropStanding, watchStanding } from "../core/standing";
import { worldDateText } from "../core/worldCalendar";
import { ask } from "./confirm";
import { Button, cx, Disclosure, fmtMod, inputClass } from "./kit";
import { MentionInput, MentionText } from "./mentions";
import { FindBox } from "./world/FindBox";
import { t } from "@/i18n";

const feeling = (n: number) => (n <= -6 ? t("Enemies") : n <= -2 ? t("Wary") : n < 2 ? t("Neutral") : n < 6 ? t("Friendly") : t("Allies"));

export function StandingSection({ campaign: c, onSave }: { campaign: Campaign; onSave: (c: Campaign) => void }) {
  const names = new Map(c.lore.entries.map((e) => [e.id, e.name]));
  // An entry deleted from the world takes its row away with it.
  const rows = c.standings.filter((s) => names.has(s.entryId));
  const others = c.lore.entries.filter((e) => e.name.trim() && !e.image && !c.standings.some((s) => s.entryId === e.id));
  return (
    <section aria-label={t("What they think of the party")} className="flex flex-col gap-2">
      <h4 className="font-serif text-xl font-bold">{t("What they think of the party")}</h4>
      {!rows.length && (
        <p className="text-ink-soft">
          {c.lore.entries.length
            ? t("Pick a faction or a person, and note what the party does for or against them. It can sway their schemes and shop prices.")
            : t("Add factions and people in World first.")}
        </p>
      )}
      <ul className="grid gap-3 md:grid-cols-2">
        {rows.map((s) => (
          <StandingCard
            key={s.entryId}
            standing={s}
            name={names.get(s.entryId)!}
            campaign={c}
            onDeed={(change, why) => onSave(addDeed(c, s.entryId, change, why))}
            onDrop={async () => {
              if (await ask({ title: t("Stop following {name}?", { name: names.get(s.entryId)! }), body: t("The score and the deeds are removed."), action: t("Remove"), danger: true }))
                onSave(dropStanding(c, s.entryId));
            }}
          />
        ))}
      </ul>
      {others.length > 0 && <FindBox className="max-w-sm" items={others} placeholder={t("Follow a faction or a person…")} onPick={(e) => onSave(watchStanding(c, e.id))} />}
    </section>
  );
}

function StandingCard({ standing: s, name, campaign: c, onDeed, onDrop }: { standing: Standing; name: string; campaign: Campaign; onDeed: (change: number, why: string) => void; onDrop: () => void }) {
  const [why, setWhy] = useState("");
  const deed = (change: number) => {
    onDeed(change, why);
    setWhy("");
  };
  const tone = s.score <= -2 ? "bg-madder" : s.score >= 2 ? "bg-moss" : "bg-gold";
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-lg border border-line p-3">
      <div className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 font-serif text-lg leading-tight font-bold [overflow-wrap:anywhere]">{name}</span>
        <span className="text-sm whitespace-nowrap">
          {feeling(s.score)} <strong className="tabular-nums">{fmtMod(s.score)}</strong>
        </span>
        <Button size="sm" variant="quiet" className="px-2" aria-label={t("Stop following {name}", { name })} title={t("Stop following {name}", { name })} onClick={onDrop}>
          <X />
        </Button>
      </div>
      <div aria-hidden className="relative h-2 rounded-full bg-sunken">
        <span className={cx("absolute inset-y-0 rounded-full", tone)} style={{ left: `${50 + Math.min(0, s.score) * 5}%`, width: `${Math.max(1.5, Math.abs(s.score) * 5)}%` }} />
      </div>
      <div className="flex items-center gap-1.5">
        <MentionInput
          wrapperClassName="min-w-0 flex-1"
          aria-label={t("What the party did")}
          placeholder={t("What the party did…")}
          maxLength={300}
          className={cx(inputClass, "h-8 text-sm")}
          value={why}
          onChange={(e) => setWhy(e.target.value)}
        />
        <Button size="sm" className="px-2" aria-label={t("{name} likes it less", { name })} title={t("{name} likes it less", { name })} onClick={() => deed(-1)}>
          <Minus />
        </Button>
        <Button size="sm" className="px-2" aria-label={t("{name} likes it", { name })} title={t("{name} likes it", { name })} onClick={() => deed(1)}>
          <Plus />
        </Button>
      </div>
      {s.deeds.length > 0 && (
        <Disclosure summary={<span className="text-sm text-indigo">{t("Deeds")}</span>}>
          <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto text-sm">
            {s.deeds.map((d) => (
              <li key={d.id} className="flex gap-2">
                <strong className="w-6 shrink-0 tabular-nums">{fmtMod(d.change)}</strong>
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <MentionText text={d.why || t("No reason noted")} />
                  {c.worldCalendar && d.date && <span className="text-xs text-ink-soft"> · {worldDateText(c.worldCalendar, d.date)}</span>}
                </span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </li>
  );
}
