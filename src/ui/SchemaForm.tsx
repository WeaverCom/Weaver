/**
 * A form for any pack entry, built from the pack schema itself: text boxes for text, number fields for
 * numbers, drop-downs for lists of choices, chips for sets, "Add" buttons for lists, and pickers that
 * list what exists for references (a subclass's class, a background's feat, spells). When the schema
 * grows, the form grows with it. Shapes it can't draw (unusual unions) fall back to a small JSON box.
 */
import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { z } from "zod";
import { Entity, type EntityKind } from "../core/schema";
import type { ContentRegistry } from "../core/registry";
import { Button, Chip, cx, Disclosure, inputClass, SelectBox } from "./kit";
import { FIELD_TEXT, humanize } from "./fieldLabels";
import { t } from "@/i18n";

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

interface Ctx {
  registry?: ContentRegistry;
}

const isConstUnion = (n: Node) => !!n.anyOf?.length && n.anyOf.every((x) => x.const !== undefined);
const choicesOf = (n: Node): unknown[] | undefined => n.enum ?? (isConstUnion(n) ? n.anyOf!.map((x) => x.const) : undefined);
const choiceLabel = (v: unknown) => (typeof v === "string" && ABILITY_NAMES[v] ? t(ABILITY_NAMES[v]) : String(v));

/** A picker listing the entries a reference can point to. */
function RefSelect({ kind, value, onChange, ctx, label }: { kind: EntityKind; value: string; onChange: (v: string) => void; ctx: Ctx; label: string }) {
  const options = useMemo(
    () =>
      ctx.registry
        ? ctx.registry
            .all(kind)
            .map((e) => ({ value: e.ref, label: `${e.name} · ${ctx.registry!.packName(e.packId)}` }))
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
        options={choices.map((c) => ({ value: String(c), label: choiceLabel(c) }))}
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
    const kind = REF_KIND[name];
    if (kind) return <RefSelect kind={kind} value={String(value ?? "")} onChange={onChange} ctx={ctx} label={label} />;
    if (LONG.has(name) || (node.maxLength ?? 0) >= 1000) {
      return <textarea aria-label={label} className={cx(inputClass, "font-serif")} rows={name === "description" ? 6 : 3} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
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

  // A set of choices (abilities, damage types, components): chips.
  if (itemChoices) {
    return (
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
        {itemChoices.map((c) => {
          const on = value.includes(c);
          return (
            <Chip key={String(c)} on={on} onClick={() => onChange(on ? value.filter((x) => x !== c) : [...value, c])}>
              {choiceLabel(c)}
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
  const simple = item.type === "string" || item.type === "integer" || item.type === "number";
  return (
    <div className="flex flex-col gap-2">
      {value.map((v, i) => {
        const title = typeof v === "object" && v ? String((v as Record<string, unknown>).name ?? (v as Record<string, unknown>).label ?? "") : "";
        const controls = (
          // biome-ignore lint/correctness/useJsxKeyInIterable: rendered once inside the keyed row below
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
            <Button size="sm" onClick={() => onChange([...value, defaultFor(item)])}>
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
  const keyChoices = node.propertyNames ? choicesOf(node.propertyNames) : undefined;
  const free = keyChoices?.map(String).filter((k) => !(k in value));
  const [newKey, setNewKey] = useState("");
  const label = labelOf(name);
  return (
    <div className="flex flex-col gap-1.5">
      {Object.entries(value).map(([k, v]) => (
        <div key={k} className="flex flex-wrap items-center gap-2">
          <span className="w-28 text-sm font-medium">{choiceLabel(k)}</span>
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
              options={free.map((k) => ({ value: k, label: choiceLabel(k) }))}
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
function ObjectInput({ node, value, onChange, ctx, depth, topLevel }: { node: Node; value: Record<string, unknown>; onChange: (v: unknown) => void; ctx: Ctx; depth: number; topLevel?: boolean }) {
  const props = node.properties ?? {};
  const required = new Set(node.required ?? []);
  const priority = ["name", "summary", "description"];
  const keys = Object.keys(props).filter((k) => !ADVANCED.has(k) || !topLevel);
  const sorted = [...keys].sort((a, b) => {
    const pa = priority.indexOf(a);
    const pb = priority.indexOf(b);
    if (pa >= 0 || pb >= 0) return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb);
    return Number(required.has(b) && !props[b].default) - Number(required.has(a) && !props[a].default);
  });
  const set = (k: string, v: unknown) => {
    const next = { ...value };
    if (v === undefined) delete next[k];
    else next[k] = v;
    onChange(next);
  };
  const present = (k: string) => value[k] !== undefined;
  // Always shown: required fields with no default, and anything that has a value.
  const shown = sorted.filter((k) => present(k) || (required.has(k) && props[k].default === undefined));
  const missing = sorted.filter((k) => !shown.includes(k));
  const row = (k: string, compact: boolean) => {
    const child = props[k];
    const group = child.type === "array" || (child.type === "object" && !!child.properties) || child.type === "object";
    const hint = hintOf(k);
    return (
      <div key={k} className={cx("flex flex-col gap-1", !compact && "")}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium">{labelOf(k)}</span>
          {!required.has(k) && present(k) && (
            <button type="button" className="text-xs text-ink-soft hover:text-madder" onClick={() => set(k, undefined)}>
              {t("Remove this")}
            </button>
          )}
        </div>
        {hint && <span className="text-sm text-ink-soft">{hint}</span>}
        <div className={cx(group && depth > 0 && "rounded-md bg-sunken/40 p-2")}>
          <FieldInput node={child} value={value[k]} name={k} ctx={ctx} depth={depth} onChange={(v) => set(k, v)} />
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
            <Button key={k} size="sm" variant="quiet" onClick={() => set(k, defaultFor(props[k]) ?? {})}>
              <Plus /> {labelOf(k)}
            </Button>
          ))}
        </div>
      )}
      {topLevel && (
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
export function EntryForm({ kind, value, onChange, registry }: { kind: EntityKind; value: Record<string, unknown>; onChange: (v: Record<string, unknown>) => void; registry?: ContentRegistry }) {
  const node = useMemo(() => schemaOf(kind), [kind]);
  if (!node) return <p className="text-sm text-ink-soft">{t("This kind of entry has no form yet. Use the JSON view.")}</p>;
  return <ObjectInput node={node} value={value} onChange={(v) => onChange(v as Record<string, unknown>)} ctx={{ registry }} depth={0} topLevel />;
}
