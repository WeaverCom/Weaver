/**
 * Playing without a GM (core/oracle.ts): the scene being played, the oracle that answers what nobody at the table
 * can know, and the story as it comes out. Everything here only suggests: the players decide what it means.
 */
import { useEffect, useRef, useState } from "react";
import { Dices, Lightbulb, NotebookPen, ScrollText, Shuffle, Skull, Swords, Trash2, UserRound, Zap, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import type { Character } from "../core/character";
import type { Campaign } from "../core/campaign";
import { loadEncounter, newEncounter, updateEncounter } from "../core/campaignTools";
import { totalLevel } from "../core/character";
import { fighting } from "../core/difficulty";
import { draftFight, fightLevels } from "../core/fightDraft";
import type { StoryLine } from "../core/gmRecords";
import { schemeOver } from "../core/livingWorld";
import {
  askOracle,
  closeSession,
  draftScene,
  type DraftScene,
  draftVillain,
  drawIdea,
  drawPerson,
  drawTwist,
  finishScene,
  foilVillain,
  forgetLine,
  type Odds,
  ODDS,
  playScene,
  tellText,
} from "../core/oracle";
import type { ContentRegistry } from "../core/registry";
import { currentScene } from "../core/scenes";
import { findSystem } from "../core/system";
import { worldDateText } from "../core/worldCalendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ask } from "./confirm";
import { rollDie } from "./dice";
import { DifficultyLine, partyCombatant } from "./Encounters";
import { Button, Chip, cx, inputClass, ON_PANEL, SelectBox } from "./kit";
import { Written } from "./Markdown";
import { campaignLook, SOLID_ON_PANEL } from "./panels";
import { startingCalendar } from "./startingCalendar";
import { msg, t } from "@/i18n";

type Save = (c: Campaign) => void;

const ODDS_NAMES: Record<Odds, string> = { sure: msg("Almost surely"), likely: msg("Likely"), even: msg("Who knows"), unlikely: msg("Unlikely"), hardly: msg("Hardly") };
const LOOK: Record<StoryLine["kind"], { icon: LucideIcon; tone: string }> = {
  answer: { icon: Dices, tone: "text-indigo" },
  twist: { icon: Zap, tone: "text-gold" },
  idea: { icon: Lightbulb, tone: "text-gold" },
  person: { icon: UserRound, tone: "text-moss" },
  scene: { icon: ScrollText, tone: "text-ink" },
  fight: { icon: Swords, tone: "text-madder" },
  villain: { icon: Skull, tone: "text-madder" },
  note: { icon: NotebookPen, tone: "text-ink-soft" },
};

/** Schemes and scenes need a calendar to move on by: a campaign without a GM gets one at once. */
export const withoutGm = (c: Campaign, on: boolean): Campaign => ({ ...c, story: { ...c.story, on }, ...(on && !c.worldCalendar ? { worldCalendar: startingCalendar("even") } : {}) });

export function StoryPage({
  campaign: c,
  registry,
  onSave,
  onNewHero,
  onBring,
  onPlay,
  onGo,
}: {
  campaign: Campaign;
  registry: ContentRegistry;
  onSave: Save;
  /** The party has nobody yet: make someone. */
  onNewHero: () => void;
  /** Characters already made could join instead. */
  onBring?: () => void;
  /** Opens a hero's own sheet; nothing for one that's played on someone else's device. */
  onPlay: (hero: Character) => (() => void) | undefined;
  onGo: (section: "combat" | "sessions", page?: string) => void;
}) {
  const scene = currentScene(c);
  /** The lines the last question or draw added, shown large. */
  const [said, setSaid] = useState<string[]>([]);
  const say = (next: Campaign) => {
    const old = new Set(c.story.lines.map((l) => l.id));
    setSaid(next.story.lines.filter((l) => !old.has(l.id)).map((l) => l.id));
    onSave(next);
  };
  return (
    <div className="grid gap-6 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,30rem)]">
      <div className="flex min-w-0 flex-col gap-4">
        {c.party.length ? (
          // A new scene starts afresh: nothing drawn for the last one stays.
          <Now key={scene?.id ?? "none"} campaign={c} registry={registry} onSave={onSave} onOpen={() => onGo("sessions", "scenes")} />
        ) : (
          <section {...campaignLook(c)} className="panel flex flex-col items-start gap-3 px-5 py-5">
            <h3 className="font-serif text-3xl leading-tight font-bold">{t("First, a hero")}</h3>
            <p className="max-w-[48ch]">{t("You play them. The dice play everyone else.")}</p>
            <div className="flex flex-wrap gap-2">
              <Button className={SOLID_ON_PANEL} onClick={onNewHero}>
                {t("Make a hero")}
              </Button>
              {onBring && (
                <Button className={ON_PANEL} onClick={onBring}>
                  {t("Bring one of yours")}
                </Button>
              )}
            </div>
          </section>
        )}
        <Heroes party={fighting(c.party)} onPlay={onPlay} />
        <Oracle campaign={c} registry={registry} onSave={say} />
        <Draw campaign={c} registry={registry} onSave={onSave} onSay={say} onFight={() => onGo("combat")} />
        <Said lines={c.story.lines.filter((l) => said.includes(l.id))} />
      </div>
      <div className="flex min-h-0 min-w-0 flex-col gap-5 lg:max-h-[calc(100dvh-13rem)] lg:border-l lg:border-line lg:pl-6">
        <Villains campaign={c} onSave={onSave} />
        <StoryLog campaign={c} onSave={onSave} />
      </div>
    </div>
  );
}

/** The scene being played, or the next one to choose. */
function Now({ campaign: c, registry, onSave, onOpen }: { campaign: Campaign; registry: ContentRegistry; onSave: Save; onOpen: () => void }) {
  const scene = currentScene(c);
  const [draft, setDraft] = useState<DraftScene>();
  const [days, setDays] = useState("1");
  const another = () => setDraft(draftScene(c, registry, rollDie));
  const shown = draft ?? scene;
  return (
    <section {...campaignLook(c)} aria-label={t("The scene")} className="panel flex flex-col gap-2 px-5 py-4">
      <p className="text-sm font-semibold">
        {draft ? t("What if…") : scene ? t("You're here") : t("The story so far is told")}
        {!draft && c.worldCalendar && <span className="font-normal"> · {worldDateText(c.worldCalendar, c.worldCalendar.today)}</span>}
      </p>
      <h3 className="font-serif text-2xl leading-tight font-bold [overflow-wrap:anywhere]">{shown?.title ?? t("What happens next?")}</h3>
      {shown?.read && <Written text={shown.read} className="font-serif text-[1.05rem] md:max-h-28 md:overflow-y-auto" />}
      <div className="flex flex-wrap items-center gap-2">
        {draft ? (
          <>
            <Button
              className={SOLID_ON_PANEL}
              onClick={() => {
                onSave(playScene(c, draft));
                setDraft(undefined);
              }}
            >
              {t("Play this scene")}
            </Button>
            <Button className={ON_PANEL} onClick={another}>
              <Shuffle /> {t("Another")}
            </Button>
            <Button className={ON_PANEL} onClick={() => setDraft(undefined)}>
              {t("Cancel")}
            </Button>
          </>
        ) : scene ? (
          <>
            <Button className={SOLID_ON_PANEL} onClick={() => onSave(finishScene(c, scene, Number(days), registry, rollDie))}>
              {t("The scene is over")}
            </Button>
            {c.worldCalendar && (
              <SelectBox
                aria-label={t("How long it took")}
                className="w-auto border-current/45 bg-transparent text-current"
                value={days}
                onValueChange={setDays}
                options={[
                  { value: "0", label: t("A few hours") },
                  { value: "1", label: t("A day") },
                  { value: "3", label: t("Three days") },
                  { value: "10", label: t("Ten days") },
                ]}
              />
            )}
            {(scene.notes || scene.encounterIds.length > 0 || scene.handoutIds.length > 0) && (
              <Button className={ON_PANEL} onClick={onOpen} title={t("Its notes give away what's behind it")}>
                {t("What's in it")}
              </Button>
            )}
          </>
        ) : (
          <Button className={SOLID_ON_PANEL} onClick={another}>
            <Dices /> {t("Draw a scene")}
          </Button>
        )}
      </div>
    </section>
  );
}

function Oracle({ campaign: c, registry, onSave }: { campaign: Campaign; registry: ContentRegistry; onSave: Save }) {
  const [question, setQuestion] = useState("");
  const [odds, setOdds] = useState<Odds>("even");
  return (
    <form
      aria-label={t("Ask the oracle")}
      className="flex flex-col gap-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        setQuestion("");
        onSave(askOracle(c, question, odds, registry, rollDie));
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="font-serif text-xl font-bold">{t("Ask the oracle")}</span>
        <span className="text-sm text-ink-soft">{t("Anything a GM would know, as a yes or no question.")}</span>
        <input className={inputClass} maxLength={300} placeholder={t("Is the door guarded?")} value={question} onChange={(e) => setQuestion(e.target.value)} />
      </label>
      <div className="flex flex-wrap items-center gap-1.5">
        <span role="group" aria-label={t("How likely is a yes?")} className="flex flex-wrap gap-1.5">
          {(Object.keys(ODDS) as Odds[]).map((o) => (
            <Chip key={o} on={odds === o} onClick={() => setOdds(o)}>
              {t(ODDS_NAMES[o])}
            </Chip>
          ))}
        </span>
        <Button type="submit" variant="primary" className="ml-auto max-md:w-full">
          <Dices /> {t("Ask")}
        </Button>
      </div>
    </form>
  );
}

/** What the dice just said, large enough to read out. */
function Said({ lines }: { lines: StoryLine[] }) {
  const box = useRef<HTMLOutputElement>(null);
  const first = lines[0]?.id;
  // It's the answer to a tap: never out of sight below.
  useEffect(() => {
    if (first) box.current?.scrollIntoView({ block: "nearest" });
  }, [first]);
  return (
    <output ref={box} aria-live="polite" className="block scroll-mb-20 empty:hidden">
      {lines.length > 0 && (
        <span key={lines[0].id} className={cx("flex flex-col gap-1.5 border-l-4 px-4 py-3", lines[0].kind === "answer" ? "border-indigo bg-indigo-wash" : "border-gold bg-gold-wash")}>
          {lines.map((l, i) => {
            const { icon: Icon, tone } = LOOK[l.kind];
            return (
              <span key={l.id} className="flex items-start gap-2.5">
                <Icon aria-hidden className={cx("mt-1.5 size-5 shrink-0", tone)} />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {l.asked && <span className="block text-sm text-ink-soft">{l.asked}</span>}
                  {i > 0 && l.kind === "twist" && <strong>{t("And a twist:")} </strong>}
                  <span className={cx("font-serif leading-tight", l.kind === "answer" ? "text-2xl font-bold" : "text-lg")}>{l.text}</span>
                </span>
              </span>
            );
          })}
        </span>
      )}
    </output>
  );
}

/** Who's playing: each hero opens their own sheet. */
function Heroes({ party, onPlay }: { party: Character[]; onPlay: (hero: Character) => (() => void) | undefined }) {
  const mine = party.flatMap((p) => {
    const open = onPlay(p);
    return open ? [{ p, open }] : [];
  });
  if (!mine.length) return null;
  return (
    <section aria-label={t("Your heroes")} className="flex flex-wrap items-center gap-2">
      <h3 className="mr-1 font-serif text-xl font-bold">{t("Your heroes")}</h3>
      {mine.map(({ p, open }) => (
        <Button key={p.id} onClick={open} title={t("Open {name}'s sheet", { name: p.name })}>
          <UserRound className="text-indigo" /> {p.name}
        </Button>
      ))}
    </section>
  );
}

/** What to reach for when nobody knows what comes next. */
function Draw({ campaign: c, registry, onSave, onSay, onFight }: { campaign: Campaign; registry: ContentRegistry; onSave: Save; onSay: Save; onFight: () => void }) {
  const draws: { kind: StoryLine["kind"]; label: string; draw: () => string }[] = [
    { kind: "idea", label: t("An idea"), draw: () => drawIdea(c, registry, rollDie) },
    { kind: "person", label: t("Someone"), draw: () => drawPerson(c, registry, rollDie) },
    { kind: "twist", label: t("A twist"), draw: () => drawTwist(c, registry, rollDie) },
  ];
  return (
    <section aria-label={t("Draw something")} className="flex flex-col gap-2.5">
      <div className="flex flex-wrap gap-2">
        {draws.map(({ kind, label, draw }) => {
          const { icon: I, tone } = LOOK[kind];
          return (
            <Button key={kind} onClick={() => onSay(tellText(c, draw(), kind))}>
              <I className={tone} /> {label}
            </Button>
          );
        })}
        <FightButton campaign={c} registry={registry} onSave={onSave} onFight={onFight} />
        {c.worldCalendar && c.living.schemes.filter((s) => s.secret && !schemeOver(s)).length < 3 && (
          <Button onClick={() => onSay(draftVillain(c, rollDie))} title={t("Someone with a plan that goes on while you play")}>
            <Skull className="text-madder" /> {t("A villain")}
          </Button>
        )}
      </div>
    </section>
  );
}

/** A fight the party can take, made of the packs' creatures. */
function FightButton({ campaign: c, registry, onSave, onFight }: { campaign: Campaign; registry: ContentRegistry; onSave: Save; onFight: () => void }) {
  const levels = fightLevels(registry);
  const party = fighting(c.party);
  const [open, setOpen] = useState(false);
  const [hard, setHard] = useState(0);
  const [members, setMembers] = useState<ReturnType<typeof draftFight>>();
  const draw = (level: number) => {
    setHard(level);
    setMembers(draftFight(registry, party.map(totalLevel), level, rollDie));
  };
  // A game with no creatures of its own fights another way (a goal on the sheet, a roll).
  if (!registry.all("creature").length) return null;
  // Without numbers for how hard a fight is, the tracker is the place to pick foes.
  if (!levels.length || !party.length)
    return (
      <Button onClick={onFight}>
        <Swords className="text-madder" /> {t("A fight")}
      </Button>
    );
  const start = async () => {
    if (!members) return;
    if (
      c.combat?.active &&
      !(await ask({ title: t("Add {name} to the fight in progress?", { name: members[0].name }), body: t("Its foes join without initiative: roll or type theirs."), action: t("Add") }))
    )
      return;
    const made = newEncounter(c, members[0].name);
    const ready = updateEncounter(made.campaign, made.id, { members: members.map((m) => ({ ...m, id: crypto.randomUUID() })) });
    const system = findSystem(registry, c.ruleset);
    const loaded = loadEncounter(
      ready,
      made.id,
      c.party.map((p) => partyCombatant(p, system, registry)),
    );
    // It was made for now: nothing to keep among the prepared fights.
    onSave(tellText({ ...loaded, encounters: c.encounters }, members.map((m) => (m.count > 1 ? `${m.count} × ${m.name}` : m.name)).join(", "), "fight"));
    setOpen(false);
    onFight();
  };
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) draw(hard);
      }}
    >
      <PopoverTrigger asChild>
        <Button>
          <Swords className="text-madder" /> {t("A fight")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-3">
        <div role="group" aria-label={t("How hard?")} className="flex flex-wrap gap-1.5">
          {levels.map((name, i) => (
            <Chip key={name} on={hard === i} onClick={() => draw(i)}>
              {t(name)}
            </Chip>
          ))}
        </div>
        {members ? (
          <>
            <p className="font-serif text-xl font-bold">{members.map((m) => (m.count > 1 ? `${m.count} × ${m.name}` : m.name)).join(", ")}</p>
            <DifficultyLine encounter={{ id: "draft", name: "", notes: "", events: [], party: true, members: members.map((m, i) => ({ ...m, id: String(i) })) }} party={party} registry={registry} />
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => void start()}>
                {t("Fight them")}
              </Button>
              <Button onClick={() => draw(hard)}>
                <Shuffle /> {t("Others")}
              </Button>
            </div>
          </>
        ) : (
          <p className="text-ink-soft">{t("No creature in your packs fits. Pick foes yourself in Combat.")}</p>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Whoever is up to something: how far they've come, and nothing about what's next. */
function Villains({ campaign: c, onSave }: { campaign: Campaign; onSave: Save }) {
  const list = c.living.schemes.filter((s) => s.secret);
  if (!list.length) return null;
  return (
    <section aria-label={t("Villains")} className="flex flex-col gap-1">
      <h3 className="font-serif text-xl font-bold">{t("Villains")}</h3>
      <ul className="flex flex-col">
        {list.map((s) => {
          const over = schemeOver(s);
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2.5">
              <span className="min-w-0 flex-1 basis-52">
                <span className="block font-serif text-lg leading-tight font-bold [overflow-wrap:anywhere]">{s.name}</span>
                <span className="block text-sm text-ink-soft [overflow-wrap:anywhere]">{s.done ? s.steps[s.done - 1] : ""}</span>
              </span>
              <span role="img" aria-label={t("{n} of {of} steps done", { n: s.done, of: s.steps.length })} className="flex gap-1">
                {s.steps.map((_, i) => (
                  <svg key={i} viewBox="0 0 10 10" aria-hidden className={cx("size-5", i < s.done ? "text-madder" : "text-line")}>
                    <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  </svg>
                ))}
              </span>
              {over ? (
                <Button size="sm" variant="quiet" onClick={() => onSave({ ...c, living: { ...c.living, schemes: c.living.schemes.filter((x) => x.id !== s.id) } })}>
                  {t("They did it. Clear")}
                </Button>
              ) : (
                <Button size="sm" onClick={() => onSave(foilVillain(c, s.id))} title={t("They lose their last step")}>
                  {t("We got in the way")}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The story as it was played, newest at the bottom. Read only without `onSave`. */
export function StoryLog({ campaign: c, onSave }: { campaign: Campaign; onSave?: Save }) {
  const [text, setText] = useState("");
  const end = useRef<HTMLLIElement>(null);
  const { lines } = c.story;
  const count = lines.length;
  // The newest line is the one being talked about.
  useEffect(() => {
    if (count) end.current?.parentElement?.scrollTo({ top: end.current.parentElement.scrollHeight });
  }, [count]);
  return (
    <section aria-label={t("The story")} className="flex min-h-0 min-w-0 flex-col gap-2 lg:flex-1">
      <div className="flex items-center gap-2">
        <h3 className="mr-auto font-serif text-xl font-bold">{t("The story")}</h3>
        {onSave && count > 0 && (
          <Button
            size="sm"
            onClick={() => {
              onSave(closeSession(c, t("Session {n}", { n: c.sessions.length + 1 }), new Date().toISOString().slice(0, 10)));
              toast.success(t("Written down in Sessions. The next page is empty."));
            }}
          >
            <NotebookPen /> {t("End the session")}
          </Button>
        )}
      </div>
      {count === 0 ? (
        <p className="text-ink-soft">{t("What you ask, draw and write shows here, in order.")}</p>
      ) : (
        <ol className="flex min-h-0 flex-col gap-1.5 overflow-y-auto max-lg:max-h-[60vh]">
          {lines.map((l, i) => {
            const { icon: Icon, tone } = LOOK[l.kind];
            return (
              <li
                key={l.id}
                ref={i === count - 1 ? end : undefined}
                className={cx("group/line flex items-start gap-2", l.kind === "scene" && "mt-2 border-t border-line pt-3 first:mt-0 first:border-0 first:pt-0")}
              >
                <Icon aria-hidden className={cx("mt-1 size-4 shrink-0", tone)} />
                <span className={cx("min-w-0 flex-1 [overflow-wrap:anywhere]", l.kind === "scene" && "font-serif text-lg leading-snug font-bold", l.kind === "villain" && "text-madder")}>
                  {l.asked && <span className="block text-sm text-ink-soft">{l.asked}</span>}
                  {l.text}
                </span>
                {onSave && (
                  <button
                    type="button"
                    aria-label={t("Take this line out")}
                    title={t("Take this line out")}
                    className="grid size-7 shrink-0 place-items-center text-ink-soft hover:text-madder md:opacity-0 md:group-hover/line:opacity-100 md:focus-visible:opacity-100"
                    onClick={() => onSave(forgetLine(c, l.id))}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {onSave && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            onSave(tellText(c, text));
            setText("");
          }}
        >
          <input aria-label={t("Write what happens")} placeholder={t("Write what happens…")} maxLength={2000} className={inputClass} value={text} onChange={(e) => setText(e.target.value)} />
          <Button type="submit" disabled={!text.trim()}>
            {t("Add")}
          </Button>
        </form>
      )}
    </section>
  );
}
