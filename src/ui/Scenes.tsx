/** The story, scene by scene (core/scenes.ts), GM only: what to read out, who's there, the fight it may come to. */
import { useState } from "react";
import { ArrowDown, ArrowUp, Check, Pencil, Plus, ScrollText, Swords, Trash2, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import type { Campaign } from "../core/campaign";
import type { ContentRegistry } from "../core/registry";
import { addScene, currentScene, giveHandout, moveScene, removeScene, type Scene, sceneParts, updateScene } from "../core/scenes";
import { ask } from "./confirm";
import { DifficultyLine, loadFight } from "./Encounters";
import { Badge, Button, cx, Disclosure, Field, inputClass, SelectBox } from "./kit";
import { Written } from "./Markdown";
import { MentionArea } from "./mentions";
import { EntryText } from "./Prepare";
import { FindBox } from "./world/FindBox";
import { t } from "@/i18n";

type Save = (c: Campaign) => void;
interface Props {
  campaign: Campaign;
  registry: ContentRegistry;
  onSave: Save;
  /** The fight was loaded: go and run it. */
  onFight: () => void;
}

/** A scene's number, sewn in: filled once it's done. */
const Mark = ({ n, done }: { n: number; done: boolean }) => (
  <span
    aria-hidden
    className={cx("grid size-9 shrink-0 place-items-center border-2 border-dashed font-serif text-lg font-bold", done ? "border-moss bg-moss-wash text-moss" : "border-indigo text-indigo")}
  >
    {done ? <Check className="size-5" /> : n}
  </span>
);

export function ScenesPage({ campaign: c, registry, onSave, onFight }: Props) {
  const now = currentScene(c)?.id;
  const [open, setOpen] = useState<string | undefined>(now);
  const [editing, setEditing] = useState<string>();
  const [title, setTitle] = useState("");
  const finish = (s: Scene) => {
    const next = updateScene(c, s.id, { done: !s.done });
    onSave(next);
    setEditing(undefined);
    if (!s.done) setOpen(currentScene(next)?.id);
  };
  return (
    <div className="flex flex-col gap-4">
      {!c.scenes.length && <p className="max-w-[68ch] text-ink-soft">{t("What may happen, one scene at a time: words to read out, who's there, a fight at hand. Only you see this.")}</p>}
      <ol aria-label={t("Scenes")} className="flex flex-col empty:hidden">
        {c.scenes.map((s, i) => (
          <li key={s.id} aria-current={s.id === now ? "step" : undefined} className="flex flex-col gap-3 border-t border-line py-3">
            <button type="button" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? undefined : s.id)} className="group/scene flex w-full items-center gap-3 text-left">
              <Mark n={i + 1} done={s.done} />
              <span className={cx("min-w-0 flex-1 font-serif text-xl leading-tight font-bold underline-offset-4 [overflow-wrap:anywhere] group-hover/scene:underline", s.done && "text-ink-soft")}>
                {s.title}
              </span>
              {s.id === now && <Badge tone="official">{t("Now")}</Badge>}
            </button>
            {open === s.id && (
              <div className="flex flex-col gap-4 md:pl-12">
                {editing === s.id ? <Editor campaign={c} scene={s} onSave={onSave} /> : <Reading campaign={c} scene={s} registry={registry} onSave={onSave} onFight={onFight} />}
                <div className="flex flex-wrap items-center gap-2">
                  {editing === s.id ? (
                    <Button variant="primary" onClick={() => setEditing(undefined)}>
                      <Check /> {t("Done")}
                    </Button>
                  ) : (
                    <>
                      <Button variant={s.done ? "secondary" : "primary"} onClick={() => finish(s)}>
                        {s.done ? <Undo2 /> : <Check />} {s.done ? t("Play it again") : i + 1 < c.scenes.length ? t("Played: on to the next") : t("Played")}
                      </Button>
                      <Button onClick={() => setEditing(s.id)}>
                        <Pencil /> {t("Edit")}
                      </Button>
                    </>
                  )}
                  {editing === s.id && (
                    <span className="ml-auto flex">
                      <Button size="sm" variant="quiet" className="px-2" disabled={i === 0} aria-label={t("Move up")} title={t("Move up")} onClick={() => onSave(moveScene(c, s.id, -1))}>
                        <ArrowUp />
                      </Button>
                      <Button
                        size="sm"
                        variant="quiet"
                        className="px-2"
                        disabled={i === c.scenes.length - 1}
                        aria-label={t("Move down")}
                        title={t("Move down")}
                        onClick={() => onSave(moveScene(c, s.id, 1))}
                      >
                        <ArrowDown />
                      </Button>
                      <Button
                        size="sm"
                        variant="quiet"
                        className="px-2"
                        aria-label={t("Delete {name}", { name: s.title })}
                        title={t("Delete")}
                        onClick={async () => {
                          if (await ask({ title: t("Delete {name}?", { name: s.title }), action: t("Delete"), danger: true })) onSave(removeScene(c, s.id));
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </span>
                  )}
                </div>
              </div>
            )}
          </li>
        ))}
      </ol>
      {c.scenes.length < 200 && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            const r = addScene(c, title);
            onSave(r.campaign);
            setOpen(r.id);
            setEditing(r.id);
            setTitle("");
          }}
        >
          <input
            aria-label={t("New scene")}
            placeholder={t("Name a scene: The bridge at dusk…")}
            maxLength={200}
            className={cx(inputClass, "min-w-[min(14rem,100%)] flex-1")}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <Button type="submit" disabled={!title.trim()}>
            <Plus /> {t("Add")}
          </Button>
        </form>
      )}
    </div>
  );
}

function Reading({ campaign: c, scene: s, registry, onSave, onFight }: Props & { scene: Scene }) {
  const { entries, fights, handouts } = sceneParts(c, s);
  const empty = !s.read.trim() && !s.notes.trim() && !entries.length && !fights.length && !handouts.length;
  if (empty) return <p className="text-ink-soft">{t("Nothing written yet.")}</p>;
  return (
    <>
      {s.read.trim() && (
        <section aria-label={t("Read aloud")} className="max-w-[72ch] border-l-4 border-indigo bg-indigo-wash/60 px-4 py-3">
          <h4 className="text-sm font-bold text-indigo">{t("Read aloud")}</h4>
          <Written text={s.read} className="font-serif text-lg leading-relaxed" />
        </section>
      )}
      {s.notes.trim() && <Written text={s.notes} className="max-w-[72ch] font-serif" />}
      {entries.length > 0 && (
        <ul aria-label={t("People and places")} className="flex max-w-[72ch] flex-col">
          {entries.map((e) => (
            <li key={e.id}>
              <Disclosure summary={<span className="font-medium [overflow-wrap:anywhere]">{e.name}</span>}>
                <EntryText entry={e} />
              </Disclosure>
            </li>
          ))}
        </ul>
      )}
      {(fights.length > 0 || handouts.length > 0) && (
        <ul className="flex flex-col gap-2">
          {fights.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Button size="sm" disabled={!f.members.length} onClick={async () => (await loadFight(c, f, registry, onSave)) && onFight()}>
                <Swords /> {f.name}
              </Button>
              <span className="text-sm">
                {f.members.map((m) => (m.count > 1 ? `${m.count} × ${m.name}` : m.name)).join(", ")} <DifficultyLine short encounter={f} party={c.party} registry={registry} />
              </span>
            </li>
          ))}
          {handouts.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {h.hidden ? (
                <Button
                  size="sm"
                  onClick={() => {
                    onSave(giveHandout(c, h.id));
                    toast.success(t("The players can read {name} now.", { name: h.title }));
                  }}
                >
                  <ScrollText /> {t("Give them: {name}", { name: h.title })}
                </Button>
              ) : (
                <span className="inline-flex items-center gap-2 text-sm">
                  <ScrollText className="size-4 text-ink-soft" aria-hidden /> {h.title} <Badge tone="yours">{t("The players have it")}</Badge>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Editor({ campaign: c, scene: s, onSave }: { campaign: Campaign; scene: Scene; onSave: Save }) {
  const set = (patch: Partial<Scene>) => onSave(updateScene(c, s.id, patch));
  const { entries, fights, handouts } = sceneParts(c, s);
  const chosen = [
    ...entries.map((x) => ({ id: x.id, name: x.name, off: () => set({ entryIds: s.entryIds.filter((id) => id !== x.id) }) })),
    ...fights.map((x) => ({ id: x.id, name: x.name, off: () => set({ encounterIds: s.encounterIds.filter((id) => id !== x.id) }) })),
    ...handouts.map((x) => ({ id: x.id, name: x.title, off: () => set({ handoutIds: s.handoutIds.filter((id) => id !== x.id) }) })),
  ];
  const moreFights = c.encounters.filter((x) => !s.encounterIds.includes(x.id));
  const moreHandouts = c.handouts.filter((x) => !s.handoutIds.includes(x.id));
  return (
    <div className="flex max-w-[72ch] flex-col gap-3">
      <Field label={t("Name")}>
        <input className={cx(inputClass, "font-serif font-bold")} maxLength={200} value={s.title} onChange={(e) => e.target.value && set({ title: e.target.value })} />
      </Field>
      <Field label={t("Read aloud")}>
        <MentionArea
          rows={3}
          maxLength={5000}
          className={cx(inputClass, "field-sizing-content max-h-80 min-h-20 font-serif")}
          placeholder={t("What the players see and hear first…")}
          value={s.read}
          onChange={(e) => set({ read: e.target.value })}
        />
      </Field>
      <Field label={t("Your notes")}>
        <MentionArea
          rows={3}
          maxLength={10000}
          className={cx(inputClass, "field-sizing-content max-h-80 min-h-20 font-serif")}
          placeholder={t("What's really going on, and what they may do about it…")}
          value={s.notes}
          onChange={(e) => set({ notes: e.target.value })}
        />
      </Field>
      {chosen.length > 0 && (
        <ul aria-label={t("In this scene")} className="flex flex-wrap gap-1.5">
          {chosen.map((x) => (
            <li key={x.id} className="inline-flex max-w-full items-center gap-1 rounded-md border border-line bg-surface pl-2.5 text-sm">
              <span className="truncate">{x.name}</span>
              <Button size="sm" variant="quiet" className="px-1.5" aria-label={t("Remove {name}", { name: x.name })} onClick={x.off}>
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-2 sm:grid-cols-3">
        {c.lore.entries.length > 0 && (
          <FindBox
            items={c.lore.entries.filter((e) => !s.entryIds.includes(e.id))}
            placeholder={t("Add from your world…")}
            onPick={(e) => s.entryIds.length < 50 && set({ entryIds: [...s.entryIds, e.id] })}
          />
        )}
        {moreFights.length > 0 && (
          <SelectBox
            size="sm"
            aria-label={t("Add a fight")}
            placeholder={t("Add a fight…")}
            value=""
            onValueChange={(id) => s.encounterIds.length < 20 && set({ encounterIds: [...s.encounterIds, id] })}
            options={moreFights.map((x) => ({ value: x.id, label: x.name }))}
          />
        )}
        {moreHandouts.length > 0 && (
          <SelectBox
            size="sm"
            aria-label={t("Add a handout")}
            placeholder={t("Add a handout…")}
            value=""
            onValueChange={(id) => s.handoutIds.length < 50 && set({ handoutIds: [...s.handoutIds, id] })}
            options={moreHandouts.map((x) => ({ value: x.id, label: x.title }))}
          />
        )}
      </div>
    </div>
  );
}

/** On the campaign's overview: where the story is, and the way back into it. */
export function StoryCard({ campaign: c, onOpen }: { campaign: Campaign; onOpen: () => void }) {
  const scene = currentScene(c);
  if (!c.scenes.length) return null;
  const at = scene ? c.scenes.indexOf(scene) : c.scenes.length;
  return (
    <section aria-label={t("The story")} className="flex flex-wrap items-center gap-3 border-y border-line py-3">
      <Mark n={at + 1} done={!scene} />
      <div className="min-w-[min(100%,10rem)] flex-1">
        <p className="text-sm text-ink-soft">{scene ? t("Scene {n} of {total}", { n: at + 1, total: c.scenes.length }) : t("The story")}</p>
        <h3 className="font-serif text-xl leading-tight font-bold [overflow-wrap:anywhere]">{scene ? scene.title : t("Every scene is played.")}</h3>
      </div>
      <Button variant="primary" onClick={onOpen}>
        {scene ? t("Play this scene") : t("Look back")}
      </Button>
    </section>
  );
}
