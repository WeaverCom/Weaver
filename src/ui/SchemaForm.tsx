/**
 * A form for any pack entry, built from the pack schema itself: text boxes for text, number fields for
 * numbers, drop-downs for lists of choices, chips for sets, "Add" buttons for lists, and pickers that
 * list what exists for references (a subclass's class, a background's feat, spells). When the schema
 * grows, the form grows with it. Shapes it can't draw (unusual unions) fall back to a small JSON box.
 */
import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronRight, Copy, Plus, Trash2 } from "lucide-react";
import { z } from "zod";
import { evalFormula, formulaNames } from "../core/formula";
import { Entity, type EntityKind } from "../core/schema";
import { formulaName, formulaProblems, knownNames, type SystemEntry } from "../core/system";
import type { ContentRegistry } from "../core/registry";
import { tr } from "@/i18n/rich";
import { Button, Chip, cx, Disclosure, inputClass, SelectBox } from "./kit";
import { CHOICE_TEXT, FIELD_TEXT, humanize } from "./fieldLabels";
import { msg, t } from "@/i18n";

/** The slice of JSON Schema the pack schema uses. */
export interface Node {
  type?: string;
  const?: unknown;
  enum?: unknown[];
  anyOf?: Node[];
  oneOf?: Node[];
  properties?: Record<string, Node>;
  required?: string[];
  items?: Node;
  additionalProperties?: Node | boolean;
  propertyNames?: Node;
  minimum?: number;
  maximum?: number;
  maxLength?: number;
  pattern?: string;
  minItems?: number;
  maxItems?: number;
  default?: unknown;
}

let cache: Node[] | undefined;
/** The schema of one kind of entry. */
export function schemaOf(kind: EntityKind): Node | undefined {
  cache ??= ((z.toJSONSchema(Entity, { io: "input" }) as unknown as { oneOf: Node[] }).oneOf ?? []) as Node[];
  return cache.find((n) => n.properties?.kind?.const === kind);
}

/** A starting value for a node: what "Add" inserts. */
export function defaultFor(n: Node): unknown {
  if (n.default !== undefined && n.type !== "object") return structuredClone(n.default);
  if (n.const !== undefined) return n.const;
  if (n.enum) return n.enum[0];
  if (n.anyOf?.length && n.anyOf.every((x) => x.const !== undefined)) return n.anyOf[0].const;
  if (n.anyOf?.length) return defaultFor(n.anyOf[0]);
  switch (n.type) {
    case "string":
      return "";
    case "integer":
    case "number":
      return n.minimum ?? 0;
    case "boolean":
      return false;
    case "array":
      return n.minItems ? Array.from({ length: n.minItems }, () => defaultFor(n.items ?? {})) : [];
    case "object": {
      const out: Record<string, unknown> = {};
      for (const key of n.required ?? []) if (n.properties?.[key]) out[key] = defaultFor(n.properties[key]);
      return out;
    }
  }
  return undefined;
}

const labelOf = (key: string) => {
  const entry = FIELD_TEXT[key];
  return entry ? t(entry[0]) : humanize(key);
};
const hintOf = (key: string) => (FIELD_TEXT[key]?.[1] ? t(FIELD_TEXT[key][1]!) : undefined);

/** Reference fields: which kind of entry they point to. */
const REF_KIND: Record<string, EntityKind> = { classRef: "class", classRefs: "class", listRef: "class", spellListRef: "class", featRef: "feat", spells: "spell" };
/** Long text fields. */
const LONG = new Set(["description", "higherLevel", "summary", "material", "prerequisite", "notes"]);
/** Fields tucked under "More options": rarely changed. */
const ADVANCED = new Set(["tags", "id", "kind"]);
const ABILITY_NAMES: Record<string, string> = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

/** The game system an entry belongs to: formulas are checked and worked out, and ids are picked from lists. */
export interface SystemCtx {
  sys: SystemEntry;
  /** The numbers of the character being tried, to show what a formula gives. */
  vars: Record<string, number>;
}

interface Ctx {
  registry?: ContentRegistry;
  system?: SystemCtx;
  /** Names only these formulas can read (@total after a roll). */
  extra?: string[];
  /** What kind of thing a list of ids points at depends on its neighbours (a widget's kind). */
  parent?: Record<string, unknown>;
}

/** Fields that hold a formula in a game system. */
const FORMULAS = new Set([
  "formula",
  "max",
  "count",
  "bonus",
  "amount",
  "value",
  "when",
  "dc",
  "target",
  "statBudgetFormula",
  "budgetFormula",
  "initiative",
  "systemRequires",
  "min",
  "startAt",
  "reset",
  "void",
]);

type Named = { id: string; name: string };
const asOptions = (list: readonly Named[]) => list.map((x) => ({ value: x.id, label: x.name }));
const rollOptions = (sys: SystemEntry) => [...asOptions(sys.rolls), ...(sys.skillRoll ? sys.skills.map((k) => ({ value: `skill_${k.id}`, label: k.name })) : [])];

/** What a field that names a part of the system can point to, in groups; undefined for any other field. */
function refGroups(name: string, node: Node, ctx: Ctx): { label: string; options: { value: string; label: string }[] }[] | undefined {
  const sys = ctx.system?.sys;
  if (!sys) return undefined;
  const one = (label: string, options: { value: string; label: string }[]) => [{ label, options }];
  switch (name) {
    case "stat":
      return one(t("Stats"), asOptions(sys.stats));
    case "recharge":
      return one(t("Rests"), asOptions(sys.rests));
    case "track":
      // A change can also move the goal a roll is made on, and give a condition.
      if (!ctx.parent || !("amount" in ctx.parent)) return one(t("Tracks"), asOptions(sys.tracks));
      return [
        { label: t("Tracks"), options: asOptions(sys.tracks) },
        {
          label: t("The goal it's made on"),
          options: sys.goals.length
            ? [
                { value: "goal", label: t("Progress") },
                { value: "goal_ticks", label: t("Progress, tick by tick") },
                { value: "goal_rank", label: t("How hard it is") },
                { value: "goal_flag", label: t("The yes or no") },
              ]
            : [],
        },
        { label: t("Conditions"), options: (ctx.registry?.all("condition") ?? []).filter((x) => x.packId === sys.packId).map((x) => ({ value: `on_${x.id.replace(/-/g, "_")}`, label: x.name })) },
      ].filter((g) => g.options.length);
    case "health":
    case "spill":
      return one(t("Tracks"), asOptions(sys.tracks));
    case "on":
      return one(t("Goals"), asOptions(sys.goals));
    case "first":
    case "defense":
      return one(t("Numbers"), asOptions(sys.derived));
    case "roll":
    case "initiativeRoll":
      return one(t("Rolls"), rollOptions(sys));
    case "target": {
      if (!node.pattern) return undefined;
      const to = (kind: string, label: string, options: { value: string; label: string }[]) => ({ label, options: options.map((o) => ({ value: `${kind}:${o.value}`, label: o.label })) });
      return [
        to("stat", t("Stats"), asOptions(sys.stats)),
        to("derived", t("Numbers"), asOptions(sys.derived)),
        to("track", t("Track maximums"), asOptions(sys.tracks)),
        to("roll", t("Rolls"), rollOptions(sys)),
        to("rank", t("Skill ranks"), asOptions(sys.skills)),
        to("pick", t("Picks in a choice"), asOptions(sys.groups)),
      ].filter((g) => g.options.length);
    }
  }
  return undefined;
}

/** What a list of ids can hold: depends on the part of the sheet, or the step, it belongs to. */
function idOptions(name: string, ctx: Ctx): { value: string; label: string }[] | undefined {
  const sys = ctx.system?.sys;
  if (!sys) return undefined;
  if (name === "tableSummary") return asOptions([...sys.stats, ...sys.derived, ...sys.tracks]);
  if (name === "next") return rollOptions(sys);
  if (name !== "ids") return undefined;
  const lists: Record<string, { value: string; label: string }[]> = {
    stats: asOptions(sys.stats),
    derived: asOptions(sys.derived),
    tracks: asOptions(sys.tracks),
    rolls: rollOptions(sys).filter((r) => !r.value.startsWith("skill_")),
    skills: asOptions(sys.skills),
    fields: asOptions(sys.fields),
    goals: asOptions(sys.goals),
    features: asOptions(sys.groups),
    group: asOptions(sys.groups),
  };
  return lists[String(ctx.parent?.kind)];
}

/** What only the class-based rules read, left out of a feature made for a game system (unless it has it already). */
const CLASS_RULES = new Set([
  "hpBonusPerLevel",
  "minLevel",
  "abilityMinimum",
  "abilityMinimumAny",
  "requiresFeature",
  "requiresSpellcasting",
  "abilityIncrease",
  "modifiers",
  "proficiencies",
  "grants",
  "grantedSpells",
  "masteries",
]);
const isEmpty = (v: unknown) => v === undefined || v === false || (Array.isArray(v) && !v.length);

/** Fields that mean nothing with the kind of thing chosen (a pool's settings on a plain roll). */
function irrelevant(key: string, value: Record<string, unknown>, ctx: Ctx): boolean {
  if (!ctx.system) return false;
  if (CLASS_RULES.has(key) && isEmpty(value[key])) return true;
  // A creature of the system still speaks; a feature has nothing to give languages to.
  if (key === "languages" && value.kind === "feat" && isEmpty(value[key])) return true;
  const mode = "outcomes" in value || "dice" in value ? value.mode : undefined;
  if (mode) {
    const onlyFor: Record<string, string[]> = {
      dice: ["sum", "under", "versus"],
      bonus: ["sum", "best", "versus"],
      versus: ["versus"],
      pool: ["pool"],
      best: ["best"],
      target: ["under"],
      explode: ["sum", "pool", "under"],
      advantage: ["sum", "under", "best"],
      askTarget: ["sum", "best"],
    };
    if (onlyFor[key]) return !onlyFor[key].includes(String(mode));
    if (mode === "action") return key === "advantage" || key === "outcomes";
  }
  if ("type" in value) {
    if (key === "options") return value.type !== "choice";
    if (key === "min" || key === "max") return value.type !== "number" && value.type !== "counter";
  }
  if (key === "ids") return !idOptions("ids", { ...ctx, parent: value });
  if (key === "text" && "kind" in value) return value.kind !== "text";
  return false;
}

/** What "Add" inserts, filled in enough to be valid: the first track there is, a formula that works. */
function starter(n: Node, name: string, ctx: Ctx): unknown {
  const v = defaultFor(n);
  if (!ctx.system) return v;
  if (n.type === "string" && v === "")
    return refGroups(name, n, ctx)?.[0]?.options[0]?.value ?? (FORMULAS.has(name) ? "1" : name === "label" || name === "name" ? t("New") : name === "statDice" ? "3d6" : "");
  if (n.type === "boolean") return true;
  // Opening a list is for adding to it: its first one is there already.
  if (n.type === "array" && n.items?.type === "object" && !n.items.properties?.id) return [starter(n.items, name, ctx)];
  if (n.type === "object" && n.properties) {
    const out = v as Record<string, unknown>;
    for (const k of n.required ?? []) if (n.properties[k] && out[k] === "") out[k] = starter(n.properties[k], k, ctx);
    if (n.properties.op) out.op = "add";
    return out;
  }
  return v;
}

/** An id for a name that formulas can use ("Hit points" → hit_points), not one of `taken`. */
export function formulaIdFor(name: string, taken: ReadonlySet<string>, fallback = "part"): string {
  const base =
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^[^a-z]+|_+$/g, "")
      .slice(0, 27) || fallback;
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}_${i}`;
  return id;
}

/** How a formula calls something from these lists. */
const CALLED: Record<string, string> = { stats: "@", derived: "@", tracks: "@", fields: "@", skills: "@rank_" };

const FORMULA_HELP: [string, string][] = [
  ["floor(@x / 2)", msg("half, rounded down")],
  ["max(1, @x)", msg("at least 1")],
  ["if(@x > 3, 2, 0)", msg("2 when it's above 3, else 0")],
  ["steps(@level, 3, 7, 12)", msg("grows by 1 at these levels")],
  ["choose(@level, 1, 2, 4)", msg("one value for each level")],
  ["mod(@x)", msg("modifier of a 1 to 20 score")],
];

/** A formula: checked and worked out as you write, with everything it can use a click away. */
function FormulaInput({ value, onChange, label, ctx }: { value: string; onChange: (v: string) => void; label: string; ctx: Ctx }) {
  const { sys, vars } = ctx.system!;
  const extra = ctx.extra ?? [];
  const input = useRef<HTMLInputElement>(null);
  const note = useId();
  const problems = formulaProblems(value, new Set([...knownNames(sys), ...extra]));
  const names = formulaNames(value);
  const result = !value.trim() || names.some((n) => extra.includes(n)) ? undefined : evalFormula(value, vars);
  const insert = (text: string) => {
    const el = input.current;
    const at = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? at;
    onChange(value.slice(0, at) + text + value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + text.length, at + text.length);
    });
  };
  const at = (prefix: string, list: readonly Named[]) => list.map((x) => ({ value: `${prefix}${x.id}`, label: x.name }));
  const feats = (ctx.registry?.all("feat") ?? []).filter((f) => f.packId === sys.packId);
  const groups = [
    { label: t("For this one"), options: extra.map((x) => ({ value: `@${x}`, label: `@${x}` })) },
    { label: t("Stats"), options: at("@", sys.stats) },
    { label: t("Numbers"), options: at("@", sys.derived) },
    {
      label: t("Tracks"),
      options: sys.tracks.flatMap((x) => [
        { value: `@${x.id}`, label: x.name },
        { value: `@${x.id}_max`, label: t("{name}, maximum", { name: x.name }) },
      ]),
    },
    { label: t("Skill ranks"), options: at("@rank_", sys.skills) },
    {
      label: t("Fields"),
      options: sys.fields.flatMap((f) => (f.type === "text" || f.type === "longtext" ? [] : [{ value: f.type === "choice" ? `@${f.id}_index` : `@${f.id}`, label: f.name }])),
    },
    { label: t("Has it (1 or 0)"), options: feats.map((f) => ({ value: `@${formulaName("has", f.id)}`, label: f.name })) },
    {
      label: t("Others"),
      options: [
        { value: "@level", label: t("Level") },
        { value: "@xp", label: t("Experience") },
        { value: "@items_count", label: t("Items carried") },
        { value: "@items_weight", label: t("Weight carried") },
      ],
    },
    { label: t("Ways to work it out"), options: FORMULA_HELP.map(([f, what]) => ({ value: f, label: `${f}: ${t(what)}` })) },
  ].filter((g) => g.options.length);
  return (
    <div className="flex max-w-xl flex-col gap-1">
      <div className="flex gap-1.5">
        <input
          ref={input}
          aria-label={label}
          aria-invalid={problems.length > 0}
          aria-describedby={note}
          className={cx(inputClass, "font-mono text-sm")}
          maxLength={200}
          spellCheck={false}
          autoCapitalize="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <SelectBox className="w-auto shrink-0" aria-label={t("Insert into {field}", { field: label })} placeholder={t("Insert…")} value="" onValueChange={(v) => v && insert(v)} groups={groups} />
      </div>
      <span id={note} className={cx("text-sm", problems.length ? "text-madder" : "text-ink-soft")}>
        {problems[0] ?? (result?.ok ? t("Now: {n}", { n: result.value }) : "")}
      </span>
    </div>
  );
}

const isConstUnion = (n: Node) => !!n.anyOf?.length && n.anyOf.every((x) => x.const !== undefined);
const choicesOf = (n: Node): unknown[] | undefined => n.enum ?? (isConstUnion(n) ? n.anyOf!.map((x) => x.const) : undefined);
const choiceLabel = (v: unknown, ctx?: Ctx) => (typeof v !== "string" ? String(v) : ABILITY_NAMES[v] ? t(ABILITY_NAMES[v]) : ctx?.system ? (CHOICE_TEXT[v] ? t(CHOICE_TEXT[v]) : humanize(v)) : v);

/** A picker listing the entries a reference can point to. */
function RefSelect({ kind, value, onChange, ctx, label }: { kind: EntityKind; value: string; onChange: (v: string) => void; ctx: Ctx; label: string }) {
  const options = useMemo(
    () =>
      ctx.registry
        ? ctx.registry
            .all(kind)
            .map((e) => ({ value: e.ref, label: `${e.name}, ${ctx.registry!.packName(e.packId)}` }))
            .sort((a, b) => a.label.localeCompare(b.label))
        : [],
    [ctx.registry, kind],
  );
  const known = options.some((o) => o.value === value);
  return (
    <SelectBox
      className="w-full max-w-md"
      aria-label={label}
      value={value}
      placeholder={t("Choose…")}
      onValueChange={onChange}
      options={[...(value && !known ? [{ value, label: value }] : []), ...options]}
    />
  );
}

function JsonBox({ value, onChange, label }: { value: unknown; onChange: (v: unknown) => void; label: string }) {
  const [text, setText] = useState(() => JSON.stringify(value ?? null, null, 1));
  const [bad, setBad] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <textarea
        aria-label={label}
        className={cx(inputClass, "font-mono text-sm", bad && "border-madder")}
        rows={Math.min(10, text.split("\n").length + 1)}
        spellCheck={false}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          try {
            onChange(JSON.parse(e.target.value));
            setBad(false);
          } catch {
            setBad(true);
          }
        }}
      />
      {bad && <span className="text-xs text-madder">{t("Not valid JSON yet. The last valid version is kept.")}</span>}
    </div>
  );
}

/** One field, drawn by its shape. */
export function FieldInput({ node, value, onChange, name, ctx, depth = 0 }: { node: Node; value: unknown; onChange: (v: unknown) => void; name: string; ctx: Ctx; depth?: number }): ReactNode {
  const label = labelOf(name);
  const choices = choicesOf(node);

  if (choices) {
    return (
      <SelectBox
        className="w-full max-w-xs"
        aria-label={label}
        value={String(value ?? "")}
        onValueChange={(v) => onChange(typeof choices[0] === "number" ? Number(v) : v)}
        options={choices.map((c) => ({ value: String(c), label: name === "statMethod" && c === "pool" ? t("Points to spend") : choiceLabel(c, ctx) }))}
      />
    );
  }
  if (node.type === "boolean") {
    return (
      <label className="flex items-center gap-2">
        <input type="checkbox" className="size-4" aria-label={label} checked={!!value} onChange={(e) => onChange(e.target.checked)} />
        <span className="text-sm text-ink-soft">{value ? t("Yes") : t("No")}</span>
      </label>
    );
  }
  if (node.type === "integer" || node.type === "number") {
    return (
      <input
        type="number"
        aria-label={label}
        className={cx(inputClass, "w-28")}
        min={node.minimum}
        max={node.maximum}
        value={typeof value === "number" ? value : ""}
        onChange={(e) => {
          if (e.target.value === "") return onChange(undefined);
          const n = node.type === "integer" ? Math.round(Number(e.target.value)) : Number(e.target.value);
          onChange(Math.min(node.maximum ?? Infinity, Math.max(node.minimum ?? -Infinity, n)));
        }}
      />
    );
  }
  if (node.type === "string") {
    const refs = refGroups(name, node, ctx);
    if (refs) {
      const now = String(value ?? "");
      const known = refs.some((g) => g.options.some((o) => o.value === now));
      return (
        <SelectBox
          className="w-full max-w-xs"
          aria-label={label}
          value={now}
          placeholder={t("Choose…")}
          onValueChange={onChange}
          groups={[...(now && !known ? [{ label: t("Not in the system"), options: [{ value: now, label: now }] }] : []), ...refs]}
        />
      );
    }
    if (ctx.system && FORMULAS.has(name)) return <FormulaInput value={String(value ?? "")} onChange={onChange} label={label} ctx={ctx} />;
    const kind = REF_KIND[name];
    if (kind) return <RefSelect kind={kind} value={String(value ?? "")} onChange={onChange} ctx={ctx} label={label} />;
    if (LONG.has(name) || (node.maxLength ?? 0) >= 1000) {
      return (
        <textarea
          aria-label={label}
          className={cx(inputClass, "font-serif")}
          rows={ctx.system && depth > 0 ? 2 : name === "description" ? 6 : 3}
          value={String(value ?? "")}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    }
    return <input aria-label={label} className={cx(inputClass, "max-w-xl")} maxLength={node.maxLength} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
  }
  if (node.type === "array") return <ArrayInput node={node} value={Array.isArray(value) ? value : []} onChange={onChange} name={name} ctx={ctx} depth={depth} />;
  if (node.type === "object" && node.properties) return <ObjectInput node={node} value={(value as Record<string, unknown>) ?? {}} onChange={onChange} ctx={ctx} depth={depth + 1} />;
  if (node.type === "object" && node.additionalProperties && typeof node.additionalProperties === "object") {
    return <RecordInput node={node} value={(value as Record<string, unknown>) ?? {}} onChange={onChange} name={name} ctx={ctx} depth={depth} />;
  }
  return <JsonBox value={value} onChange={onChange} label={label} />;
}

/** Lists: chips for a fixed set, one box per item for text, cards for groups, a grid for "by level" numbers. */
function ArrayInput({ node, value, onChange, name, ctx, depth }: { node: Node; value: unknown[]; onChange: (v: unknown) => void; name: string; ctx: Ctx; depth: number }) {
  const item = node.items ?? {};
  const itemChoices = choicesOf(item);
  const refKind = REF_KIND[name];
  const label = labelOf(name);
  const picks = idOptions(name, ctx);
  const named = !!ctx.system && !!item.properties?.id;
  const [open, setOpen] = useState<unknown>(null);
  const [newName, setNewName] = useState("");

  // Which parts of the system: chips with their names.
  if (picks) {
    const gone = value.filter((v) => !picks.some((p) => p.value === v)).map((v) => ({ value: String(v), label: String(v) }));
    return (
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
        {[...picks, ...gone].map((p) => {
          const on = value.includes(p.value);
          return (
            <Chip key={p.value} on={on} disabled={!on && !!node.maxItems && value.length >= node.maxItems} onClick={() => onChange(on ? value.filter((x) => x !== p.value) : [...value, p.value])}>
              {p.label}
            </Chip>
          );
        })}
      </div>
    );
  }

  // A set of choices (abilities, damage types, components): chips.
  if (itemChoices) {
    return (
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
        {itemChoices.map((c) => {
          const on = value.includes(c);
          return (
            <Chip key={String(c)} on={on} onClick={() => onChange(on ? value.filter((x) => x !== c) : [...value, c])}>
              {choiceLabel(c, ctx)}
            </Chip>
          );
        })}
      </div>
    );
  }
  // Twenty numbers: one per level.
  if ((item.type === "integer" || item.type === "number") && node.minItems === 20 && node.maxItems === 20) {
    const cells = Array.from({ length: 20 }, (_, i) => (typeof value[i] === "number" ? (value[i] as number) : 0));
    return (
      <div className="grid grid-cols-5 gap-x-2 gap-y-1 sm:grid-cols-10" role="group" aria-label={label}>
        {cells.map((n, i) => (
          <label key={i} className="flex flex-col text-center text-xs text-ink-soft">
            {i + 1}
            <input
              type="number"
              aria-label={`${label}, ${t("level {n}", { n: i + 1 })}`}
              className={cx(inputClass, "w-full px-1 text-center")}
              min={item.minimum}
              max={item.maximum}
              value={n}
              onChange={(e) => onChange(cells.map((c, j) => (j === i ? Math.min(item.maximum ?? Infinity, Math.max(item.minimum ?? -Infinity, Math.round(Number(e.target.value) || 0))) : c)))}
            />
          </label>
        ))}
      </div>
    );
  }
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const canAdd = !node.maxItems || value.length < node.maxItems;
  const canRemove = !node.minItems || value.length > node.minItems;
  if (named) {
    const rows = value as Record<string, unknown>[];
    const taken = () => {
      const sys = ctx.system!.sys;
      const shared = ["stats", "derived", "tracks", "fields"].includes(name) ? [...sys.stats, ...sys.derived, ...sys.tracks, ...sys.fields].map((x) => x.id) : [];
      return new Set([...shared, ...rows.map((x) => String(x.id))]);
    };
    const add = () => {
      const byName = !!item.properties!.name;
      const id = formulaIdFor(byName ? newName : name, taken(), name.replace(/s$/, "").toLowerCase());
      const made = { ...(starter(item, name, ctx) as Record<string, unknown>), id, ...(byName ? { name: newName.trim() || label } : {}), ...(name === "groups" ? { categories: [id] } : {}) };
      onChange([...rows, made]);
      setOpen(id);
      setNewName("");
    };
    return (
      <div className="flex flex-col gap-2">
        {rows.map((v, i) => {
          const isOpen = open === v.id;
          const title = String(v.name ?? v.title ?? (v.kind ? choiceLabel(v.kind, ctx) : v.id));
          const brief = [v.formula, v.max, v.count].find((x) => typeof x === "string") ?? (v.mode === "action" ? undefined : v.dice);
          const called = CALLED[name] && v.type !== "text" && v.type !== "longtext" ? `${CALLED[name]}${v.id}${v.type === "choice" ? "_index" : ""}` : undefined;
          return (
            <div key={String(v.id)} className="rounded-lg border border-line bg-surface">
              <div className="flex items-center gap-1 pr-1">
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : v.id)} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-left">
                  <ChevronRight aria-hidden className={cx("size-4 shrink-0 text-ink-soft transition-transform", isOpen && "rotate-90")} />
                  <span className="min-w-0 truncate font-medium">{title}</span>
                  {!isOpen && !!brief && <span className="min-w-0 truncate font-mono text-xs text-ink-soft">{String(brief)}</span>}
                </button>
                <Button size="sm" variant="quiet" className="max-sm:hidden" aria-label={t("Move up")} disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp />
                </Button>
                <Button size="sm" variant="quiet" className="max-sm:hidden" aria-label={t("Move down")} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown />
                </Button>
                <Button
                  size="sm"
                  variant="quiet"
                  aria-label={t("Copy {name}", { name: title })}
                  disabled={!canAdd}
                  onClick={() => {
                    const id = formulaIdFor(String(v.id), taken());
                    onChange([...rows.slice(0, i + 1), { ...structuredClone(v), id }, ...rows.slice(i + 1)]);
                    setOpen(id);
                  }}
                >
                  <Copy />
                </Button>
                <Button size="sm" variant="quiet" aria-label={t("Remove {name}", { name: title })} onClick={() => onChange(rows.filter((_, j) => j !== i))}>
                  <Trash2 />
                </Button>
              </div>
              {isOpen && (
                <div className="border-t border-line p-3">
                  {called && <p className="mb-2 text-sm text-ink-soft">{tr("In formulas: {name}", { name: <code className="rounded bg-sunken px-1.5 py-0.5">{called}</code> })}</p>}
                  <FieldInput node={item} value={v} name={name} ctx={ctx} depth={depth + 1} onChange={(nv) => onChange(rows.map((x, j) => (j === i ? nv : x)))} />
                </div>
              )}
            </div>
          );
        })}
        {canAdd && (
          <form
            className="flex max-w-md gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            {item.properties!.name && (
              <input
                className={inputClass}
                maxLength={60}
                aria-label={t("Name of the new one: {what}", { what: label })}
                placeholder={t("Name")}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            )}
            <Button type="submit" disabled={!!item.properties!.name && !newName.trim()}>
              <Plus /> {t("Add")}
            </Button>
          </form>
        )}
      </div>
    );
  }
  const simple = item.type === "string" || item.type === "integer" || item.type === "number";
  return (
    <div className="flex flex-col gap-2">
      {value.map((v, i) => {
        const title = typeof v === "object" && v ? String((v as Record<string, unknown>).name ?? (v as Record<string, unknown>).label ?? "") : "";
        const controls = (
          <span className="flex shrink-0 items-center">
            <Button size="sm" variant="quiet" aria-label={t("Move up")} disabled={i === 0} onClick={() => move(i, -1)}>
              <ArrowUp />
            </Button>
            <Button size="sm" variant="quiet" aria-label={t("Move down")} disabled={i === value.length - 1} onClick={() => move(i, 1)}>
              <ArrowDown />
            </Button>
            <Button size="sm" variant="quiet" aria-label={t("Remove")} disabled={!canRemove} onClick={() => onChange(value.filter((_, j) => j !== i))}>
              <Trash2 />
            </Button>
          </span>
        );
        return simple ? (
          <div key={i} className="flex items-center gap-1">
            <div className="min-w-0 flex-1">
              <FieldInput node={item} value={v} name={name} ctx={ctx} depth={depth + 1} onChange={(nv) => onChange(value.map((x, j) => (j === i ? nv : x)))} />
            </div>
            {controls}
          </div>
        ) : (
          <div key={i} className="rounded-lg border border-line bg-surface">
            <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-1.5">
              <span className="min-w-0 truncate font-medium">{title || `${label} ${i + 1}`}</span>
              {controls}
            </div>
            <div className="p-3">
              <FieldInput node={item} value={v} name={name} ctx={ctx} depth={depth + 1} onChange={(nv) => onChange(value.map((x, j) => (j === i ? nv : x)))} />
            </div>
          </div>
        );
      })}
      {refKind && ctx.registry ? (
        <RefSelect kind={refKind} value="" label={t("Add {thing}", { thing: label.toLowerCase() })} ctx={ctx} onChange={(v) => v && !value.includes(v) && onChange([...value, v])} />
      ) : (
        canAdd && (
          <div>
            <Button size="sm" onClick={() => onChange([...value, starter(item, name, ctx)])}>
              <Plus /> {t("Add")}
            </Button>
          </div>
        )
      )}
    </div>
  );
}

/** Keys with values (minimum scores by ability, speeds by kind). */
function RecordInput({ node, value, onChange, name, ctx, depth }: { node: Node; value: Record<string, unknown>; onChange: (v: unknown) => void; name: string; ctx: Ctx; depth: number }) {
  const valueNode = node.additionalProperties as Node;
  const groups = name === "picks" ? ctx.system?.sys.groups : undefined;
  const keyChoices = groups ? groups.map((g) => g.id) : node.propertyNames ? choicesOf(node.propertyNames) : undefined;
  const keyLabel = (k: string) => groups?.find((g) => g.id === k)?.name ?? choiceLabel(k, ctx);
  const free = keyChoices?.map(String).filter((k) => !(k in value));
  const [newKey, setNewKey] = useState("");
  const label = labelOf(name);
  return (
    <div className="flex flex-col gap-1.5">
      {Object.entries(value).map(([k, v]) => (
        <div key={k} className="flex flex-wrap items-center gap-2">
          <span className="w-28 text-sm font-medium">{keyLabel(k)}</span>
          <div className="min-w-0 flex-1">
            <FieldInput node={valueNode} value={v} name={k} ctx={ctx} depth={depth + 1} onChange={(nv) => onChange({ ...value, [k]: nv })} />
          </div>
          <Button
            size="sm"
            variant="quiet"
            aria-label={t("Remove")}
            onClick={() => {
              const { [k]: _gone, ...rest } = value;
              void _gone;
              onChange(rest);
            }}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        {free ? (
          free.length > 0 && (
            <SelectBox
              size="sm"
              className="w-auto"
              aria-label={t("Add {thing}", { thing: label.toLowerCase() })}
              placeholder={t("Add…")}
              value=""
              onValueChange={(k) => k && onChange({ ...value, [k]: defaultFor(valueNode) })}
              options={free.map((k) => ({ value: k, label: keyLabel(k) }))}
            />
          )
        ) : (
          <>
            <input className={cx(inputClass, "w-36")} aria-label={t("Name")} placeholder={t("Name")} value={newKey} onChange={(e) => setNewKey(e.target.value)} />
            <Button
              size="sm"
              disabled={!newKey.trim() || newKey.trim() in value}
              onClick={() => {
                onChange({ ...value, [newKey.trim()]: defaultFor(valueNode) });
                setNewKey("");
              }}
            >
              <Plus /> {t("Add")}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** A group of named fields. Optional fields appear once added. */
function ObjectInput({
  node,
  value,
  onChange,
  ctx,
  depth,
  topLevel,
  only,
}: {
  node: Node;
  value: Record<string, unknown>;
  onChange: (v: unknown) => void;
  ctx: Ctx;
  depth: number;
  topLevel?: boolean;
  /** Only these fields, in this order. */
  only?: readonly string[];
}) {
  /** Fields opened from "Add" that still hold their default. */
  const [opened, setOpened] = useState<string[]>([]);
  const props = node.properties ?? {};
  const required = new Set(node.required ?? []);
  const priority = ["name", "summary", "description"];
  // An id is made from the name when something is added, and never changes: formulas use it.
  const keys = Object.keys(props).filter((k) => (topLevel ? !ADVANCED.has(k) : !(ctx.system && k === "id")) && !irrelevant(k, value, ctx));
  const sorted = only
    ? only.filter((k) => props[k])
    : [...keys].sort((a, b) => {
        const pa = priority.indexOf(a);
        const pb = priority.indexOf(b);
        if (pa >= 0 || pb >= 0) return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb);
        return Number(required.has(b) && !props[b].default) - Number(required.has(a) && !props[a].default);
      });
  const set = (k: string, v: unknown) => {
    const next = { ...value };
    if (v === undefined) delete next[k];
    else next[k] = v;
    // A new kind of roll needs its own settings.
    if (ctx.system && k === "mode")
      for (const need of ["pool", "best", "target", "versus"]) if (props[need] && next[need] === undefined && !irrelevant(need, next, ctx)) next[need] = starter(props[need], need, ctx);
    onChange(next);
  };
  /** In a game system, what still holds its default waits under "Add", so each part shows only what matters to it. */
  const untouched = (k: string) =>
    !!ctx.system &&
    (props[k].type === "boolean" || props[k].type === "array" || LONG.has(k)) &&
    !(only && props[k].type !== "boolean") &&
    k !== "widgets" &&
    k !== "ids" &&
    !opened.includes(k) &&
    JSON.stringify(value[k]) === JSON.stringify(props[k].default);
  const present = (k: string) => (value[k] !== undefined && !untouched(k)) || (!!only && props[k].default !== undefined && !untouched(k));
  // Always shown: required fields with no default, and anything that has a value.
  const shown = sorted.filter((k) => present(k) || (required.has(k) && props[k].default === undefined));
  const missing = sorted.filter((k) => !shown.includes(k));
  // A roll made on a goal also reads that goal.
  const extra = "mode" in value && value.on ? [...(ctx.extra ?? []), "goal_boxes", "goal_ticks", "goal_rank", "goal_flag"] : ctx.extra;
  const childCtx = (k: string): Ctx => ({
    ...ctx,
    parent: value,
    extra: k === "skillRoll" ? ["stat", "rank"] : k === "changes" ? [...(extra ?? []), "total", "success"] : extra,
  });
  const row = (k: string, compact: boolean) => {
    const child = props[k];
    const group = child.type === "array" || (child.type === "object" && !!child.properties) || child.type === "object";
    // A tab with a single part says what it is itself.
    const hint = topLevel && only?.length === 1 ? undefined : hintOf(k);
    return (
      <div key={k} className={cx("flex flex-col gap-1", !compact && "")}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium">{labelOf(k)}</span>
          {!required.has(k) && present(k) && !(only && props[k].default !== undefined) && (
            <button
              type="button"
              className="text-xs text-ink-soft hover:text-madder"
              onClick={() => {
                setOpened(opened.filter((x) => x !== k));
                set(k, undefined);
              }}
            >
              {t("Remove this")}
            </button>
          )}
        </div>
        {hint && <span className="text-sm text-ink-soft">{hint}</span>}
        <div className={cx(group && depth > 0 && "rounded-md bg-sunken/40 p-2")}>
          <FieldInput node={child} value={value[k]} name={k} ctx={childCtx(k)} depth={depth} onChange={(v) => set(k, v)} />
        </div>
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-3">
      {shown.map((k) => row(k, false))}
      {missing.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-dashed border-line pt-2">
          <span className="text-xs text-ink-soft">{t("Add:")}</span>
          {missing.map((k) => (
            <Button
              key={k}
              size="sm"
              variant="quiet"
              onClick={() => {
                setOpened([...opened, k]);
                set(k, starter(props[k], k, ctx) ?? {});
              }}
            >
              <Plus /> {labelOf(k)}
            </Button>
          ))}
        </div>
      )}
      {topLevel && !only && (
        <Disclosure summary={<span className="text-sm text-ink-soft">{t("More options")}</span>}>
          <div className="flex flex-col gap-3">
            {["tags"].filter((k) => props[k]).map((k) => row(k, true))}
            {props.id && (
              <div className="flex flex-col gap-1">
                <span className="text-sm font-medium">{labelOf("id")}</span>
                <span className="text-sm text-ink-soft">{hintOf("id")}</span>
                <code className="w-fit rounded bg-sunken px-2 py-1 text-sm">{String(value.id ?? "")}</code>
              </div>
            )}
          </div>
        </Disclosure>
      )}
    </div>
  );
}

/** The whole entry as a form. `registry` lets references show real names. */
export function EntryForm({
  kind,
  value,
  onChange,
  registry,
  system,
  only,
}: {
  kind: EntityKind;
  value: Record<string, unknown>;
  onChange: (v: Record<string, unknown>) => void;
  registry?: ContentRegistry;
  /** The game system it belongs to, for formulas and lists of its parts. */
  system?: SystemCtx;
  /** Only these fields, in this order. */
  only?: readonly string[];
}) {
  const node = useMemo(() => schemaOf(kind), [kind]);
  if (!node) return <p className="text-sm text-ink-soft">{t("This kind of entry has no form yet. Use the JSON view.")}</p>;
  return <ObjectInput node={node} value={value} onChange={(v) => onChange(v as Record<string, unknown>)} ctx={{ registry, system }} depth={0} topLevel only={only} />;
}
