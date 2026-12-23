/**
 * Characters of a homebrew game system. The system (a `system` entry in a pack) says what a character has:
 * stats, derived numbers, tracks (health, stress, luck…), rests, rolls, skills and groups of features. This
 * file works out the numbers from the character's choices, using the safe formula calculator, and applies
 * the changes players make (setting stats, spending a track, resting, picking features).
 */
import type { Character } from "./character";
import { rulesetBases } from "./rulesets";
import { evalFormula, formulaNames } from "./formula";
import type { SystemEffect, SystemUse } from "./schema";
import { performRoll, type ResolvedRoll, type Roller } from "./systemRoll";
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
  trackDelta: Record<string, number>;
  rollDelta: Record<string, number>;
}

/**
 * Works everything out. Order: base stats, fields, ranks and the level; the current value of each track
 * (so effects can say "while @health <= 2"); then the effects whose conditions hold, added to stats and
 * ranks; then derived numbers; then effects on derived numbers, track maximums and roll bonuses.
 */
export function systemModel(c: Character, sys: SystemEntry, reg?: ContentRegistry): SystemModel {
  const vars: Record<string, number> = { level: c.sys.level, ...fieldVars(c, sys) };
  for (const s of sys.stats) vars[s.id] = statValue(c, sys, s.id);
  for (const k of sys.skills) vars[`rank_${k.id}`] = c.sys.ranks[k.id] ?? 0;
  // Tracks as they stand before effects: effects may depend on them.
  for (const t of sys.tracks) {
    const max = evalFormula(t.max, vars);
    const base = max.ok ? Math.max(0, max.value) : 0;
    vars[`${t.id}_max`] = base;
    vars[t.id] = Math.max(0, Math.min(base, c.sys.tracks[t.id] ?? (t.start === "full" ? base : 0)));
  }

  const applied: AppliedEffect[] = [];
  const stat: Record<string, number> = {};
  const derivedDelta: Record<string, number> = {};
  const trackDelta: Record<string, number> = {};
  const rollDelta: Record<string, number> = {};
  const rank: Record<string, number> = {};
  for (const src of effectSources(c, reg)) {
    for (const e of src.effects) {
      if (e.when) {
        const w = evalFormula(e.when, vars);
        if (!w.ok || w.value === 0) continue;
      }
      const v = evalFormula(e.value, vars);
      if (!v.ok || v.value === 0) continue;
      const [kind, id] = e.target.split(":");
      const into = kind === "stat" ? stat : kind === "derived" ? derivedDelta : kind === "track" ? trackDelta : kind === "roll" ? rollDelta : rank;
      into[id] = (into[id] ?? 0) + v.value;
      applied.push({ source: src.name, target: e.target, value: v.value, ...(e.note ? { note: e.note } : {}) });
    }
  }
  for (const [id, d] of Object.entries(stat)) if (id in vars) vars[id] += d;
  for (const [id, d] of Object.entries(rank)) if (`rank_${id}` in vars) vars[`rank_${id}`] += d;

  const byId = new Map(sys.derived.map((d) => [d.id, d]));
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
    const out: Computed = r.ok ? { id, name: d.name, value: r.value + (derivedDelta[id] ?? 0) } : { id, name: d.name, error: r.error };
    if (out.value !== undefined) vars[id] = out.value;
    done.set(id, out);
    return out;
  };
  const derived = sys.derived.map((d) => compute(d.id));
  // Track maximums after everything else, so they can use derived numbers.
  for (const t of sys.tracks) {
    const max = evalFormula(t.max, vars);
    const final = max.ok ? Math.max(0, max.value + (trackDelta[t.id] ?? 0)) : 0;
    vars[`${t.id}_max`] = final;
    vars[t.id] = Math.max(0, Math.min(final, c.sys.tracks[t.id] ?? (t.start === "full" ? final : 0)));
  }
  return { vars, derived, applied, trackDelta, rollDelta };
}

/** Values and derived numbers (see systemModel). */
export function systemValues(c: Character, sys: SystemEntry, reg?: ContentRegistry): { vars: Record<string, number>; derived: Computed[] } {
  const m = systemModel(c, sys, reg);
  return { vars: m.vars, derived: m.derived };
}

export interface TrackState {
  id: string;
  name: string;
  max: number;
  current: number;
  style: "pips" | "number";
  recharge?: string;
  error?: string;
}

export function trackStates(c: Character, sys: SystemEntry, reg?: ContentRegistry): TrackState[] {
  const { vars } = systemModel(c, sys, reg);
  return sys.tracks.map((t) => {
    const max = vars[`${t.id}_max`] ?? 0;
    const r = evalFormula(t.max, vars);
    const start = t.start === "full" ? max : 0;
    const current = Math.max(0, Math.min(max, c.sys.tracks[t.id] ?? start));
    return { id: t.id, name: t.name, max, current, style: t.style, ...(t.recharge ? { recharge: t.recharge } : {}), ...(r.ok ? {} : { error: r.error }) };
  });
}

const touch = (c: Character, sys: Partial<Character["sys"]>): Character => ({ ...c, sys: { ...c.sys, ...sys }, updatedAt: new Date().toISOString() });

/** Sets a track to a value (kept between 0 and its maximum). */
export function setTrack(c: Character, sys: SystemEntry, id: string, value: number, reg?: ContentRegistry): Character {
  const t = trackStates(c, sys, reg).find((x) => x.id === id);
  if (!t) return c;
  return touch(c, { tracks: { ...c.sys.tracks, [id]: Math.max(0, Math.min(t.max, Math.round(value))) } });
}

export const adjustTrack = (c: Character, sys: SystemEntry, id: string, delta: number, reg?: ContentRegistry): Character => {
  const t = trackStates(c, sys, reg).find((x) => x.id === id);
  return t ? setTrack(c, sys, id, t.current + delta, reg) : c;
};

/** A rest: every track that comes back after it is refilled to its maximum. */
export function restSystem(c: Character, sys: SystemEntry, restId: string, reg?: ContentRegistry): Character {
  const tracks = { ...c.sys.tracks };
  for (const t of trackStates(c, sys, reg)) if (t.recharge === restId) tracks[t.id] = t.max;
  return touch(c, { tracks });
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
  const vars: Record<string, number> = { level: c.sys.level, ...fieldVars(c, sys) };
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
  const ranks = rankBudgetFor(c, sys);
  if (ranks > 0) {
    const spent = rankPointsSpent(c, sys);
    if (spent > ranks) out.push(t("You spent {spent} skill ranks but have {ranks}.", { spent, ranks }));
    else if (spent < ranks && sys.skills.length) out.push(`${ranks - spent} skill ranks left to spend.`);
  }
  return out;
}

// ---------- fields ----------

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
}

/** Every roll with its numbers worked out from this character (bonus, dice count, target), after effects. */
export function rollSpecs(c: Character, sys: SystemEntry, reg?: ContentRegistry): RollSpec[] {
  const m = systemModel(c, sys, reg);
  type Body = SystemEntry["rolls"][number];
  const resolve = (id: string, name: string, r: Omit<Body, "id" | "name">, vars: Record<string, number>): RollSpec => {
    const errors: string[] = [];
    const num = (formula: string | undefined, fallback = 0) => {
      if (!formula) return fallback;
      const x = evalFormula(formula, vars);
      if (!x.ok) errors.push(x.error);
      return x.ok ? x.value : fallback;
    };
    const delta = m.rollDelta[id] ?? 0;
    const bonus = num(r.bonus) + (r.mode === "pool" || r.mode === "under" ? 0 : delta);
    const pool = r.mode === "pool" && r.pool ? { count: Math.max(0, num(r.pool.count) + delta), die: r.pool.die, successAt: r.pool.successAt } : undefined;
    const target = r.mode === "under" ? num(r.target) + delta : undefined;
    const best = r.mode === "best" && r.best ? { count: num(r.best.count), die: r.best.die, keep: r.best.keep, zeroRule: r.best.zeroRule } : undefined;
    const sign = (n: number) => (n ? (n > 0 ? `+${n}` : String(n)) : "");
    const text =
      r.mode === "pool" && pool
        ? `${pool.count}d${pool.die}, ${pool.successAt}+ counts`
        : r.mode === "under"
          ? `${r.dice} ≤ ${target}`
          : r.mode === "best" && best
            ? `${best.count <= 0 && best.zeroRule ? 2 : best.count}d${best.die} ${best.count <= 0 && best.zeroRule ? "lowest" : best.keep}${sign(bonus)}`
            : `${r.dice}${sign(bonus)}`;
    return {
      id,
      name,
      mode: r.mode,
      dice: r.dice,
      bonus: r.mode === "pool" || r.mode === "under" ? 0 : bonus,
      ...(pool ? { pool } : {}),
      ...(target !== undefined ? { target } : {}),
      ...(best ? { best } : {}),
      askTarget: r.askTarget,
      explode: r.explode,
      advantage: r.advantage,
      outcomes: r.outcomes.map((o) => ({ ...o })),
      text,
      description: r.description,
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

// ---------- feature groups ----------

export interface GroupSlot {
  id: string;
  name: string;
  description: string;
  count: number;
  picked: string[];
  options: IndexedEntity<"feat">[];
}

export function groupSlots(c: Character, sys: SystemEntry, reg: ContentRegistry): GroupSlot[] {
  const { vars } = systemValues(c, sys, reg);
  const gains = gainsUpTo(c, sys);
  const feats = reg.all("feat");
  return sys.groups.map((g) => {
    const n = evalFormula(g.count, vars);
    const options = feats.filter((f) => g.categories.length === 0 || (f.category !== undefined && g.categories.includes(f.category)));
    return {
      id: g.id,
      name: g.name,
      description: g.description,
      count: (n.ok ? Math.max(0, n.value) : 0) + (gains.picks[g.id] ?? 0),
      picked: c.sys.picks.filter((p) => p.group === g.id).map((p) => p.ref),
      options,
    };
  });
}

export function pickFeature(c: Character, sys: SystemEntry, reg: ContentRegistry, group: string, ref: string): Character {
  const slot = groupSlots(c, sys, reg).find((g) => g.id === group);
  if (!slot) throw new Error("That group doesn't exist.");
  if (slot.picked.includes(ref)) return c;
  if (slot.picked.length >= slot.count) throw new Error(`${slot.name}: you already took ${slot.count}.`);
  if (!slot.options.some((o) => o.ref === ref)) throw new Error("That isn't one of the options.");
  return touch(c, { picks: [...c.sys.picks, { group, ref }] });
}

export const dropFeature = (c: Character, group: string, ref: string): Character => touch(c, { picks: c.sys.picks.filter((p) => !(p.group === group && p.ref === ref)) });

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

/** What using a feature costs this character right now, and whether they can pay. */
export function useInfo(c: Character, sys: SystemEntry, reg: ContentRegistry, ref: string): UseInfo | undefined {
  const use = reg.getKind(ref, "feat")?.systemUse;
  if (!use) return undefined;
  const m = systemModel(c, sys, reg);
  const tracks = trackStates(c, sys, reg);
  const costs: UseCost[] = use.costs.flatMap((k) => {
    const t = tracks.find((x) => x.id === k.track);
    const a = evalFormula(k.amount, m.vars);
    return t && a.ok ? [{ track: k.track, name: t.name, amount: Math.max(0, a.value), current: t.current, ...(k.label ? { label: k.label } : {}) }] : [];
  });
  const dc = use.dc ? evalFormula(use.dc, m.vars) : undefined;
  return { costs, affordable: costs.every((k) => k.current >= k.amount), ...(use.roll ? { roll: use.roll } : {}), ...(dc?.ok ? { dc: dc.value } : {}), note: use.note };
}

/** Pays the cost of using a feature. Throws when a track doesn't have enough. The caller rolls, if `roll` is set. */
export function payUse(c: Character, sys: SystemEntry, reg: ContentRegistry, ref: string): { character: Character; info: UseInfo } {
  const info = useInfo(c, sys, reg, ref);
  if (!info) throw new Error("That feature has nothing to use.");
  const short = info.costs.find((k) => k.current < k.amount);
  if (short) throw new Error(`Not enough ${short.name}: ${short.amount} needed, ${short.current} left.`);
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
    if (g.picked.length < g.count) out.push(`${g.name}: choose ${g.count - g.picked.length} more.`);
    if (g.picked.length > g.count) out.push(`${g.name}: you have ${g.picked.length - g.count} too many.`);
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

/** Problems with the system's own formulas and references, for authors: unknown names, cycles, syntax. */
export function checkSystem(
  sys: Pick<SystemEntry, "stats" | "derived" | "tracks" | "rolls" | "groups" | "skills"> &
    Partial<Pick<SystemEntry, "fields" | "sections" | "steps" | "combat" | "tableSummary" | "levels" | "statBudgetFormula" | "skillRanks" | "skillRoll">>,
): string[] {
  const out: string[] = [];
  const fields = sys.fields ?? [];
  const numericFields = fields.filter((f) => f.type === "number" || f.type === "counter" || f.type === "checkbox").map((f) => f.id);
  const choiceIndexes = fields.filter((f) => f.type === "choice").map((f) => `${f.id}_index`);
  const known = new Set<string>([
    "level",
    ...sys.stats.map((s) => s.id),
    ...sys.derived.map((d) => d.id),
    ...sys.skills.map((k) => `rank_${k.id}`),
    ...numericFields,
    ...choiceIndexes,
    ...sys.tracks.flatMap((t) => [t.id, `${t.id}_max`]),
  ]);
  const ids = [...sys.stats.map((s) => s.id), ...sys.derived.map((d) => d.id), ...sys.tracks.map((t) => t.id), ...fields.map((f) => f.id)];
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) out.push(`The id "${id}" is used twice.`);
  const test = (where: string, formula: string | undefined) => {
    if (!formula) return;
    const names = formulaNames(formula);
    for (const n of names) if (!known.has(n)) out.push(`${where}: @${n} isn't a stat, derived value, track, number field or skill rank.`);
    const r = evalFormula(formula, Object.fromEntries(names.map((n) => [n, 1])));
    if (!r.ok && !/unknown value/.test(r.error)) out.push(`${where}: ${r.error}.`);
  };
  for (const d of sys.derived) test(`Derived "${d.name}"`, d.formula);
  for (const t of sys.tracks) test(`Track "${t.name}"`, t.max);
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
    if (r.mode !== "pool" && r.mode !== "best" && !/\d*d\d+/i.test(r.dice)) out.push(`Roll "${r.name}": "${r.dice}" isn't dice like 2d6.`);
  }
  for (const g of sys.groups) test(`Group "${g.name}"`, g.count);
  test("Stat points", (sys as { statBudgetFormula?: string }).statBudgetFormula);
  test("Skill ranks budget", (sys as { skillRanks?: { budgetFormula?: string } }).skillRanks?.budgetFormula);
  const skillRoll = (sys as { skillRoll?: Omit<(typeof sys.rolls)[number], "id" | "name"> }).skillRoll;
  if (skillRoll) {
    const sk = known;
    const withSkill = new Set([...sk, "stat", "rank"]);
    for (const [where, f] of [
      ["bonus", skillRoll.bonus],
      ["dice count", skillRoll.best?.count ?? skillRoll.pool?.count],
      ["target", skillRoll.target],
    ] as const) {
      if (!f) continue;
      const names = formulaNames(f);
      for (const n of names) if (!withSkill.has(n)) out.push(`Skill roll ${where}: @${n} isn't a known value (@stat and @rank are the skill's).`);
      const r = evalFormula(f, Object.fromEntries(names.map((n) => [n, 1])));
      if (!r.ok && !/unknown value/.test(r.error)) out.push(`Skill roll ${where}: ${r.error}.`);
    }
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
  };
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
export function checkUse(where: string, use: SystemUse, sys: Parameters<typeof checkSystem>[0]): string[] {
  const out: string[] = [];
  const known = new Set<string>([
    "level",
    ...sys.stats.map((s) => s.id),
    ...sys.derived.map((d) => d.id),
    ...sys.skills.map((k) => `rank_${k.id}`),
    ...(sys.fields ?? []).flatMap((f) => (f.type === "choice" ? [f.id, `${f.id}_index`] : [f.id])),
    ...sys.tracks.flatMap((t) => [t.id, `${t.id}_max`]),
  ]);
  for (const k of use.costs) {
    if (!sys.tracks.some((t) => t.id === k.track)) out.push(`${where}: "${k.track}" isn't a track.`);
    const names = formulaNames(k.amount);
    for (const n of names) if (!known.has(n)) out.push(`${where}: @${n} isn't a known value.`);
    const r = evalFormula(k.amount, Object.fromEntries(names.map((n) => [n, 1])));
    if (!r.ok && !/unknown value/.test(r.error)) out.push(`${where}: ${r.error}.`);
  }
  if (use.roll && !sys.rolls.some((r) => r.id === use.roll) && !(sys.skillRoll && use.roll.startsWith("skill_") && sys.skills.some((k) => `skill_${k.id}` === use.roll)))
    out.push(`${where}: "${use.roll}" isn't a roll.`);
  if (use.dc) {
    const names = formulaNames(use.dc);
    for (const n of names) if (!known.has(n)) out.push(`${where}: @${n} isn't a known value.`);
  }
  return out;
}

/** Problems with effects on a feat, item or condition: a target that isn't in the system, a bad formula. */
export function checkEffects(where: string, effects: SystemEffect[], sys: Parameters<typeof checkSystem>[0]): string[] {
  const out: string[] = [];
  const targets: Record<string, Set<string>> = {
    stat: new Set(sys.stats.map((s) => s.id)),
    derived: new Set(sys.derived.map((d) => d.id)),
    track: new Set(sys.tracks.map((t) => t.id)),
    roll: new Set([...sys.rolls.map((r) => r.id), ...(sys.skillRoll ? sys.skills.map((k) => `skill_${k.id}`) : [])]),
    rank: new Set(sys.skills.map((k) => k.id)),
  };
  const known = new Set<string>([
    "level",
    ...sys.stats.map((s) => s.id),
    ...sys.derived.map((d) => d.id),
    ...sys.skills.map((k) => `rank_${k.id}`),
    ...(sys.fields ?? []).flatMap((f) => (f.type === "choice" ? [f.id, `${f.id}_index`] : [f.id])),
    ...sys.tracks.flatMap((t) => [t.id, `${t.id}_max`]),
  ]);
  for (const e of effects) {
    const [kind, id] = e.target.split(":");
    if (!targets[kind]?.has(id)) out.push(`${where}: ${e.target} isn't in the system.`);
    for (const f of [e.value, e.when]) {
      if (!f) continue;
      const names = formulaNames(f);
      for (const n of names) if (!known.has(n)) out.push(`${where}: @${n} isn't a known value.`);
      const r = evalFormula(f, Object.fromEntries(names.map((n) => [n, 1])));
      if (!r.ok && !/unknown value/.test(r.error)) out.push(`${where}: ${r.error}.`);
    }
  }
  return out;
}
