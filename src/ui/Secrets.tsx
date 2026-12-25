/** Secrets and their clues (core/secrets.ts), GM only: what's left to find, and which mystery is about to get stuck. */
import { useState } from "react";
import { KeyRound, Plus, ScrollText, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Campaign } from "../core/campaign";
import type { Secret } from "../core/gmRecords";
import { clueToHandout, type SecretState, secretState } from "../core/secrets";
import { ask } from "./confirm";
import { Badge, Button, Chip, cx, inputClass, SelectBox } from "./kit";
import { MentionArea, MentionInput } from "./mentions";
import { t, tn } from "@/i18n";

type Clue = Secret["clues"][number];
const stateName = (s: Clue["state"]) => (s === "hidden" ? t("To be found") : s === "found" ? t("Found") : t("Lost"));
const STATES: Clue["state"][] = ["hidden", "found", "lost"];
const NOWHERE = "__none__";

export function SecretBadge({ state }: { state: SecretState }) {
  if (state === "solved") return <Badge tone="official">{t("Solved")}</Badge>;
  if (state === "stuck") return <Badge tone="private">{t("No clue left to find")}</Badge>;
  if (state === "thin") return <Badge tone="private">{t("One clue left")}</Badge>;
  return null;
}

export function SecretsPage({ campaign: c, onSave }: { campaign: Campaign; onSave: (c: Campaign) => void }) {
  const [title, setTitle] = useState("");
  const places = [{ value: NOWHERE, label: t("Anywhere") }, ...c.lore.entries.filter((e) => e.name.trim()).map((e) => ({ value: e.id, label: e.name }))];
  const patch = (id: string, p: Partial<Secret>) => onSave({ ...c, secrets: c.secrets.map((s) => (s.id === id ? { ...s, ...p } : s)) });
  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          onSave({ ...c, secrets: [{ id: crypto.randomUUID(), title: title.trim(), solved: false, clues: [] }, ...c.secrets] });
          setTitle("");
        }}
      >
        <input
          aria-label={t("New secret")}
          placeholder={t("What is there to find out?")}
          maxLength={300}
          className={cx(inputClass, "min-w-[min(14rem,100%)] flex-1")}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Button type="submit" disabled={!title.trim()}>
          <Plus /> {t("Add")}
        </Button>
      </form>
      {!c.secrets.length && <p className="text-ink-soft">{t("Write a secret and the clues that lead to it. Weaver warns you when only one clue is left. Only you see this.")}</p>}
      <ul className="grid items-start gap-3 lg:grid-cols-2">
        {c.secrets.map((s) => (
          <SecretCard
            key={s.id}
            secret={s}
            places={places}
            onChange={(p) => patch(s.id, p)}
            onHandout={(x) => {
              onSave(clueToHandout(c, x.text, t("Clue")));
              toast.success(t("Made a hidden handout. Show it when they find it."));
            }}
            onDelete={async () => {
              if (await ask({ title: t("Delete {name}?", { name: s.title }), action: t("Delete"), danger: true })) onSave({ ...c, secrets: c.secrets.filter((x) => x.id !== s.id) });
            }}
          />
        ))}
      </ul>
    </div>
  );
}

function SecretCard({
  secret: s,
  places,
  onChange,
  onHandout,
  onDelete,
}: {
  secret: Secret;
  places: { value: string; label: string }[];
  onChange: (p: Partial<Secret>) => void;
  onHandout: (c: Clue) => void;
  onDelete: () => void;
}) {
  const [text, setText] = useState("");
  const setClue = (id: string, p: Partial<Clue>) => onChange({ clues: s.clues.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  const state = secretState(s);
  return (
    <li className={cx("flex min-w-0 flex-col gap-2 rounded-lg border p-3", state === "stuck" || state === "thin" ? "border-madder/60" : "border-line")}>
      <div className="flex items-center gap-2">
        <KeyRound aria-hidden className="size-4 shrink-0 text-gold" />
        <input
          aria-label={t("Secret")}
          className={cx(inputClass, "min-w-0 flex-1 font-serif font-bold")}
          maxLength={300}
          value={s.title}
          onChange={(e) => e.target.value && onChange({ title: e.target.value })}
        />
        <Button size="sm" variant="quiet" className="px-2" aria-label={t("Delete {name}", { name: s.title })} title={t("Delete")} onClick={onDelete}>
          <Trash2 />
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Chip on={s.solved} onClick={() => onChange({ solved: !s.solved })}>
          {t("They worked it out")}
        </Chip>
        {state !== "solved" && <SecretBadge state={state} />}
        <span className="text-sm text-ink-soft">{tn(s.clues.length, "{n} clue", "{n} clues")}</span>
      </div>
      <ul className="flex flex-col gap-2">
        {s.clues.map((x) => (
          <li key={x.id} className={cx("flex flex-col gap-1.5 border-l-2 pl-2.5", x.state === "found" ? "border-moss" : x.state === "lost" ? "border-line opacity-60" : "border-gold")}>
            <MentionArea
              aria-label={t("Clue")}
              rows={1}
              maxLength={1000}
              className={cx(inputClass, "field-sizing-content min-h-9 resize-none")}
              value={x.text}
              onChange={(e) => e.target.value && setClue(x.id, { text: e.target.value })}
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <SelectBox
                size="sm"
                className="w-auto"
                aria-label={t("Is it found?")}
                value={x.state}
                onValueChange={(v) => setClue(x.id, { state: v as Clue["state"] })}
                options={STATES.map((v) => ({ value: v, label: stateName(v) }))}
              />
              {places.length > 1 && (
                <SelectBox
                  size="sm"
                  className="w-auto max-w-40"
                  aria-label={t("Where or with whom")}
                  value={places.some((p) => p.value === x.entryId) ? x.entryId! : NOWHERE}
                  onValueChange={(v) => setClue(x.id, { entryId: v === NOWHERE ? undefined : v })}
                  options={places}
                />
              )}
              <span className="ml-auto flex">
                <Button size="sm" variant="quiet" className="px-2" aria-label={t("Make a handout of it")} title={t("Make a handout of it")} onClick={() => onHandout(x)}>
                  <ScrollText />
                </Button>
                <Button
                  size="sm"
                  variant="quiet"
                  className="px-2"
                  aria-label={t("Remove the clue")}
                  title={t("Remove the clue")}
                  onClick={() => onChange({ clues: s.clues.filter((y) => y.id !== x.id) })}
                >
                  <Trash2 />
                </Button>
              </span>
            </div>
          </li>
        ))}
      </ul>
      {s.clues.length < 50 && (
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            onChange({ clues: [...s.clues, { id: crypto.randomUUID(), text: text.trim(), state: "hidden" }] });
            setText("");
          }}
        >
          <MentionInput
            wrapperClassName="min-w-0 flex-1"
            aria-label={t("New clue")}
            placeholder={t("A clue that leads there…")}
            maxLength={1000}
            className={cx(inputClass, "h-8 text-sm")}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <Button size="sm" type="submit" disabled={!text.trim()}>
            {t("Add")}
          </Button>
        </form>
      )}
    </li>
  );
}
