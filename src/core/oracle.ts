/**
 * Playing without a GM, alone or together: the table asks and the dice answer. Questions get a yes or a no by how
 * likely it is, scenes, people and twists come from random tables, and a villain's plan moves on by itself as scenes
 * take time (core/livingWorld.ts), its next steps kept secret even from the campaign's owner.
 *
 * A pack or the campaign can bring its own tables (categories "scene", "person", "twist", "idea"): they're used
 * instead of the words here, which fit any kind of story.
 */
import type { Campaign, Scheme } from "./campaign";
import type { Roller } from "./dice";
import type { Story, StoryLine } from "./gmRecords";
import { newScheme, passTime, schemeOver } from "./livingWorld";
import { plainMentions } from "./mentions";
import type { ContentRegistry } from "./registry";
import { type Scene, updateScene } from "./scenes";
import { allTables, rollTable } from "./tables";
import { addWorldDays, fit } from "./worldCalendar";
import { t } from "../i18n";

/** How likely a yes is, out of a hundred. */
export const ODDS = { sure: 90, likely: 70, even: 50, unlikely: 30, hardly: 10 } as const;
export type Odds = keyof typeof ODDS;
export type Answer = "yesAnd" | "yes" | "yesBut" | "noBut" | "no" | "noAnd";

/** A twist comes on this or less on a d10; each question without one makes the next more likely, up to the last. */
const MOST_TENSION = 5;
const LINES_KEPT = 1_000;

const pick = <T>(list: T[], roll: Roller): T => list[Math.min(list.length, Math.max(1, roll(list.length))) - 1];

/** The first fifth of the yeses is the best of them, the last fifth comes at a price; the same for the noes. */
export function answerFor(odds: Odds, rolled: number): Answer {
  const chance = ODDS[odds];
  if (rolled <= chance) return rolled <= chance / 5 ? "yesAnd" : rolled > chance * 0.8 ? "yesBut" : "yes";
  const past = rolled - chance;
  const room = 100 - chance;
  return past <= room / 5 ? "noBut" : past > room * 0.8 ? "noAnd" : "no";
}

export const answerText = (a: Answer): string =>
  ({
    yesAnd: t("Yes, and even better."),
    yes: t("Yes."),
    yesBut: t("Yes, but at a price."),
    noBut: t("No, but something else helps."),
    no: t("No."),
    noAnd: t("No, and it gets worse."),
  })[a];

const line = (kind: StoryLine["kind"], text: string, more: Partial<StoryLine> = {}): StoryLine => ({
  id: crypto.randomUUID(),
  at: new Date().toISOString(),
  kind,
  text: text.slice(0, 2_000),
  ...more,
});

export const tell = (c: Campaign, ...lines: StoryLine[]): Campaign => (lines.length ? { ...c, story: { ...c.story, lines: [...c.story.lines, ...lines].slice(-LINES_KEPT) } } : c);
export const tellText = (c: Campaign, text: string, kind: StoryLine["kind"] = "note"): Campaign => (text.trim() ? tell(c, line(kind, text.trim())) : c);
export const forgetLine = (c: Campaign, id: string): Campaign => ({ ...c, story: { ...c.story, lines: c.story.lines.filter((l) => l.id !== id) } });

/** What a table of this category brings, from the campaign's or its packs' tables; nothing when there is none. */
function fromTables(c: Campaign, reg: ContentRegistry, category: string, roll: Roller): string | undefined {
  const tables = allTables(c, reg).filter((x) => x.category === category && x.rows.length);
  if (!tables.length) return undefined;
  const text = rollTable(pick(tables, roll), reg, roll)
    .map((r) => plainMentions(r.text))
    .filter(Boolean)
    .join(". ");
  return text || undefined;
}

// ---------- the words every kind of story can use ----------

const twists = () => [
  t("Someone turns up whom nobody expected."),
  t("Something you counted on is gone."),
  t("Somebody was listening all along."),
  t("It was a trap, or it is now."),
  t("Help comes from someone who wants something for it."),
  t("Something you did earlier comes back."),
  t("Time runs out sooner than you thought."),
  t("Two people turn out to know each other."),
  t("Something breaks, falls or catches fire."),
  t("Whoever you were looking for finds you first."),
  t("The way back is closed."),
  t("Someone changes sides."),
];
const scenes = () => [
  t("Someone asks for help, and won't say why."),
  t("You arrive too late, and there are tracks."),
  t("A door that should be locked stands open."),
  t("Two sides argue, and both look at you."),
  t("You find something its owner wants back."),
  t("The road is blocked, and not by accident."),
  t("An old friend has changed."),
  t("Everyone here is celebrating but one."),
  t("Something moves in the dark, and it isn't alone."),
  t("A message arrives, meant for somebody else."),
  t("Somebody is being chased your way."),
  t("It's quiet here. Too quiet."),
  t("You're offered exactly what you need."),
  t("Someone you trust has lied to you."),
];
const snags = () => [
  t("There's little time."),
  t("Someone is watching."),
  t("It has to stay secret."),
  t("Someone here can't be trusted."),
  t("The weather turns against you."),
  t("Something precious could break."),
  t("There's only one way out."),
  t("Somebody innocent is in the way."),
  t("Your enemies want it too."),
  t("It costs more than you have."),
];
const who = () => [
  t("Someone who works at night"),
  t("A guard with a debt"),
  t("A child who has seen too much"),
  t("A traveller far from home"),
  t("Somebody rich in borrowed clothes"),
  t("A healer who has run out of cures"),
  t("An old soldier"),
  t("A thief trying to stop"),
  t("Someone who collects secrets"),
  t("A cook who hears everything"),
  t("A messenger without a message"),
  t("Somebody believed dead"),
];
const manner = () => [
  t("talks too much"),
  t("answers with questions"),
  t("never looks at you"),
  t("laughs at the wrong moments"),
  t("is always busy with something else"),
  t("knows your name already"),
  t("smells of smoke"),
  t("whispers"),
  t("is far too polite"),
  t("keeps checking the door"),
];
const wants = () => [
  t("to go home"),
  t("to be forgiven"),
  t("to get even"),
  t("to be left alone"),
  t("a name that was taken away"),
  t("someone found"),
  t("someone kept away"),
  t("a way out of a promise"),
  t("to know if you can be trusted"),
  t("money, quickly"),
];
const deeds = () => [
  t("betray"),
  t("protect"),
  t("hide"),
  t("find"),
  t("steal"),
  t("promise"),
  t("break"),
  t("follow"),
  t("bargain"),
  t("return"),
  t("reveal"),
  t("wait"),
  t("burn"),
  t("free"),
  t("remember"),
  t("deceive"),
];
const things = () => [
  t("a family"),
  t("a secret"),
  t("a key"),
  t("the past"),
  t("a debt"),
  t("a border"),
  t("a stranger"),
  t("a name"),
  t("the dark"),
  t("a gift"),
  t("a machine"),
  t("a grave"),
  t("a letter"),
  t("the weather"),
  t("a crowd"),
  t("a weapon"),
];

/** Villains anyone can meet, each with a plan in five steps. What they do shows; who they are is the table's to find out. */
const villains = (): { name: string; steps: string[] }[] => [
  {
    name: t("The one who wants to rule here"),
    steps: [
      t("Strangers start buying up land and debts."),
      t("Someone in charge is replaced overnight."),
      t("The guards take orders from somebody new."),
      t("Those who spoke up are gone."),
      t("They rule here now, and everyone has to choose a side."),
    ],
  },
  {
    name: t("The one who wakes something old"),
    steps: [
      t("Graves are found open, with the earth thrown outward."),
      t("An old book or relic is stolen."),
      t("Several people dream the same dream."),
      t("The animals flee, and the sky looks wrong."),
      t("It's awake."),
    ],
  },
  {
    name: t("The one who takes revenge"),
    steps: [
      t("An old crime is painted on a wall for all to read."),
      t("Someone who was there that night is found dead."),
      t("The next one on the list asks you for help."),
      t("Something you love is burned down."),
      t("Only the last name on the list is left."),
    ],
  },
  {
    name: t("The one who spreads the sickness"),
    steps: [
      t("People fall ill, one street at a time."),
      t("Someone sells a cure that doesn't work."),
      t("The gates are closed: nobody gets in or out."),
      t("The sick get up again, and obey."),
      t("The whole place belongs to the sickness."),
    ],
  },
  {
    name: t("The one who steals people"),
    steps: [
      t("Somebody doesn't come home."),
      t("Carts leave at night, and come back empty."),
      t("Someone you know is taken."),
      t("A place far away grows, and nobody says who builds it."),
      t("What they were building is finished."),
    ],
  },
];

// ---------- asking ----------

export const drawTwist = (c: Campaign, reg: ContentRegistry, roll: Roller): string => fromTables(c, reg, "twist", roll) ?? pick(twists(), roll);

/** Two words to make something of. */
export const drawIdea = (c: Campaign, reg: ContentRegistry, roll: Roller): string =>
  fromTables(c, reg, "idea", roll) ?? t("{deed}, {thing}", { deed: pick(deeds(), roll), thing: pick(things(), roll) });

export const drawPerson = (c: Campaign, reg: ContentRegistry, roll: Roller): string =>
  fromTables(c, reg, "person", roll) ?? t("{who}: {manner}. Wants {want}.", { who: pick(who(), roll), manner: pick(manner(), roll), want: pick(wants(), roll) });

/** Asks the oracle: what it says goes in the story, now and then with a twist nobody asked for. */
export function askOracle(c: Campaign, question: string, odds: Odds, reg: ContentRegistry, roll: Roller): Campaign {
  const answer = answerFor(odds, roll(100));
  const twist = roll(10) <= c.story.tension;
  const lines = [line("answer", answerText(answer), { answer, ...(question.trim() ? { asked: question.trim().slice(0, 300) } : {}) })];
  if (twist) lines.push(line("twist", drawTwist(c, reg, roll)));
  const story: Story = { ...c.story, tension: twist ? 1 : Math.min(MOST_TENSION, c.story.tension + 1) };
  return tell({ ...c, story }, ...lines);
}

// ---------- scenes ----------

export type DraftScene = Pick<Scene, "title" | "read" | "entryIds">;

/** A scene to play next: what happens, what's in the way, and now and then a place or a person the world already has. */
export function draftScene(c: Campaign, reg: ContentRegistry, roll: Roller): DraftScene {
  const title = fromTables(c, reg, "scene", roll) ?? pick(scenes(), roll);
  // Only what players may know: a secret in a world written beforehand stays one.
  const known = c.veiled ? [] : c.lore.entries.filter((e) => e.reveal.mode === "everyone" && e.name.trim());
  const entry = known.length && roll(2) === 1 ? pick(known, roll) : undefined;
  return {
    title: title.slice(0, 200),
    read: [entry ? t("It has to do with {name}.", { name: entry.name }) : "", pick(snags(), roll)].filter(Boolean).join(" "),
    entryIds: entry ? [entry.id] : [],
  };
}

/** The scene is next: right after those already played, before any still waiting. */
export function playScene(c: Campaign, draft: DraftScene): Campaign {
  const scene: Scene = { id: crypto.randomUUID(), notes: "", encounterIds: [], handoutIds: [], done: false, ...draft };
  const at = c.scenes.findIndex((s) => !s.done);
  const scenes = at < 0 ? [...c.scenes, scene] : [...c.scenes.slice(0, at), scene, ...c.scenes.slice(at)];
  return tell({ ...c, scenes }, line("scene", scene.title));
}

/**
 * A scene is over, and it took some days: the world moves on, villains and all. What they did in the meantime is told
 * in the story. Without a world calendar no time passes.
 */
export function finishScene(c: Campaign, scene: Scene | undefined, days: number, reg: ContentRegistry, roll: Roller): Campaign {
  const next = scene ? updateScene(c, scene.id, { done: true }) : c;
  return days > 0 ? letTimePass(next, days, reg, roll) : next;
}

export function letTimePass(c: Campaign, days: number, reg: ContentRegistry, roll: Roller): Campaign {
  const cal = c.worldCalendar;
  if (!cal) return c;
  const before = new Set(cal.events.map((e) => e.id));
  const moved = passTime(c, addWorldDays(cal, fit(cal, cal.today), days), reg, roll);
  const news = (moved.worldCalendar?.events ?? []).filter((e) => !before.has(e.id) && e.schemeId);
  return tell(moved, ...news.map((e) => line("villain", e.title)));
}

// ---------- villains ----------

/** Someone new is up to something: a plan nobody at the table reads until it happens. */
export function draftVillain(c: Campaign, roll: Roller): Campaign {
  const cal = c.worldCalendar;
  if (!cal) return c;
  const taken = new Set(c.living.schemes.map((s) => s.name));
  const free = villains().filter((v) => !taken.has(v.name));
  const v = pick(free.length ? free : villains(), roll);
  const scheme: Scheme = { ...newScheme(v.name, fit(cal, cal.today)), steps: v.steps, every: 3, chance: 60, secret: true };
  // Its first sign shows at once, so there's something to go after.
  return tell({ ...c, living: { ...c.living, schemes: [...c.living.schemes, { ...scheme, done: 1 }] } }, line("villain", v.steps[0]));
}

/** The party got in its way: it loses its last step. Beaten back to the start, it's over for good. */
export function foilVillain(c: Campaign, id: string): Campaign {
  const s = c.living.schemes.find((x) => x.id === id);
  if (!s || schemeOver(s)) return c;
  const done = s.done - 1;
  const schemes = done > 0 ? c.living.schemes.map((x) => (x === s ? { ...x, done, last: c.worldCalendar?.today ?? x.last } : x)) : c.living.schemes.filter((x) => x !== s);
  return tell({ ...c, living: { ...c.living, schemes } }, line("villain", done > 0 ? t("You got in the way: {name}.", { name: s.name }) : t("You stopped them for good: {name}.", { name: s.name })));
}

// ---------- keeping it ----------

/** The story as text for a session's notes. */
export const storyText = (lines: StoryLine[]): string =>
  lines
    .map((l) => (l.kind === "scene" ? `\n**${l.text}**\n` : `- ${l.asked ? `${l.asked} ${l.text}` : l.text}`))
    .join("\n")
    .trim();

/** Writes what was played down as a session's notes, and starts the next one on a clean page. */
export function closeSession(c: Campaign, title: string, date: string): Campaign {
  const fresh = c.story.lines;
  if (!fresh.length) return c;
  const session = { id: crypto.randomUUID(), date, title: title.slice(0, 200), notes: storyText(fresh).slice(0, 100_000), ...(c.worldCalendar ? { worldDate: c.worldCalendar.today } : {}) };
  return { ...c, sessions: [...c.sessions, session], story: { ...c.story, lines: [] } };
}
