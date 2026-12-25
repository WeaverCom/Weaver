/** Rumours (core/rumours.ts), GM only: read what people say, decide what the players hear. */
import { useState } from "react";
import { Megaphone, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Campaign } from "../core/campaign";
import type { Rumour } from "../core/gmRecords";
import { addRumours, forgetRumour, tellRumour } from "../core/rumours";
import { worldDateText } from "../core/worldCalendar";
import { Badge, Button, cx, Disclosure, inputClass, Paged, SelectBox } from "./kit";
import { MentionArea, MentionInput, MentionText } from "./mentions";
import { t } from "@/i18n";

const truthName = (x: Rumour["truth"]) => (x === "true" ? t("True") : x === "partly" ? t("Partly true") : t("False"));
const TRUTHS: Rumour["truth"][] = ["true", "partly", "false"];

export function RumoursPage({ campaign: c, onSave }: { campaign: Campaign; onSave: (c: Campaign) => void }) {
  const [text, setText] = useState("");
  const patch = (id: string, p: Partial<Rumour>) => onSave({ ...c, rumours: c.rumours.map((r) => (r.id === id ? { ...r, ...p } : r)) });
  const waiting = c.rumours.filter((r) => !r.told);
  const told = c.rumours.filter((r) => r.told);
  const when = (r: Rumour) => c.worldCalendar && r.date && <span className="text-xs text-ink-soft">{worldDateText(c.worldCalendar, r.date)}</span>;
  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          onSave(addRumours(c, [{ id: crypto.randomUUID(), text: text.trim(), truth: "true", told: false, ...(c.worldCalendar ? { date: c.worldCalendar.today } : {}) }]));
          setText("");
        }}
      >
        <MentionInput
          wrapperClassName="min-w-[min(14rem,100%)] flex-1"
          aria-label={t("New rumour")}
          placeholder={t("What people say…")}
          maxLength={500}
          className={inputClass}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" disabled={!text.trim()}>
          <Plus /> {t("Add")}
        </Button>
      </form>
      {!waiting.length && <p className="text-ink-soft">{t("When a scheme takes a step, three rumours about it show up here. Players hear only the ones you tell.")}</p>}
      <Paged items={waiting} size={9}>
        {(shown) => (
          <ul aria-label={t("Not told yet")} className="divide-y divide-line rounded-lg border border-line empty:hidden">
            {shown.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <MentionArea
                  wrapperClassName="flex min-w-[min(16rem,100%)] flex-1"
                  aria-label={t("Rumour")}
                  rows={1}
                  maxLength={500}
                  className={cx(inputClass, "field-sizing-content min-h-9 resize-none font-serif")}
                  value={r.text}
                  onChange={(e) => e.target.value && patch(r.id, { text: e.target.value })}
                />
                {when(r)}
                <SelectBox
                  size="sm"
                  className="w-auto"
                  aria-label={t("How true it is")}
                  value={r.truth}
                  onValueChange={(v) => patch(r.id, { truth: v as Rumour["truth"] })}
                  options={TRUTHS.map((x) => ({ value: x, label: truthName(x) }))}
                />
                <span className="flex items-center gap-1">
                  <Button
                    size="sm"
                    onClick={() => {
                      onSave(tellRumour(c, r.id));
                      toast.success(t("The players can read it in their handouts."));
                    }}
                  >
                    <Megaphone /> {t("Tell the players")}
                  </Button>
                  <Button size="sm" variant="quiet" className="px-2" aria-label={t("Forget it")} title={t("Forget it")} onClick={() => onSave(forgetRumour(c, r.id))}>
                    <Trash2 />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Paged>
      {told.length > 0 && (
        <Disclosure summary={<span className="text-sm font-medium text-indigo">{t("Already told ({n})", { n: told.length })}</span>}>
          <ul className="flex flex-col gap-1.5">
            {told.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 basis-60 font-serif [overflow-wrap:anywhere]">
                  <MentionText text={r.text} />
                </span>
                {when(r)}
                <Badge>{truthName(r.truth)}</Badge>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </div>
  );
}
