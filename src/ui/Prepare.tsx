/** Before the game (core/prepare.ts), GM only: everything worth a look before the players arrive, on one page. */
import { useState, type ReactNode } from "react";
import { ImageDown, MonitorPlay, Plus, Trash2, WandSparkles, X } from "lucide-react";
import type { Campaign, SessionNote } from "../core/campaign";
import type { LoreEntry } from "../core/lore";
import { draftRecap, lastSession, likelyFaces } from "../core/prepare";
import type { ContentRegistry } from "../core/registry";
import { secretsInDanger, secretState } from "../core/secrets";
import { ask } from "./confirm";
import { plainMentions } from "../core/mentions";
import { creatureOf } from "./Creature";
import { campaignLook } from "./panels";
import { SharePicture } from "./share/SharePicture";
import { displayUrl } from "./displayLink";
import { DifficultyLine } from "./Encounters";
import { Badge, Button, cx, Disclosure, inputClass } from "./kit";
import { WhatChanged } from "./LivingWorld";
import { MentionArea, MentionInput, MentionText } from "./mentions";
import { SecretBadge } from "./Secrets";
import { FindBox } from "./world/FindBox";
import { t } from "@/i18n";

type Save = (c: Campaign) => void;
type Go = (section: "handouts" | "combat" | "sessions", page?: string) => void;

const Part = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <section aria-label={title} className="flex min-w-0 flex-col gap-2 border-t border-line pt-3">
    <div className="flex flex-wrap items-center gap-2">
      <h4 className="mr-auto font-serif text-xl font-bold">{title}</h4>
      {action}
    </div>
    {children}
  </section>
);

export function PreparePage({ campaign: c, registry, onSave, onGo }: { campaign: Campaign; registry: ContentRegistry; onSave: Save; onGo: Go }) {
  const quests = c.handouts.filter((h) => h.kind === "quest" && h.status === "open");
  const danger = secretsInDanger(c);
  const last = lastSession(c);
  const go = (section: Parameters<Go>[0], page?: string) => (
    <Button size="sm" variant="quiet" onClick={() => onGo(section, page)}>
      {t("Open")}
    </Button>
  );
  return (
    <div className="flex flex-col gap-3">
      {c.worldCalendar && c.living.since && <WhatChanged campaign={c} cal={c.worldCalendar} onSave={onSave} />}
      <div className="grid items-start gap-3 lg:grid-cols-2">
        {last && <Recap key={last.id} campaign={c} session={last} onSave={onSave} />}
        <Todo campaign={c} onSave={onSave} />
        <Faces campaign={c} onSave={onSave} />
        <Part title={t("Open quests")} action={go("handouts")}>
          {quests.length ? (
            <ul className="flex flex-col gap-1">
              {quests.map((q) => (
                <li key={q.id}>
                  <Disclosure
                    summary={
                      <span className="font-medium">
                        {q.title} {q.hidden && <Badge>{t("hidden")}</Badge>}
                      </span>
                    }
                  >
                    <MentionText text={q.body || t("Nothing written yet.")} className="font-serif text-sm" />
                  </Disclosure>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-soft">{t("No open quests.")}</p>
          )}
        </Part>
        <Part title={t("Prepared fights")} action={go("combat")}>
          {c.encounters.length ? (
            <ul className="flex flex-col gap-1">
              {c.encounters.map((e) => (
                <li key={e.id} className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-medium">{e.name}</span>
                  <span className="text-sm text-ink-soft">{e.members.map((m) => (m.count > 1 ? `${m.count} × ${m.name}` : m.name)).join(", ")}</span>
                  <span className="text-sm">
                    <DifficultyLine short encounter={e} party={c.party} registry={registry} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-soft">{t("No fights prepared.")}</p>
          )}
        </Part>
        {danger.length > 0 && (
          <Part title={t("Secrets that may get stuck")} action={go("sessions", "secrets")}>
            <ul className="flex flex-col gap-1.5">
              {danger.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{s.title}</span>
                  <SecretBadge state={secretState(s)} />
                </li>
              ))}
            </ul>
          </Part>
        )}
      </div>
    </div>
  );
}

function Recap({ campaign: c, session: s, onSave }: { campaign: Campaign; session: SessionNote; onSave: Save }) {
  const set = (recap: string) => onSave({ ...c, sessions: c.sessions.map((x) => (x.id === s.id ? { ...x, recap: recap || undefined } : x)) });
  const [sharing, setSharing] = useState(false);
  const draft = async () => {
    if (s.recap?.trim() && !(await ask({ title: t("Write it again from the notes?"), body: t("It replaces what's there."), action: t("Write again") }))) return;
    set(draftRecap(c, s));
  };
  const show = () => {
    onSave({ ...c, display: { show: "recap", id: s.id, label: "" } });
    window.open(displayUrl(c.id), `weaver-display-${c.id}`, "popup");
  };
  return (
    <Part title={t("Last time on…")} action={<span className="text-sm text-ink-soft">{s.title}</span>}>
      <MentionArea
        aria-label={t("Last time on…")}
        rows={4}
        maxLength={5000}
        className={cx(inputClass, "field-sizing-content max-h-60 font-serif")}
        placeholder={t("A few lines to read out, or to show on the table's screen…")}
        value={s.recap ?? ""}
        onChange={(e) => set(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={draft}>
          <WandSparkles /> {t("Draft it from the notes")}
        </Button>
        <Button size="sm" variant="primary" disabled={!s.recap?.trim()} onClick={show} className="max-md:hidden">
          <MonitorPlay /> {t("Show it on the display")}
        </Button>
        <Button size="sm" disabled={!s.recap?.trim()} onClick={() => setSharing(true)}>
          <ImageDown /> {t("Share a picture")}
        </Button>
        <SharePicture
          open={sharing}
          onClose={() => setSharing(false)}
          look={campaignLook(c)}
          poster={{ creature: creatureOf(c), title: c.name, line: t("Last time on…"), text: plainMentions(s.recap ?? "") }}
        />
      </div>
    </Part>
  );
}

function Todo({ campaign: c, onSave }: { campaign: Campaign; onSave: Save }) {
  const [text, setText] = useState("");
  const { todo } = c.prep;
  const set = (next: typeof todo) => onSave({ ...c, prep: { ...c.prep, todo: next } });
  const done = todo.filter((x) => x.done).length;
  return (
    <Part
      title={t("To prepare")}
      action={
        done > 0 && (
          <Button size="sm" variant="quiet" onClick={() => set(todo.filter((x) => !x.done))}>
            <Trash2 /> {t("Remove the done")}
          </Button>
        )
      }
    >
      <ul className="flex flex-col gap-1 empty:hidden">
        {todo.map((x) => (
          <li key={x.id}>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1 size-4 shrink-0" checked={x.done} onChange={() => set(todo.map((y) => (y.id === x.id ? { ...y, done: !y.done } : y)))} />
              <span className={cx("min-w-0 [overflow-wrap:anywhere]", x.done && "text-ink-soft line-through")}>
                <MentionText text={x.text} />
              </span>
            </label>
          </li>
        ))}
      </ul>
      {todo.length < 200 && (
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            set([...todo, { id: crypto.randomUUID(), text: text.trim(), done: false }]);
            setText("");
          }}
        >
          <MentionInput
            wrapperClassName="min-w-0 flex-1"
            aria-label={t("Something to prepare")}
            placeholder={t("A map to draw, a voice to practise…")}
            maxLength={500}
            className={cx(inputClass, "h-8 text-sm")}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <Button size="sm" type="submit" disabled={!text.trim()}>
            {t("Add")}
          </Button>
        </form>
      )}
    </Part>
  );
}

function Faces({ campaign: c, onSave }: { campaign: Campaign; onSave: Save }) {
  const { entryIds } = c.prep;
  const set = (next: string[]) => onSave({ ...c, prep: { ...c.prep, entryIds: next } });
  const chosen = entryIds.flatMap((id) => c.lore.entries.find((e) => e.id === id) ?? []);
  const likely = likelyFaces(c);
  return (
    <Part title={t("Who may turn up")}>
      <ul className="flex flex-col gap-1 empty:hidden">
        {chosen.map((e) => (
          <li key={e.id} className="flex items-start gap-2">
            <Disclosure className="min-w-0 flex-1" summary={<span className="font-medium [overflow-wrap:anywhere]">{e.name}</span>}>
              <EntryText entry={e} />
            </Disclosure>
            <Button size="sm" variant="quiet" className="px-2" aria-label={t("Remove {name}", { name: e.name })} onClick={() => set(entryIds.filter((id) => id !== e.id))}>
              <X />
            </Button>
          </li>
        ))}
      </ul>
      {likely.length > 0 && (
        <div role="group" aria-label={t("Likely")} className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm text-ink-soft">{t("Likely:")}</span>
          {likely.map((e) => (
            <Button key={e.id} size="sm" className="max-w-full" onClick={() => set([...entryIds, e.id])}>
              <Plus /> <span className="truncate">{e.name}</span>
            </Button>
          ))}
        </div>
      )}
      {c.lore.entries.length ? (
        <FindBox items={c.lore.entries.filter((e) => !entryIds.includes(e.id))} placeholder={t("From your world…")} onPick={(e) => entryIds.length < 100 && set([...entryIds, e.id])} />
      ) : (
        <p className="text-sm text-ink-soft">{t("Add people and places in World, and have them at hand here.")}</p>
      )}
    </Part>
  );
}

export const EntryText = ({ entry: e }: { entry: LoreEntry }) => {
  const fields = e.fields.filter((f) => f.value.trim());
  if (!fields.length && !e.dmNote.trim()) return <p className="text-sm text-ink-soft">{t("Nothing written yet.")}</p>;
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      {fields.map((f) => (
        <div key={f.id}>
          <strong>{f.label}</strong> <MentionText text={f.value} className="font-serif" />
        </div>
      ))}
      {e.dmNote.trim() && <MentionText text={e.dmNote} className="font-serif text-ink-soft" />}
    </div>
  );
};
