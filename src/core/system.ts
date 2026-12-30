/**
 * Characters of a homebrew game system. The system (a `system` entry in a pack) says what a character has:
 * stats, derived numbers, tracks (health, stress, luck…), rests, rolls, skills and groups of features. This
 * file works out the numbers from the character's choices, using the safe formula calculator, and applies
 * the changes players make (setting stats, spending a track, resting, picking features).
 */
import type { Character, CharacterGoal } from "./character";
import { rulesetBases } from "./rulesets";
import { parseDice, rollFormula } from "./dice";
import { evalFormula, formulaNames, MAYBE } from "./formula";
import { GOAL_CHANGES, type SystemEffect, type SystemUse, type TrackChange } from "./schema";
import { outcomeOf, performRoll, type ResolvedRoll, type Roller, type RollReport } from "./systemRoll";
import type { ContentRegistry, IndexedEntity } from "./registry";
import { t } from "../i18n";

export type SystemEntry = IndexedEntity<"system">;

/** The game system the registry's packs define, if any (the first one). */
export function findSystem(reg: ContentRegistry, ruleset?: string): SystemEntry | undefined {
  // Only the system of the ruleset being played: other editions' packs can be on screen too ("show other editions").
  // A variant of a system uses the system of the ruleset it builds on.
  const fits = (r: string | undefined) => !ruleset || r === ruleset || (!!r && rulesetBases(ruleset).includes(r));
  return reg.all("system").find((x) => fits(reg.rulesetOf(x.packId)));
}

export const statValue = (c: Character, sys: SystemEntry, id: string): number => c.sys.stats[id] ?? sys.stats.find((s) => s.id === id)?.default ?? 0;

export interface Computed {
  id: string;
  name: string;
  value?: number;
  error?: string;
}

/** One thing that changes a number, and where it comes from (for "why is this 5?"). */
export interface AppliedEffect {
  source: string;
  target: string;
  value: number;
  op: NonNullable<SystemEffect["op"]>;
  note?: string;
}

/** The value of one of the system's own fields (its default when the player hasn't touched it). */
export function fieldValue(c: Character, sys: SystemEntry, id: string): string | number | boolean {
  const f = sys.fields.find((x) => x.id === id);
  const v = c.sys.values[id];
  if (v !== undefined) return v;
  if (f?.default !== undefined) return f.default;
  return f?.type === "checkbox" ? false : f?.type === "number" || f?.type === "counter" ? f.min : "";
}

/** Numbers formulas can read from fields: numbers and counters as they are, ticks as 0 or 1. */
function fieldVars(c: Character, sys: SystemEntry): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of sys.fields) {
    const v = fieldValue(c, sys, f.id);
    if (f.type === "number" || f.type === "counter") out[f.id] = Number(v) || 0;
    else if (f.type === "checkbox") out[f.id] = v ? 1 : 0;
    // A choice: its position in the options (1, 2, 3…; 0 when none), for choose(@field_index, …).
    else if (f.type === "choice") out[`${f.id}_index`] = f.options.indexOf(String(v)) + 1;
  }
  return out;
}

interface Source {
  name: string;
  effects: SystemEffect[];
}

/** What gives effects right now: features taken, items equipped, conditions on the character. */
function effectSources(c: Character, reg: ContentRegistry | undefined): Source[] {
  if (!reg) return [];
  const out: Source[] = [];
  for (const p of c.sys.picks) {
    const f = reg.getKind(p.ref, "feat");
    if (f?.systemEffects?.length) out.push({ name: f.name, effects: f.systemEffects });
  }
  for (const e of c.inventory) {
    if (!e.equipped || !e.ref) continue;
    const it = reg.getKind(e.ref, "item");
    if (it?.systemEffects?.length) out.push({ name: e.name || it.name, effects: it.systemEffects });
  }
  for (const ref of c.play.conditions) {
    const cond = reg.getKind(ref, "condition");
    if (cond?.systemEffects?.length) out.push({ name: cond.name, effects: cond.systemEffects });
  }
  return out;
}

export interface SystemModel {
  /** Every value formulas can read, after effects. */
  vars: Record<string, number>;
  derived: Computed[];
  applied: AppliedEffect[];
  /** A number after the effects on it ("track:health", "roll:attack"…). */
  change: (target: string, base: number) => number;
}

/** What a feature or condition is called in formulas: `second-wind` is `@has_second_wind`, `wounded` is `@on_wounded`. */
export const formulaName = (prefix: "has" | "on", entryId: string) => `${prefix}_${entryId.replace(/-/g, "_")}`;
const idOf = (ref: string) => ref.slice(ref.indexOf(":") + 1);

/** Where a track starts and the lowest it goes, for the maximum it has now. */
function trackRange(tr: SystemEntry["tracks"][number], max: number, vars: Record<string, number>): { min: number; start: number } {
  const num = (f: string | undefined, fallback: number) => {
    const x = f?.trim() ? evalFormula(f, vars) : undefined;
    return x?.ok ? x.value : fallback;
  };
  const min = Math.min(max, num(tr.min, 0));
  return { min, start: Math.max(min, Math.min(max, num(tr.startAt, tr.start === "full" ? max : min))) };
}
/** What a track holds now: what's saved, kept inside its limits, or where it starts. */
function trackNow(c: Character, tr: SystemEntry["tracks"][number], max: number, vars: Record<string, number>): number {
  const { min, start } = trackRange(tr, max, vars);
  return Math.max(min, Math.min(max, c.sys.tracks[tr.id] ?? start));
}

/** Does something with a condition show? Yes without one, and when the condition itself has a mistake (so it can be found). */
export function holds(when: string | undefined, vars: Record<string, number>): boolean {
  if (!when?.trim()) return true;
  const x = evalFormula(when, vars);
  return !x.ok || x.value !== 0;
}

/** What the character has, for formulas: features taken, conditions, items carried, experience. */
function haveVars(c: Character, reg: ContentRegistry | undefined): Record<string, number> {
  const out: Record<string, number> = { xp: c.xp, items_count: 0, items_weight: 0 };
  for (const p of c.sys.picks) out[formulaName("has", idOf(p.ref))] = (out[formulaName("has", idOf(p.ref))] ?? 0) + 1;
  for (const ref of c.play.conditions) out[formulaName("on", idOf(ref))] = 1;
  for (const e of c.inventory) {
    out.items_count += e.quantity;
    out.items_weight += e.quantity * ((e.ref ? reg?.getKind(e.ref, "item")?.weight : undefined) ?? 0);
  }
  return out;
}

type Op = AppliedEffect["op"];
const OPS: Op[] = ["add", "multiply", "set", "minimum", "atMost"];
function applyOp(op: Op, x: number, v: number): number {
  if (op === "add") return x + v;
  if (op === "multiply") return Math.floor(x * v);
  if (op === "set") return v;
  return op === "minimum" ? Math.max(x, v) : Math.min(x, v);
}

/**
 * Works everything out. Order: base stats, fields, ranks and the level; the current value of each track
 * (so effects can say "while @health <= 2"); then the effects whose conditions hold, added to stats and
 * ranks; then derived numbers; then effects on derived numbers, track maximums and roll bonuses.
 */
export function systemModel(c: Character, sys: SystemEntry, reg?: ContentRegistry): SystemModel {
  const vars: Record<string, number> = { ...haveVars(c, reg), ...noGoal(sys), level: c.sys.level, ...fieldVars(c, sys) };
  for (const s of sys.stats) vars[s.id] = statValue(c, sys, s.id);
  for (const k of sys.skills) vars[`rank_${k.id}`] = c.sys.ranks[k.id] ?? 0;
  // Tracks as they stand before effects: effects may depend on them.
  for (const t of sys.tracks) {
    const max = evalFormula(t.max, vars);
    const base = max.ok ? Math.max(0, max.value) : 0;
    vars[`${t.id}_max`] = base;
    vars[t.id] = trackNow(c, t, base, vars);
  }

  const applied: AppliedEffect[] = [];
  const change = (target: string, base: number) => OPS.reduce((x, op) => applied.filter((a) => a.target === target && a.op === op).reduce((n, a) => applyOp(op, n, a.value), x), base);

  const byId = new Map(sys.derived.map((d) => [d.id, d]));
  /** Every derived number from the values as they stand, in the order they need each other. */
  const derive = (): Computed[] => {
    const done = new Map<string, Computed>();
    const visiting = new Set<string>();
    const compute = (id: string): Computed => {
      const known = done.get(id);
      if (known) return known;
      const d = byId.get(id)!;
      if (visiting.has(id)) return { id, name: d.name, error: "refers to itself" };
      visiting.add(id);
      for (const name of formulaNames(d.formula)) if (byId.has(name) && !done.has(name)) compute(name);
      visiting.delete(id);
      const r = evalFormula(d.formula, vars);
      const out: Computed = r.ok ? { id, name: d.name, value: change(`derived:${id}`, r.value) } : { id, name: d.name, error: r.error };
      if (out.value !== undefined) vars[id] = out.value;
      done.set(id, out);
      return out;
    };
    return sys.derived.map((d) => compute(d.id));
  };
  const placeTracks = () => {
    for (const t of sys.tracks) {
      const max = evalFormula(t.max, vars);
      const final = max.ok ? Math.max(0, change(`track:${t.id}`, max.value)) : 0;
      vars[`${t.id}_max`] = final;
      vars[t.id] = trackNow(c, t, final, vars);
    }
  };

  // Derived numbers and tracks as they stand before effects: what effects do may depend on them.
  const sources = effectSources(c, reg);
  if (sources.length) {
    derive();
    placeTracks();
    const found: AppliedEffect[] = [];
    for (const src of sources) {
      for (const e of src.effects) {
        if (e.when) {
          const w = evalFormula(e.when, vars);
          if (!w.ok || w.value === 0) continue;
        }
        const v = evalFormula(e.value, vars);
        const op = e.op ?? "add";
        if (!v.ok || (op === "add" && v.value === 0)) continue;
        found.push({ source: src.name, target: e.target, value: v.value, op, ...(e.note ? { note: e.note } : {}) });
      }
    }
    applied.push(...found);
    for (const s of sys.stats) vars[s.id] = change(`stat:${s.id}`, vars[s.id]);
    for (const k of sys.skills) vars[`rank_${k.id}`] = change(`rank:${k.id}`, vars[`rank_${k.id}`]);
  }
  const derived = derive();
  // Track maximums after everything else, so they can use derived numbers.
  placeTracks();
  return { vars, derived, applied, change };
}

/** Values and derived numbers (see systemModel). */
export function systemValues(c: Character, sys: SystemEntry, reg?: ContentRegistry): { vars: Record<string, number>; derived: Computed[] } {
  const m = systemModel(c, sys, reg);
  return { vars: m.vars, derived: m.derived };
}

export interface TrackState {
  id: string;
  name: string;
  min: number;
  max: number;
  current: number;
  style: SystemEntry["tracks"][number]["style"];
  recharge?: string;
  error?: string;
}

export function trackStates(c: Character, sys: SystemEntry, reg?: ContentRegistry): TrackState[] {
  const { vars } = systemModel(c, sys, reg);
  return sys.tracks.map((t) => {
    const max = vars[`${t.id}_max`] ?? 0;
    const r = evalFormula(t.max, vars);
    return {
      id: t.id,
      name: t.name,
      min: trackRange(t, max, vars).min,
      max,
      current: trackNow(c, t, max, vars),
      style: t.style,
      ...(t.recharge ? { recharge: t.recharge } : {}),
      ...(r.ok ? {} : { error: r.error }),
    };
  });
}

const touch = (c: Character, sys: Partial<Character["sys"]>): Character => ({ ...c, sys: { ...c.sys, ...sys }, updatedAt: new Date().toISOString() });

/** Sets a track to a value (kept between its lowest, usually 0, and its maximum). */
export function setTrack(c: Character, sys: SystemEntry, id: string, value: number, reg?: ContentRegistry): Character {
  const t = trackStates(c, sys, reg).find((x) => x.id === id);
  if (!t) return c;
  return touch(c, { tracks: { ...c.sys.tracks, [id]: Math.max(t.min, Math.min(t.max, Math.round(value))) } });
}

export const adjustTrack = (c: Character, sys: SystemEntry, id: string, delta: number, reg?: ContentRegistry): Character => {
  const t = trackStates(c, sys, reg).find((x) => x.id === id);
  return t ? setTrack(c, sys, id, t.current + delta, reg) : c;
};

/**
 * Changes tracks by formulas (`extra`: values only these can read, such as @total), and the goal a roll was made on
 * (`goal`, by its id). Says what really changed. What a track can't lose goes to the one it spills into.
 */
function changeTracks(
  c: Character,
  sys: SystemEntry,
  changes: readonly TrackChange[],
  reg?: ContentRegistry,
  extra: Record<string, number> = {},
  goal?: string,
): { character: Character; changed: TrackNote[] } {
  const vars = { ...systemModel(c, sys, reg).vars, ...goalVars(c, sys, goal), ...extra };
  const changed: TrackNote[] = [];
  let next = c;
  const move = (id: string, by: number, spilled = false): void => {
    const before = trackStates(next, sys, reg).find((x) => x.id === id);
    if (!before) return;
    next = setTrack(next, sys, id, before.current + by, reg);
    const after = trackStates(next, sys, reg).find((x) => x.id === id)!.current;
    if (after !== before.current) changed.push({ track: id, name: before.name, by: after - before.current });
    const spill = sys.tracks.find((x) => x.id === id)?.spill;
    const left = by - (after - before.current);
    if (spill && spill !== id && !spilled && by < 0 && left < 0) move(spill, left, true);
  };
  for (const ch of changes) {
    const v = evalFormula(ch.amount, vars);
    if (!v.ok) continue;
    if (ch.track.startsWith("on_") && !sys.tracks.some((x) => x.id === ch.track)) {
      const cond = reg?.all("condition").find((x) => formulaName("on", x.id) === ch.track);
      const has = !!cond && next.play.conditions.includes(cond.ref);
      if (!cond || v.value === 0 || has === v.value > 0) continue;
      next = { ...next, play: { ...next.play, conditions: has ? next.play.conditions.filter((x) => x !== cond.ref) : [...next.play.conditions, cond.ref] } };
      changed.push({ track: ch.track, name: cond.name, by: v.value, text: has ? t("over") : t("marked") });
      continue;
    }
    if ((GOAL_CHANGES as readonly string[]).includes(ch.track)) {
      const done = goal ? changeGoal(next, sys, goal, ch.track as GoalChange, v.value) : undefined;
      if (!done) continue;
      next = done.character;
      if (done.note) changed.push(done.note);
    } else move(ch.track, v.value);
  }
  return { character: next, changed };
}

/** A track that moved, and by how much. `text` says it in words, for what isn't a number (a goal's boxes). */
export interface TrackNote {
  track: string;
  name: string;
  by: number;
  text?: string;
}

// ---------- goals ----------

type GoalChange = (typeof GOAL_CHANGES)[number];
export type GoalKind = SystemEntry["goals"][number];

/** What formulas read outside a goal: nothing to go on. */
const noGoal = (sys: Pick<Checked, "goals">): Record<string, number> => ({ ...NO_GOAL, ...Object.fromEntries((sys.goals ?? []).map((g) => [`goal_is_${g.id}`, 0])) });
const NO_GOAL = { goal_boxes: 0, goal_ticks: 0, goal_rank: 0, goal_flag: 0 };

export const goalKind = (sys: SystemEntry, id: string): GoalKind | undefined => sys.goals.find((g) => g.id === id);

function goalVars(c: Character, sys: SystemEntry, id: string | undefined): Record<string, number> {
  const g = id ? c.sys.goals.find((x) => x.id === id) : undefined;
  const kind = g && goalKind(sys, g.kind);
  return g && kind ? { goal_boxes: Math.floor(g.ticks / kind.ticks), goal_ticks: g.ticks, goal_rank: g.rank, goal_flag: g.flag ? 1 : 0, [`goal_is_${g.kind}`]: 1 } : {};
}

const putGoal = (c: Character, id: string, patch: Partial<CharacterGoal>): Character => touch(c, { goals: c.sys.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) });

/** Starts working towards something. */
export function addGoal(c: Character, sys: SystemEntry, kind: string, goal: { name: string; rank: number; note?: string }): { character: Character; id: string } {
  const k = goalKind(sys, kind);
  if (!k) throw new Error("That kind of goal doesn't exist.");
  const id = crypto.randomUUID();
  const made: CharacterGoal = {
    id,
    kind,
    name: goal.name.trim().slice(0, 200) || k.name,
    rank: Math.max(1, Math.min(k.ranks.length, goal.rank)),
    ticks: 0,
    flag: k.flag?.start ?? false,
    note: goal.note ?? "",
  };
  return { character: touch(c, { goals: [...c.sys.goals, made] }), id };
}
export const removeGoal = (c: Character, id: string): Character => touch(c, { goals: c.sys.goals.filter((g) => g.id !== id) });
/** By hand: its ticks, its flag, its name, its notes, or how it ended (undefined takes it up again). */
export function setGoal(c: Character, sys: SystemEntry, id: string, patch: Partial<Omit<CharacterGoal, "id" | "kind">>): Character {
  const g = c.sys.goals.find((x) => x.id === id);
  const k = g && goalKind(sys, g.kind);
  if (!k) return c;
  return putGoal(c, id, { ...patch, ...(patch.ticks !== undefined ? { ticks: Math.max(0, Math.min(k.boxes * k.ticks, Math.round(patch.ticks))) } : {}) });
}
/** So many marks, each worth what the rank says. */
export const markGoal = (c: Character, sys: SystemEntry, id: string, marks: number): Character => changeGoal(c, sys, id, "goal", marks)?.character ?? c;

function changeGoal(c: Character, sys: SystemEntry, id: string, what: GoalChange, by: number): { character: Character; note?: TrackNote } | undefined {
  const g = c.sys.goals.find((x) => x.id === id);
  const k = g && goalKind(sys, g.kind);
  if (!g || !k) return undefined;
  const note = (text: string): { note: TrackNote } => ({ note: { track: what, name: g.name, by, text } });
  if (what === "goal_flag") {
    const flag = by > 0;
    return flag === g.flag ? { character: c } : { character: putGoal(c, id, { flag }), ...(k.flag ? note(flag ? k.flag.yes : k.flag.no) : {}) };
  }
  if (what === "goal_rank") {
    const rank = Math.max(1, Math.min(k.ranks.length, g.rank + by));
    return rank === g.rank ? { character: c } : { character: putGoal(c, id, { rank }), ...note(k.ranks[rank - 1].name) };
  }
  const ticks = Math.max(0, Math.min(k.boxes * k.ticks, g.ticks + (what === "goal" ? by * (k.ranks[g.rank - 1]?.ticks ?? k.ticks) : by)));
  if (ticks === g.ticks) return { character: c };
  return { character: putGoal(c, id, { ticks }), ...note(t("{n} of {max} boxes", { n: Math.floor(ticks / k.ticks), max: k.boxes })) };
}

/** A rest: every track that comes back after it is refilled to its maximum, then the ones it changes by an amount. */
export function restSystem(c: Character, sys: SystemEntry, restId: string, reg?: ContentRegistry): Character {
  const tracks = { ...c.sys.tracks };
  for (const t of trackStates(c, sys, reg)) if (t.recharge === restId) tracks[t.id] = t.max;
  return changeTracks(touch(c, { tracks }), sys, sys.rests.find((r) => r.id === restId)?.restores ?? [], reg).character;
}

/** Everything back to the start (the "go back to the present" button). */
export function restoreSystem(c: Character): Character {
  return touch(c, { tracks: {} });
}

// ---------- stats and skills ----------

export function setStat(c: Character, sys: SystemEntry, id: string, value: number): Character {
  const s = sys.stats.find((x) => x.id === id);
  if (!s) return c;
  return touch(c, { stats: { ...c.sys.stats, [id]: Math.max(s.min, Math.min(s.max, Math.round(value))) } });
}

export const setLevel = (c: Character, sys: SystemEntry, level: number): Character => touch(c, { level: Math.max(1, Math.min(sys.levels?.max ?? 1, Math.round(level))) });

export function setRank(c: Character, sys: SystemEntry, id: string, value: number): Character {
  return touch(c, { ranks: { ...c.sys.ranks, [id]: Math.max(0, Math.min(sys.skillRanks.max, Math.round(value))) } });
}

/** Rolls every stat with the system's dice ("3d6", "4d6k3"), or only one. */
export function rollStats(c: Character, sys: SystemEntry, roller: Roller, only?: string): Character {
  const dice = parseDice(sys.statDice || "3d6");
  if (!dice) return c;
  return sys.stats.filter((s) => !only || s.id === only).reduce((next, s) => setStat(next, sys, s.id, rollFormula(dice, roller).total), c);
}

/** Points spent above each stat's minimum (pool method). */
export const statPointsSpent = (c: Character, sys: SystemEntry) => sys.stats.reduce((n, s) => n + (statValue(c, sys, s.id) - s.min), 0);
export const rankPointsSpent = (c: Character, sys: SystemEntry) => sys.skills.reduce((n, k) => n + (c.sys.ranks[k.id] ?? 0), 0);

/** What the character's level has given so far, on top of the base budgets. */
function gainsUpTo(c: Character, sys: SystemEntry) {
  const out = { statPoints: 0, skillRanks: 0, picks: {} as Record<string, number> };
  for (const g of sys.levels?.gains ?? []) {
    if (g.level > c.sys.level) continue;
    out.statPoints += g.statPoints;
    out.skillRanks += g.skillRanks;
    for (const [id, n] of Object.entries(g.picks)) out.picks[id] = (out.picks[id] ?? 0) + n;
  }
  return out;
}

/** Stat points to spend in total (pool method): the base budget plus what levels gave. */
export function statBudgetFor(c: Character, sys: SystemEntry): number {
  const base = sys.statBudgetFormula ? evalFormula(sys.statBudgetFormula, baseVarsOf(c, sys)) : undefined;
  return (base?.ok ? Math.max(0, base.value) : sys.statBudget) + gainsUpTo(c, sys).statPoints;
}
/** Skill ranks to spend in total (0 = no limit). */
export function rankBudgetFor(c: Character, sys: SystemEntry): number {
  const f = sys.skillRanks.budgetFormula ? evalFormula(sys.skillRanks.budgetFormula, baseVarsOf(c, sys)) : undefined;
  if (f?.ok) return Math.max(0, f.value) + gainsUpTo(c, sys).skillRanks;
  return sys.skillRanks.budget > 0 ? sys.skillRanks.budget + gainsUpTo(c, sys).skillRanks : 0;
}

/** Stats, fields, ranks and the level, before any effect: what budget formulas may read. */
function baseVarsOf(c: Character, sys: SystemEntry): Record<string, number> {
  const vars: Record<string, number> = { ...haveVars(c, undefined), level: c.sys.level, ...fieldVars(c, sys) };
  for (const s of sys.stats) vars[s.id] = statValue(c, sys, s.id);
  return vars;
}

/** The level as the system shows it ("NEX 25%"): level times a step plus a unit. */
export const levelText = (sys: SystemEntry, level: number): string => (sys.levels?.display ? `${level * sys.levels.display.step}${sys.levels.display.unit}` : String(level));

/** The level these XP are worth, from the system's table (points needed for level 2, 3…). */
export function levelForXp(sys: SystemEntry, xp: number): number {
  const table = sys.levels?.xp ?? [];
  let level = 1;
  table.forEach((need, i) => {
    if (xp >= need) level = i + 2;
  });
  return Math.min(level, sys.levels?.max ?? 1);
}

/** Why the stats aren't a legal set yet (empty when they are). */
export function statProblems(c: Character, sys: SystemEntry): string[] {
  const out: string[] = [];
  const budget = statBudgetFor(c, sys);
  if (sys.statMethod === "pool" && budget > 0) {
    const spent = statPointsSpent(c, sys);
    if (spent > budget) out.push(t("You spent {spent} points but have {budget}.", { spent, budget }));
    else if (spent < budget) out.push(`${budget - spent} stat points left to spend.`);
  }
  if (sys.statMethod === "array" && sys.statArray.length) {
    const want = [...sys.statArray].sort((a, b) => a - b).join();
    const have = sys.stats
      .map((s) => statValue(c, sys, s.id))
      .sort((a, b) => a - b)
      .join();
    if (want !== have) out.push(t("Assign each of {values} to a stat, once.", { values: sys.statArray.join(", ") }));
  }
  if (sys.statMethod === "roll" && sys.stats.some((s) => c.sys.stats[s.id] === undefined)) out.push(t("Roll your stats."));
  const ranks = rankBudgetFor(c, sys);
  if (ranks > 0) {
    const spent = rankPointsSpent(c, sys);
    if (spent > ranks) out.push(t("You spent {spent} skill ranks but have {ranks}.", { spent, ranks }));
    else if (spent < ranks && sys.skills.length) out.push(`${ranks - spent} skill ranks left to spend.`);
  }
  return out;
}

// ---------- fields ----------

/** A character in a few words: the first line they wrote about themselves, or the game they're from. */
export function characterLine(c: Character, sys: SystemEntry): string {
  const first = sys.fields.find((f) => f.type === "text");
  return (
    (first &&
      String(fieldValue(c, sys, first.id))
        .trim()
        .replace(/\.$/, "")) ||
    sys.name
  );
}

/** Sets one of the system's own fields, keeping it inside what the field allows. */
export function setField(c: Character, sys: SystemEntry, id: string, value: string | number | boolean): Character {
  const f = sys.fields.find((x) => x.id === id);
  if (!f) return c;
  let v: string | number | boolean = value;
  if (f.type === "number" || f.type === "counter") v = Math.max(f.min, Math.min(f.max, Math.round(Number(value) || 0)));
  else if (f.type === "checkbox") v = !!value;
  else if (f.type === "choice") v = f.options.includes(String(value)) ? String(value) : "";
  else v = String(value);
  return touch(c, { values: { ...c.sys.values, [id]: v } });
}

// ---------- rolls ----------

export interface RollSpec extends ResolvedRoll {
  /** Dice and bonus written out ("2d6+3"), for sums. */
  text: string;
  description: string;
  error?: string;
  /** What it costs right now. */
  costs: UseCost[];
  affordable: boolean;
  changes: TrackChange[];
  /** The ways to make it that are open now, with what each adds. */
  ways: { name: string; description: string; bonus: number; index: number }[];
  /** The player can add a number of their own. */
  adds: boolean;
  /** Made on a goal of this kind. */
  on?: string;
  /** What can be spent after it to beat the challenge dice lower than it. */
  burn?: { track: string; name: string; value: number; reset: number };
  /** Its condition doesn't hold: not on the sheet (a feature can still use it). */
  hidden: boolean;
}

/** Every roll with its numbers worked out from this character (bonus, dice count, target), after effects. */
export function rollSpecs(c: Character, sys: SystemEntry, reg?: ContentRegistry, goal?: string): RollSpec[] {
  const m = systemModel(c, sys, reg);
  Object.assign(m.vars, goalVars(c, sys, goal));
  const tracks = trackStates(c, sys, reg);
  type Body = SystemEntry["rolls"][number];
  const resolve = (id: string, name: string, r: Omit<Body, "id" | "name">, vars: Record<string, number>): RollSpec => {
    const errors: string[] = [];
    const num = (formula: string | undefined, fallback = 0, at = vars) => {
      if (!formula) return fallback;
      const x = evalFormula(formula, at);
      if (!x.ok) errors.push(x.error);
      return x.ok ? x.value : fallback;
    };
    const changed = (n: number) => m.change(`roll:${id}`, n);
    const bonus = r.mode === "pool" || r.mode === "under" || r.mode === "action" ? 0 : changed(num(r.bonus));
    const pool =
      r.mode === "pool" && r.pool ? { count: Math.max(0, changed(num(r.pool.count))), die: r.pool.die, successAt: r.pool.successAt, ...(r.pool.onesCancel ? { onesCancel: true } : {}) } : undefined;
    const target = r.mode === "under" ? changed(num(r.target)) : undefined;
    const dice = r.dice.replace(/\{([^{}]*)\}/g, (_, f: string) => String(num(f)));
    const costs = costsOf(r.costs ?? [], tracks, vars);
    const best = r.mode === "best" && r.best ? { count: num(r.best.count), die: r.best.die, keep: r.best.keep, zeroRule: r.best.zeroRule } : undefined;
    const burnt = r.mode === "versus" ? r.versus?.burn : undefined;
    const burning = burnt && tracks.find((x) => x.id === burnt.track);
    const versus =
      r.mode === "versus" && r.versus
        ? { count: r.versus.count, die: r.versus.die, ...(r.versus.cap ? { cap: r.versus.cap } : {}), ...(r.versus.void ? { void: num(r.versus.void) } : {}) }
        : undefined;
    const ways = (r.ways ?? []).flatMap((w, index) => {
      if (!holds(w.when, vars)) return [];
      // What a way does comes before the dice: its bonus reads what's left.
      const after = w.changes?.length ? { ...systemModel(changeTracks(c, sys, w.changes, reg, {}, goal).character, sys, reg).vars, ...goalVars(c, sys, goal) } : vars;
      return [{ name: w.name, description: w.description, bonus: num(w.bonus, 0, after), index }];
    });
    const sign = (n: number) => (n ? (n > 0 ? `+${n}` : String(n)) : "");
    const text =
      r.mode === "action"
        ? ""
        : r.mode === "pool" && pool
          ? `${pool.count}d${pool.die}, ${pool.successAt}+ counts`
          : r.mode === "under"
            ? `${dice} ≤ ${target}`
            : r.mode === "best" && best
              ? `${best.count <= 0 && best.zeroRule ? 2 : best.count}d${best.die} ${best.count <= 0 && best.zeroRule ? "lowest" : best.keep}${sign(bonus)}`
              : r.mode === "versus" && !dice.trim()
                ? String(bonus)
                : `${dice}${sign(bonus)}`;
    return {
      id,
      name,
      mode: r.mode,
      dice,
      bonus,
      ...(pool ? { pool } : {}),
      ...(target !== undefined ? { target } : {}),
      ...(best ? { best } : {}),
      ...(versus ? { versus } : {}),
      ways,
      adds: r.adds ?? false,
      ...(r.on ? { on: r.on } : {}),
      ...(burnt && burning ? { burn: { track: burnt.track, name: burning.name, value: burning.current, reset: num(burnt.reset) } } : {}),
      askTarget: r.askTarget,
      explode: r.explode,
      advantage: r.advantage,
      outcomes: r.outcomes.map((o) => ({ ...o })),
      text,
      description: r.description,
      costs,
      affordable: costs.every((k) => k.current >= k.amount),
      changes: r.changes ?? [],
      hidden: !holds(r.when, vars),
      ...(errors.length ? { error: errors[0] } : {}),
    };
  };
  const own = sys.rolls.map((r) => resolve(r.id, r.name, r, m.vars));
  // The roll every skill gets, with @stat and @rank for that skill.
  const perSkill = sys.skillRoll
    ? sys.skills.map((k) => resolve(`skill_${k.id}`, k.name, sys.skillRoll!, { ...m.vars, stat: k.stat ? (m.vars[k.stat] ?? 0) : 0, rank: m.vars[`rank_${k.id}`] ?? 0 }))
    : [];
  return [...own, ...perSkill];
}

export interface RollDone {
  character: Character;
  report: RollReport;
  spec: RollSpec;
  /** The tracks it moved, costs included. */
  changed: TrackNote[];
}

/** A roll on the table, before its result is taken: there may be something to spend, or to choose. */
export interface Thrown {
  spec: RollSpec;
  report: RollReport;
  /** The character with only what came before the dice: costs, and what the way to roll did. */
  character: Character;
  changed: TrackNote[];
  goal?: string;
  /** Every value as it stands now, for what's only offered sometimes. */
  vars: Record<string, number>;
  /** What the result becomes if the track is spent, when that beats more of the challenge dice. */
  burned?: RollReport;
}

/** Throws the dice of one of the system's rolls: pays what it costs first. Throws an error when it can't be paid. */
export function throwRoll(
  c: Character,
  sys: SystemEntry,
  reg: ContentRegistry | undefined,
  id: string,
  roller: Roller,
  opts: { advantage?: "advantage" | "disadvantage"; dc?: number; way?: number; add?: number; goal?: string } = {},
): Thrown | undefined {
  const first = rollSpecs(c, sys, reg, opts.goal).find((r) => r.id === id);
  if (!first) return undefined;
  mustAfford(first.costs);
  const paid = changeTracks(
    c,
    sys,
    first.costs.map((k) => ({ track: k.track, amount: String(-k.amount) })),
    reg,
  );
  const way = first.ways.find((w) => w.index === opts.way);
  const def = way && sys.rolls.find((r) => r.id === id)?.ways?.[way.index];
  const before = def?.changes?.length ? changeTracks(paid.character, sys, def.changes, reg, {}, opts.goal) : { character: paid.character, changed: [] };
  // What the way did can change what there is to spend, and the number that spoils the die.
  const now = def?.changes?.length ? (rollSpecs(before.character, sys, reg, opts.goal).find((r) => r.id === id) ?? first) : first;
  const more = (way?.bonus ?? 0) + (now.adds ? (opts.add ?? 0) : 0);
  // Rolling under a number: what helps raises the number.
  const spec: RollSpec = { ...now, costs: first.costs, ...(now.mode === "under" ? { target: (now.target ?? 0) + more } : { bonus: now.bonus + more }) };
  const report = performRoll(spec, roller, opts.advantage, opts.dc);
  const burn = spec.burn;
  const beaten = burn && report.against ? report.against.filter((d) => report.total > d || d < burn.value).length : 0;
  const outcome = outcomeOf(spec, beaten);
  return {
    spec,
    report,
    character: before.character,
    changed: [...paid.changed, ...before.changed],
    vars: { ...systemModel(before.character, sys, reg).vars, ...goalVars(before.character, sys, opts.goal) },
    ...(opts.goal ? { goal: opts.goal } : {}),
    ...(burn && beaten > report.value ? { burned: { ...report, value: beaten, success: true, ...(outcome ? { outcome } : {}) } } : {}),
  };
}

/** Takes a roll's result: spends the track that beats more dice if the player wants, then does what the result and what they chose do. */
export function settleRoll(thrown: Thrown, sys: SystemEntry, reg: ContentRegistry | undefined, opts: { burn?: boolean; options?: number[] } = {}): RollDone {
  const { spec, goal } = thrown;
  const burn = opts.burn && thrown.burned ? spec.burn : undefined;
  const report = burn ? thrown.burned! : thrown.report;
  const picked = (opts.options ?? []).slice(0, report.outcome?.choose ?? 1).flatMap((i) => report.outcome?.options?.[i] ?? []);
  const spent = burn ? changeTracks(thrown.character, sys, [{ track: burn.track, amount: String(burn.reset - burn.value) }], reg) : { character: thrown.character, changed: [] };
  const after = changeTracks(
    spent.character,
    sys,
    [...spec.changes, ...(report.outcome?.changes ?? []), ...picked.flatMap((o) => o.changes ?? [])],
    reg,
    { total: report.total, success: (report.passed ?? report.success) ? 1 : 0 },
    goal,
  );
  const ends = picked.find((o) => o.ends)?.ends ?? report.outcome?.ends;
  const character = goal && ends ? putGoal(after.character, goal, { ended: ends }) : after.character;
  return { character, report, spec, changed: [...thrown.changed, ...spent.changed, ...after.changed] };
}

/** Makes one of the system's rolls in one go: throws it and takes the result as it is. Throws an error when it can't be paid. */
export function makeRoll(c: Character, sys: SystemEntry, reg: ContentRegistry | undefined, id: string, roller: Roller, opts: Parameters<typeof throwRoll>[5] = {}): RollDone | undefined {
  const thrown = throwRoll(c, sys, reg, id, roller, opts);
  return thrown && settleRoll(thrown, sys, reg);
}

// ---------- feature groups ----------

export interface GroupSlot {
  id: string;
  name: string;
  description: string;
  count: number;
  picked: string[];
  /** Picks used: one each, unless a feature has a price of its own. */
  used: number;
  /** Every pick counts as one here. */
  flat: boolean;
  options: IndexedEntity<"feat">[];
  /** Options whose requirement isn't met yet. */
  locked: string[];
}

const priceOf = (reg: ContentRegistry, ref: string) => reg.getKind(ref, "feat")?.systemCost ?? 1;

export function groupSlots(c: Character, sys: SystemEntry, reg: ContentRegistry): GroupSlot[] {
  const m = systemModel(c, sys, reg);
  const gains = gainsUpTo(c, sys);
  const feats = reg.all("feat");
  return sys.groups.flatMap((g) => {
    const picked = c.sys.picks.filter((p) => p.group === g.id).map((p) => p.ref);
    // A group that isn't offered any more still shows what was taken from it.
    if (!holds(g.when, m.vars) && !picked.length) return [];
    const n = evalFormula(g.count, m.vars);
    const options = feats.filter((f) => g.categories.length === 0 || (f.category !== undefined && g.categories.includes(f.category)));
    return [
      {
        id: g.id,
        name: g.name,
        description: g.description,
        flat: g.flat ?? false,
        count: Math.max(0, m.change(`pick:${g.id}`, (n.ok ? Math.max(0, n.value) : 0) + (gains.picks[g.id] ?? 0))),
        picked,
        used: g.flat ? picked.length : picked.reduce((sum, ref) => sum + priceOf(reg, ref), 0),
        options,
        locked: options.filter((o) => !holds(o.systemRequires, m.vars)).map((o) => o.ref),
      },
    ];
  });
}

export function pickFeature(c: Character, sys: SystemEntry, reg: ContentRegistry, group: string, ref: string): Character {
  const slot = groupSlots(c, sys, reg).find((g) => g.id === group);
  if (!slot) throw new Error("That group doesn't exist.");
  const option = slot.options.find((o) => o.ref === ref);
  if (slot.picked.includes(ref) && !option?.repeatable) return c;
  const price = slot.flat ? 1 : priceOf(reg, ref);
  if (price > 0 && slot.used + price > slot.count) throw new Error(`${slot.name}: you already took ${slot.count}.`);
  if (!option) throw new Error("That isn't one of the options.");
  if (slot.locked.includes(ref)) throw new Error(`${option.name}: its requirement isn't met.`);
  return touch(c, { picks: [...c.sys.picks, { group, ref }] });
}

/** Gives back one pick of a feature. */
export function dropFeature(c: Character, group: string, ref: string): Character {
  const i = c.sys.picks.map((p) => `${p.group} ${p.ref}`).lastIndexOf(`${group} ${ref}`);
  return i < 0 ? c : touch(c, { picks: c.sys.picks.filter((_, j) => j !== i) });
}

// ---------- using features: costs and rolls ----------

export interface UseCost {
  track: string;
  name: string;
  amount: number;
  current: number;
  label?: string;
}

export interface UseInfo {
  costs: UseCost[];
  /** Every cost can be paid. */
  affordable: boolean;
  roll?: string;
  dc?: number;
  note: string;
}

function costsOf(costs: readonly { track: string; amount: string; label?: string }[], tracks: TrackState[], vars: Record<string, number>): UseCost[] {
  return costs.flatMap((k) => {
    const t = tracks.find((x) => x.id === k.track);
    const a = evalFormula(k.amount, vars);
    return t && a.ok ? [{ track: k.track, name: t.name, amount: Math.max(0, a.value), current: t.current, ...(k.label ? { label: k.label } : {}) }] : [];
  });
}

function mustAfford(costs: UseCost[]): void {
  const short = costs.find((k) => k.current < k.amount);
  if (short) throw new Error(t("Not enough {name}: {need} needed, {left} left.", { name: short.name, need: short.amount, left: short.current }));
}

/** What using a feature costs this character right now, and whether they can pay. */
export function useInfo(c: Character, sys: SystemEntry, reg: ContentRegistry, ref: string): UseInfo | undefined {
  const use = reg.getKind(ref, "feat")?.systemUse;
  if (!use) return undefined;
  const m = systemModel(c, sys, reg);
  const costs = costsOf(use.costs, trackStates(c, sys, reg), m.vars);
  const dc = use.dc ? evalFormula(use.dc, m.vars) : undefined;
  return { costs, affordable: costs.every((k) => k.current >= k.amount), ...(use.roll ? { roll: use.roll } : {}), ...(dc?.ok ? { dc: dc.value } : {}), note: use.note };
}

/** Pays the cost of using a feature. Throws when a track doesn't have enough. The caller rolls, if `roll` is set. */
export function payUse(c: Character, sys: SystemEntry, reg: ContentRegistry, ref: string): { character: Character; info: UseInfo } {
  const info = useInfo(c, sys, reg, ref);
  if (!info) throw new Error("That feature has nothing to use.");
  mustAfford(info.costs);
  let next = c;
  for (const k of info.costs) next = adjustTrack(next, sys, k.track, -k.amount, reg);
  return { character: next, info };
}

/** Rolls initiative for a character: the system's initiative roll when it has one, else the formula plus a d20. */
export function initiativeFor(c: Character, sys: SystemEntry, reg: ContentRegistry, roller: Roller): number {
  const id = sys.combat.initiativeRoll;
  const spec = id ? rollSpecs(c, sys, reg).find((r) => r.id === id) : undefined;
  if (spec) return performRoll(spec, roller).total;
  return roller(20) + systemCombat(c, sys, reg).initiative;
}

// ---------- completeness ----------

/** What a character still has to settle before it's complete. */
export function systemProblems(c: Character, sys: SystemEntry, reg: ContentRegistry): string[] {
  const out = statProblems(c, sys);
  for (const g of groupSlots(c, sys, reg)) {
    if (g.used < g.count) out.push(`${g.name}: choose ${g.count - g.used} more.`);
    if (g.used > g.count) out.push(`${g.name}: you have ${g.used - g.count} too many.`);
    for (const ref of new Set(g.picked.filter((x) => g.locked.includes(x))))
      out.push(t("{group}: {name} needs something you don't have.", { group: g.name, name: g.options.find((o) => o.ref === ref)?.name ?? ref }));
  }
  return out;
}

// ---------- how it's laid out ----------

export type StepDef = SystemEntry["steps"][number];
export type SectionDef = SystemEntry["sections"][number];
export type WidgetDef = SectionDef["widgets"][number];

/** The steps of making a character: the system's own, or stats, skills, each group and the fields. */
export function stepsOf(sys: SystemEntry): StepDef[] {
  if (sys.steps.length) return sys.steps;
  const out: StepDef[] = [];
  if (sys.levels) out.push({ id: "level", name: "Level", description: "", kind: "level", ids: [] });
  if (sys.stats.length) out.push({ id: "stats", name: "Stats", description: "", kind: "stats", ids: [] });
  if (sys.skills.length) out.push({ id: "skills", name: "Skills", description: "", kind: "skills", ids: [] });
  for (const g of sys.groups) out.push({ id: `group_${g.id}`.slice(0, 31), name: g.name, description: g.description, kind: "group", ids: [g.id] });
  if (sys.fields.length) out.push({ id: "fields", name: t("About your character"), description: "", kind: "fields", ids: [] });
  return out;
}

/** The pages of the sheet: the system's own, or one page with everything it declares. */
export function sectionsOf(sys: SystemEntry): SectionDef[] {
  if (sys.sections.length) return sys.sections;
  const w = (kind: WidgetDef["kind"], show: boolean): WidgetDef[] => (show ? [{ id: kind, kind, ids: [], text: "" }] : []);
  const uses = new Set(sys.uses);
  return [
    {
      id: "sheet",
      name: "Sheet",
      widgets: [
        ...w("stats", sys.stats.length > 0),
        ...w("derived", sys.derived.length > 0),
        ...w("tracks", sys.tracks.length > 0),
        ...w("goals", sys.goals.length > 0),
        ...w("rolls", sys.rolls.length > 0),
        ...w("rests", sys.rests.length > 0 || sys.tracks.length > 0),
        ...w("skills", sys.skills.length > 0),
        ...w("fields", sys.fields.length > 0),
        ...w("features", sys.groups.length > 0),
      ],
    },
    ...(uses.has("inventory") ? [{ id: "items", name: "Items", widgets: w("items", true) }] : []),
    ...(uses.has("conditions") ? [{ id: "conditions", name: "Conditions", widgets: w("conditions", true) }] : []),
    ...(uses.has("companions") ? [{ id: "companions", name: "Companions", widgets: w("companions", true) }] : []),
    ...(uses.has("story") ? [{ id: "story", name: "Story", widgets: w("story", true) }] : []),
    ...(uses.has("appearance") ? [{ id: "look", name: "Appearance", widgets: w("appearance", true) }] : []),
  ];
}

/** The system's own word for a part of the interface, or Weaver's. */
export const labelOf = (sys: SystemEntry, key: keyof SystemEntry["labels"], fallback: string): string => sys.labels[key] ?? fallback;

// ---------- the table's view ----------

export interface SummaryValue {
  id: string;
  name: string;
  value: string;
}

/** The numbers the GM's party table shows for a system character (the system's `tableSummary`). */
export function tableSummary(c: Character, sys: SystemEntry, reg?: ContentRegistry): SummaryValue[] {
  const m = systemModel(c, sys, reg);
  const tracks = trackStates(c, sys, reg);
  return sys.tableSummary.flatMap((id) => {
    const track = tracks.find((t) => t.id === id);
    if (track) return [{ id, name: track.name, value: `${track.current}/${track.max}` }];
    const d = m.derived.find((x) => x.id === id);
    if (d) return [{ id, name: d.name, value: d.value === undefined ? "!" : String(d.value) }];
    const stat = sys.stats.find((x) => x.id === id);
    return stat ? [{ id, name: stat.name, value: String(m.vars[id] ?? 0) }] : [];
  });
}

/** What the combat tracker takes from a system character: hit-point-like track, defense, initiative bonus. */
export function systemCombat(c: Character, sys: SystemEntry, reg?: ContentRegistry): { hp?: number; hpMax?: number; ac?: number; initiative: number } {
  const m = systemModel(c, sys, reg);
  const track = sys.combat.health ? trackStates(c, sys, reg).find((t) => t.id === sys.combat.health) : undefined;
  const ac = sys.combat.defense ? m.derived.find((d) => d.id === sys.combat.defense)?.value : undefined;
  const init = sys.combat.initiative ? evalFormula(sys.combat.initiative, m.vars) : undefined;
  return { ...(track ? { hp: track.current, hpMax: track.max } : {}), ...(ac !== undefined ? { ac } : {}), initiative: init?.ok ? init.value : 0 };
}

type Checked = Parameters<typeof checkSystem>[0];

/** Every name a formula of the system can read (besides @has_… and @on_…). */
export function knownNames(sys: Checked): Set<string> {
  return new Set<string>([
    "level",
    "xp",
    "items_count",
    "items_weight",
    ...Object.keys(noGoal(sys)),
    ...sys.stats.map((s) => s.id),
    ...sys.derived.map((d) => d.id),
    ...sys.skills.map((k) => `rank_${k.id}`),
    ...(sys.fields ?? []).flatMap((f) => (f.type === "number" || f.type === "counter" || f.type === "checkbox" ? [f.id] : f.type === "choice" ? [`${f.id}_index`] : [])),
    ...sys.tracks.flatMap((t) => [t.id, `${t.id}_max`]),
  ]);
}

/** What's wrong with a formula: names that don't exist, or bad syntax. */
export function formulaProblems(formula: string | undefined, known: Set<string>): string[] {
  if (!formula) return [];
  const names = formulaNames(formula);
  const unknown = names.filter((n) => !known.has(n) && !MAYBE.test(n));
  const r = evalFormula(formula, Object.fromEntries(names.map((n) => [n, 1])));
  return [
    ...unknown.map((n) => `@${n} isn't a stat, derived value, track, number field or skill rank.`),
    // Dividing by something that happens to be 0 with these made-up values isn't a mistake in the formula.
    ...(!r.ok && !/unknown value|division by zero|isn't a number/.test(r.error) ? [`${r.error}.`] : []),
  ];
}

/** Problems with the system's own formulas and references, for authors: unknown names, cycles, syntax. */
export function checkSystem(
  sys: Pick<SystemEntry, "stats" | "derived" | "tracks" | "rolls" | "groups" | "skills"> &
    Partial<
      Pick<SystemEntry, "goals" | "fields" | "sections" | "steps" | "combat" | "tableSummary" | "levels" | "statBudgetFormula" | "skillRanks" | "skillRoll" | "rests" | "statMethod" | "statDice">
    >,
): string[] {
  const out: string[] = [];
  const fields = sys.fields ?? [];
  const known = knownNames(sys);
  const ids = [...sys.stats.map((s) => s.id), ...sys.derived.map((d) => d.id), ...sys.tracks.map((t) => t.id), ...fields.map((f) => f.id)];
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) out.push(`The id "${id}" is used twice.`);
  const test = (where: string, formula: string | undefined, extra: string[] = []) => {
    for (const p of formulaProblems(formula, extra.length ? new Set([...known, ...extra]) : known)) out.push(`${where}: ${p}`);
  };
  const goals = new Set((sys.goals ?? []).map((g) => g.id));
  const testNext = (where: string, next: string[] | undefined) => {
    for (const id of next ?? []) if (!sys.rolls.some((r) => r.id === id)) out.push(`${where}: "${id}" isn't a roll.`);
  };
  const testChanges = (where: string, changes: readonly TrackChange[] | undefined, extra: string[] = []) => {
    for (const ch of changes ?? []) {
      if (!(goals.size && (GOAL_CHANGES as readonly string[]).includes(ch.track)) && !ch.track.startsWith("on_") && !sys.tracks.some((t) => t.id === ch.track))
        out.push(`${where}: "${ch.track}" isn't a track.`);
      test(where, ch.amount, extra);
    }
  };
  /** What a roll has besides its own number: dice, costs, changes, its condition. */
  const testRoll = (where: string, r: Omit<(typeof sys.rolls)[number], "id" | "name">, extra: string[] = []) => {
    if (r.mode === "sum" || r.mode === "under") {
      for (const [, f] of r.dice.matchAll(/\{([^{}]*)\}/g)) test(`${where} (dice)`, f, extra);
      if (!/\d*d\d+/i.test(r.dice.replace(/\{[^{}]*\}/g, "1"))) out.push(`${where}: "${r.dice}" isn't dice like 2d6.`);
    }
    testChanges(`${where} (cost)`, r.costs, extra);
    for (const x of [r, ...r.outcomes, ...r.outcomes.flatMap((o) => o.options ?? [])]) testChanges(where, x.changes, [...extra, "total", "success"]);
    for (const x of [...r.outcomes, ...r.outcomes.flatMap((o) => o.options ?? [])]) testNext(where, x.next);
    for (const o of r.outcomes.flatMap((x) => x.options ?? [])) test(`${where} (${o.label})`, o.when, extra);
    for (const w of r.ways ?? []) {
      test(`${where} (${w.name})`, w.bonus, extra);
      test(`${where} (${w.name})`, w.when, extra);
      testChanges(`${where} (${w.name})`, w.changes, extra);
    }
    if (r.mode === "versus") {
      if (!r.versus) out.push(`${where} is against challenge dice but doesn't say which.`);
      test(`${where} (worth nothing)`, r.versus?.void, extra);
      const burn = r.versus?.burn;
      if (burn && !sys.tracks.some((x) => x.id === burn.track)) out.push(`${where}: "${burn.track}" isn't a track.`);
      test(`${where} (after spending)`, burn?.reset, extra);
    }
    if (r.on && !goals.has(r.on)) out.push(`${where}: "${r.on}" isn't a kind of goal.`);
    test(`${where} (shown when)`, r.when, extra);
  };
  for (const d of sys.derived) test(`Derived "${d.name}"`, d.formula);
  for (const tr of sys.tracks) {
    for (const f of [tr.max, tr.min, tr.startAt]) test(`Track "${tr.name}"`, f);
    if (tr.spill && (tr.spill === tr.id || !sys.tracks.some((x) => x.id === tr.spill))) out.push(`Track "${tr.name}": "${tr.spill}" isn't another track.`);
  }
  for (const g of sys.goals ?? []) if (g.first && !sys.rolls.some((r) => r.id === g.first)) out.push(`Goal "${g.name}": "${g.first}" isn't a roll.`);
  for (const g of sys.goals ?? []) for (const x of g.examples) if (x.rank > g.ranks.length) out.push(`Goal "${g.name}": "${x.name}" has a rank that doesn't exist.`);
  for (const r of sys.rolls) {
    test(`Roll "${r.name}"`, r.bonus);
    if (r.mode === "pool") {
      if (!r.pool) out.push(`Roll "${r.name}" is a pool but has no pool settings.`);
      else test(`Roll "${r.name}" (pool size)`, r.pool.count);
    }
    if (r.mode === "under") {
      if (!r.target) out.push(`Roll "${r.name}" rolls under a target but has none.`);
      else test(`Roll "${r.name}" (target)`, r.target);
    }
    if (r.mode === "best") {
      if (!r.best) out.push(`Roll "${r.name}" keeps the best die but has no settings for it.`);
      else test(`Roll "${r.name}" (dice count)`, r.best.count);
    }
    testRoll(`Roll "${r.name}"`, r);
  }
  for (const g of sys.groups) {
    test(`Group "${g.name}"`, g.count);
    test(`Group "${g.name}" (shown when)`, g.when);
  }
  for (const r of sys.rests ?? []) testChanges(`Rest "${r.name}"`, r.restores);
  if (sys.statMethod === "roll" && !parseDice(sys.statDice || "3d6")) out.push(`Stats: "${sys.statDice}" isn't dice like 3d6 or 4d6k3.`);
  test("Stat points", (sys as { statBudgetFormula?: string }).statBudgetFormula);
  test("Skill ranks budget", (sys as { skillRanks?: { budgetFormula?: string } }).skillRanks?.budgetFormula);
  const skillRoll = (sys as { skillRoll?: Omit<(typeof sys.rolls)[number], "id" | "name"> }).skillRoll;
  if (skillRoll) {
    for (const [where, f] of [
      ["bonus", skillRoll.bonus],
      ["dice count", skillRoll.best?.count ?? skillRoll.pool?.count],
      ["target", skillRoll.target],
    ] as const)
      test(`Skill roll ${where}`, f, ["stat", "rank"]);
    testRoll("Skill roll", skillRoll, ["stat", "rank"]);
  }
  test("Combat initiative", sys.combat?.initiative);
  if (
    sys.combat?.initiativeRoll &&
    !sys.rolls.some((r) => r.id === sys.combat!.initiativeRoll) &&
    !(sys.skillRoll && sys.combat.initiativeRoll.startsWith("skill_") && sys.skills.some((k) => `skill_${k.id}` === sys.combat!.initiativeRoll))
  )
    out.push(`Combat: "${sys.combat.initiativeRoll}" isn't a roll.`);
  if (sys.combat?.health && !sys.tracks.some((t) => t.id === sys.combat!.health)) out.push(`Combat: "${sys.combat.health}" isn't a track.`);
  if (sys.combat?.defense && !sys.derived.some((d) => d.id === sys.combat!.defense)) out.push(`Combat: "${sys.combat.defense}" isn't a derived number.`);
  for (const id of sys.tableSummary ?? []) if (!ids.includes(id)) out.push(`Party table: "${id}" isn't a stat, derived number or track.`);
  const groupIds = new Set(sys.groups.map((g) => g.id));
  for (const st of sys.steps ?? []) if (st.kind === "group" && !st.ids.some((i) => groupIds.has(i))) out.push(`Step "${st.name}" needs a feature group id.`);
  const widgetRefs: Record<string, Set<string>> = {
    stats: new Set(sys.stats.map((s) => s.id)),
    derived: new Set(sys.derived.map((d) => d.id)),
    tracks: new Set(sys.tracks.map((t) => t.id)),
    rolls: new Set(sys.rolls.map((r) => r.id)),
    skills: new Set(sys.skills.map((k) => k.id)),
    fields: new Set(fields.map((f) => f.id)),
    features: groupIds,
    goals,
  };
  for (const sec of sys.sections ?? []) test(`Sheet page "${sec.name}" (shown when)`, sec.when);
  for (const sec of sys.sections ?? []) for (const w of sec.widgets) test(`Sheet page "${sec.name}" (shown when)`, w.when);
  for (const sec of sys.sections ?? [])
    for (const w of sec.widgets) for (const id of w.ids) if (widgetRefs[w.kind] && !widgetRefs[w.kind].has(id)) out.push(`Sheet page "${sec.name}": "${id}" isn't one of the ${w.kind}.`);
  if (sys.levels) {
    const lv = new Set<number>();
    for (const g of sys.levels.gains) {
      if (g.level > sys.levels.max) out.push(`Level ${g.level} gains are above the highest level (${sys.levels.max}).`);
      if (lv.has(g.level)) out.push(`Level ${g.level} appears twice in the gains.`);
      lv.add(g.level);
      for (const id of Object.keys(g.picks)) if (!groupIds.has(id)) out.push(`Level ${g.level} gains: "${id}" isn't a feature group.`);
    }
  }
  // Effects on other things are checked where they're written (feats, items, conditions): see checkEffects.
  const deps = new Map(sys.derived.map((d) => [d.id, formulaNames(d.formula).filter((n) => sys.derived.some((x) => x.id === n))]));
  const state = new Map<string, number>();
  const visit = (id: string, stack: string[]): void => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) {
      out.push(`Derived values depend on each other in a loop: ${[...stack.slice(stack.indexOf(id)), id].join(" → ")}.`);
      return;
    }
    state.set(id, 1);
    for (const d of deps.get(id) ?? []) visit(d, [...stack, id]);
    state.set(id, 2);
  };
  for (const id of deps.keys()) visit(id, []);
  return out;
}

/** Problems with what using a feature costs: a track or roll that isn't in the system, a bad formula. */
export function checkUse(where: string, use: SystemUse, sys: Checked): string[] {
  const out: string[] = [];
  const known = knownNames(sys);
  for (const k of use.costs) {
    if (!sys.tracks.some((t) => t.id === k.track)) out.push(`${where}: "${k.track}" isn't a track.`);
    for (const p of formulaProblems(k.amount, known)) out.push(`${where}: ${p}`);
  }
  if (use.roll && !sys.rolls.some((r) => r.id === use.roll) && !(sys.skillRoll && use.roll.startsWith("skill_") && sys.skills.some((k) => `skill_${k.id}` === use.roll)))
    out.push(`${where}: "${use.roll}" isn't a roll.`);
  for (const p of formulaProblems(use.dc, known)) out.push(`${where}: ${p}`);
  return out;
}

/** Problems with effects on a feat, item or condition: a target that isn't in the system, a bad formula. */
export function checkEffects(where: string, effects: SystemEffect[], sys: Checked): string[] {
  const out: string[] = [];
  const targets: Record<string, Set<string>> = {
    stat: new Set(sys.stats.map((s) => s.id)),
    derived: new Set(sys.derived.map((d) => d.id)),
    track: new Set(sys.tracks.map((t) => t.id)),
    roll: new Set([...sys.rolls.map((r) => r.id), ...(sys.skillRoll ? sys.skills.map((k) => `skill_${k.id}`) : [])]),
    rank: new Set(sys.skills.map((k) => k.id)),
    pick: new Set(sys.groups.map((g) => g.id)),
  };
  const known = knownNames(sys);
  for (const e of effects) {
    const [kind, id] = e.target.split(":");
    if (!targets[kind]?.has(id)) out.push(`${where}: ${e.target} isn't in the system.`);
    for (const f of [e.value, e.when]) for (const p of formulaProblems(f, known)) out.push(`${where}: ${p}`);
  }
  return out;
}
