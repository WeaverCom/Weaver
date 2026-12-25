/**
 * Session zero: what the table agrees on before playing. Players can also tell the GM a limit in private: it's kept
 * on their character, reaches only the GM's device, and is shown there without a name.
 */
import { useState } from "react";
import { Lock, Trash2 } from "lucide-react";
import type { Campaign } from "../core/campaign";
import type { Character, Limit } from "../core/character";
import { Badge, Button, cx, Field, inputClass, SelectBox } from "./kit";
import { MentionArea } from "./mentions";
import { t } from "@/i18n";

const kindName = (k: Limit["kind"]) => (k === "line" ? t("Never") : t("Off screen"));

function LimitList({ limits, onRemove, action }: { limits: Limit[]; onRemove?: (id: string) => void; action?: { label: string; run: (l: Limit) => void } }) {
  if (!limits.length) return null;
  return (
    <ul className="flex flex-col gap-1">
      {limits.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center gap-2">
          <Badge tone={l.kind === "line" ? "private" : "neutral"}>{kindName(l.kind)}</Badge>
          <span className="min-w-0 flex-1 basis-40 break-words">{l.text}</span>
          {action && (
            <Button size="sm" onClick={() => action.run(l)}>
              {action.label}
            </Button>
          )}
          {onRemove && (
            <button
              type="button"
              aria-label={t("Remove {name}", { name: l.text })}
              className="grid size-8 place-items-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink"
              onClick={() => onRemove(l.id)}
            >
              <Trash2 className="size-4" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function AddLimit({ onAdd, label }: { onAdd: (l: Limit) => void; label: string }) {
  const [text, setText] = useState("");
  const [kind, setKind] = useState<Limit["kind"]>("line");
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        onAdd({ id: crypto.randomUUID(), text: text.trim(), kind });
        setText("");
      }}
    >
      <input
        aria-label={label}
        placeholder={t("Something to keep out of the game…")}
        maxLength={500}
        className={cx(inputClass, "min-w-[min(14rem,100%)] flex-1")}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <SelectBox
        className="w-auto"
        aria-label={t("How far")}
        value={kind}
        onValueChange={(v) => setKind(v as Limit["kind"])}
        options={(["line", "veil"] as const).map((k) => ({ value: k, label: kindName(k) }))}
      />
      <Button type="submit" disabled={!text.trim()}>
        {t("Add")}
      </Button>
    </form>
  );
}

export function SessionZeroPage({ campaign: c, mine, onSave, onUpdateCharacter }: { campaign: Campaign; mine: Character[]; onSave: (c: Campaign) => void; onUpdateCharacter: (c: Character) => void }) {
  const zero = c.zero;
  const set = (patch: Partial<typeof zero>) => onSave({ ...c, zero: { ...zero, ...patch } });
  if (c.role === "dm") {
    // By what they say, so the order gives no one away; the same limit from two players is one line.
    const told = [...new Map(c.party.flatMap((p) => p.limits).map((l) => [`${l.kind} ${l.text.toLowerCase()}`, l])).values()].sort((a, b) => a.text.localeCompare(b.text));
    const agreed = new Set(zero.limits.map((l) => l.text.toLowerCase()));
    return (
      <div className="flex flex-col gap-5">
        <Field label={t("Tone")}>
          <MentionArea rows={3} className={cx(inputClass, "font-serif")} placeholder={t("Grim or silly, heroic or desperate…")} value={zero.tone} onChange={(e) => set({ tone: e.target.value })} />
        </Field>
        <Field label={t("What we expect of each other")}>
          <MentionArea
            rows={4}
            className={cx(inputClass, "font-serif")}
            placeholder={t("Missing a session, phones at the table, fights between characters…")}
            value={zero.expectations}
            onChange={(e) => set({ expectations: e.target.value })}
          />
        </Field>
        <section className="flex flex-col gap-2">
          <h4 className="font-medium">{t("Limits everyone sees")}</h4>
          <LimitList limits={zero.limits} onRemove={(id) => set({ limits: zero.limits.filter((l) => l.id !== id) })} />
          <AddLimit label={t("Limit")} onAdd={(l) => set({ limits: [...zero.limits, l] })} />
        </section>
        <section className="flex flex-col gap-2 rounded-lg border border-line bg-sunken/40 p-4">
          <h4 className="flex items-center gap-2 font-medium">
            <Lock aria-hidden className="size-4" /> {t("Told to you in private")}
          </h4>
          {told.length ? (
            <LimitList
              limits={told}
              action={{
                label: t("Show everyone"),
                run: (l) => !agreed.has(l.text.toLowerCase()) && set({ limits: [...zero.limits, { ...l, id: crypto.randomUUID() }] }),
              }}
            />
          ) : (
            <p className="text-sm text-ink-soft">{t("Nothing yet. Players can add limits here from their side; you see them without a name.")}</p>
          )}
        </section>
      </div>
    );
  }
  const holder = mine.find((m) => m.limits.length) ?? mine[0];
  const saveLimits = (limits: Limit[]) => holder && onUpdateCharacter({ ...holder, limits, updatedAt: new Date().toISOString() });
  return (
    <div className="flex flex-col gap-5">
      {!zero.tone.trim() && !zero.expectations.trim() && !zero.limits.length && <p className="text-ink-soft">{t("Your GM hasn't written anything here yet.")}</p>}
      {(
        [
          [t("Tone"), zero.tone],
          [t("What we expect of each other"), zero.expectations],
        ] as const
      ).map(
        ([title, text]) =>
          text.trim() && (
            <div key={title}>
              <h4 className="font-medium">{title}</h4>
              <p className="max-w-[68ch] font-serif whitespace-pre-line">{text}</p>
            </div>
          ),
      )}
      {zero.limits.length > 0 && (
        <section className="flex flex-col gap-2">
          <h4 className="font-medium">{t("Limits")}</h4>
          <LimitList limits={zero.limits} />
        </section>
      )}
      <section className="flex flex-col gap-2 rounded-lg border border-line bg-sunken/40 p-4">
        <h4 className="flex items-center gap-2 font-medium">
          <Lock aria-hidden className="size-4" /> {t("Tell your GM in private")}
        </h4>
        {holder ? (
          <>
            <p className="max-w-[68ch] text-sm text-ink-soft">{t("Your GM sees it without your name. It's kept in your character's file, so only send that file to your GM.")}</p>
            <LimitList limits={holder.limits} onRemove={(id) => saveLimits(holder.limits.filter((l) => l.id !== id))} />
            {holder.limits.length < 50 && <AddLimit label={t("Private limit")} onAdd={(l) => saveLimits([...holder.limits, l])} />}
          </>
        ) : (
          <p className="text-sm text-ink-soft">{t("Add a character to this campaign (Your characters) first.")}</p>
        )}
      </section>
    </div>
  );
}
