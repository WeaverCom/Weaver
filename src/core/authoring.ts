/**
 * Pack authoring: starter templates for every kind, and a validator that checks a pack the way
 * the app will use it (schema, dependencies, references against the user's other packs) plus
 * quality hints. Works for any kind in the schema; the UI edits entries as JSON with live checks.
 */
import { checkAdventure } from "./adventure";
import { tableGaps } from "./tables";
import { checkEffects, checkSystem, checkUse } from "./system";
import { ContentRegistry, pointsInto, RegistryError } from "./registry";
import { isPrivatePack } from "./importPack";
import { Entity, Pack, SCHEMA_VERSION, type EntityKind, type EntityInput, type PackManifest } from "./schema";
import { authoringFor, DEFAULT_RULESET, packFitsRuleset, rulesetDef, type Authoring, type AuthoringSource } from "./rulesets";
import { backgroundGivesNothing } from "./character";
import { t } from "../i18n";

export const KIND_LABELS: Record<EntityKind, string> = {
  class: "Class",
  subclass: "Subclass",
  species: "Species",
  background: "Background",
  feat: "Feat",
  "optional-feature": "Class option",
  system: "Game system",
  spell: "Spell",
  item: "Item",
  condition: "Condition",
  language: "Language",
  creature: "Creature",
  rule: "Rule",
  table: "Random table",
  lore: "Lore",
  adventure: "Adventure",
};

/** A minimal valid entry of each kind to start from. */
export function template(kind: EntityKind, id: string, opts: { classRef?: string; ruleset?: string; system?: Extract<Entity, { kind: "system" }> } = {}): EntityInput {
  const base = { id, name: `New ${KIND_LABELS[kind].toLowerCase()}`, description: "", tags: [] };
  switch (kind) {
    case "class":
      return { ...base, kind, hitDie: 8, primaryAbilities: ["str"], savingThrows: ["str", "con"], subclassLevel: 3, features: [{ level: 1, name: "Feature", description: "" }] };
    case "subclass":
      return { ...base, kind, classRef: opts.classRef ?? "srd-5-2:fighter", features: [{ level: 3, name: "Feature", description: "" }], playstyle: { roles: [], themes: [] } };
    case "species":
      // 2014 rules: the species gives the ability score increases.
      return {
        ...base,
        kind,
        size: ["medium"],
        speed: 30,
        traits: [{ name: "Trait", description: "" }],
        ...(opts.ruleset && rulesetDef(opts.ruleset).abilityIncreases === "species" ? { abilityBonuses: { fixed: { str: 2 }, choose: { count: 1, amount: 1, from: ["dex", "con", "wis"] } } } : {}),
      };
    case "background":
      // 2024 rules: the background gives the ability score increases; 2014: a special feature instead.
      return {
        ...base,
        kind,
        skillProficiencies: [],
        ...(opts.ruleset && rulesetDef(opts.ruleset).abilityIncreases === "species"
          ? { abilityOptions: [], features: [{ name: "Feature", description: "" }] }
          : { abilityOptions: ["str", "dex", "con"] }),
      };
    case "feat":
      // In a game system, features belong to one of its groups: start in the first group's category.
      return { ...base, kind, category: opts.system?.groups[0]?.categories?.[0] ?? "general" };
    case "optional-feature":
      return { ...base, kind, featureTypes: ["EI"] };
    case "spell":
      return { ...base, kind, level: 1, school: "Evocation", classRefs: [], castingTime: "1 action", range: "60 feet", components: ["V", "S"], duration: "Instantaneous" };
    case "item":
      return { ...base, kind, itemType: "Wondrous item", rarity: "uncommon", magic: true };
    case "condition":
      return { ...base, kind };
    case "language":
      return { ...base, kind, category: "standard" };
    case "rule":
      return { ...base, kind, category: "glossary" };
    case "table":
      return { ...base, kind, category: "loot", rows: [{ text: "First result" }, { text: "Second result", weight: 2 }] };
    case "lore":
      return { ...base, kind, target: opts.classRef ?? "srd-5-2:fighter" };
    case "adventure":
      return { ...base, kind, campaign: {} };
    case "system":
      return {
        ...base,
        kind,
        statMethod: "pool",
        statBudget: 6,
        stats: [
          { id: "might", name: "Might", description: "", min: 0, max: 5, default: 0 },
          { id: "wits", name: "Wits", description: "", min: 0, max: 5, default: 0 },
        ],
        tracks: [{ id: "health", name: "Health", max: "6 + @might", start: "full", style: "number", description: "" }],
        rolls: [{ id: "might_check", name: "Might check", dice: "2d6", bonus: "@might", description: "" }],
        uses: ["inventory", "story"],
      };
    case "creature":
      return {
        ...base,
        id: id.startsWith("creature-") ? id : `creature-${id}`,
        kind,
        size: ["medium"],
        creatureType: "Beast",
        ac: 12,
        hp: { average: 11, formula: "2d8 + 2" },
        speed: { walk: 30 },
        abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
        cr: "1/4",
      };
  }
}

/** The game system a ruleset's packs define, if any. */
export function systemOf(ruleset: string, packs: Pack[]): Extract<Entity, { kind: "system" }> | undefined {
  for (const p of packs) {
    if (!packFitsRuleset(p.manifest, ruleset)) continue;
    const sys = p.content.find((e) => e.kind === "system");
    if (sys && sys.kind === "system") return sys;
  }
  return undefined;
}

/** What may go into an expansion of this ruleset, given the packs that exist for it (include the one being edited). */
export function authoringOf(ruleset: string, packs: Pack[]): Authoring & { source: AuthoringSource; system?: Extract<Entity, { kind: "system" }> } {
  const system = systemOf(ruleset, packs);
  return {
    ...authoringFor(
      ruleset,
      !!system,
      packs.map((p) => p.manifest),
    ),
    system,
  };
}

/** A new pack for a ruleset; it builds on that ruleset's bundled core pack when there is one. */
export function newManifest(id: string, name: string, ruleset: string = DEFAULT_RULESET): PackManifest {
  const core = rulesetDef(ruleset).corePackId;
  return {
    schemaVersion: SCHEMA_VERSION,
    id,
    name,
    version: "0.1.0",
    description: "",
    authors: [],
    license: "CC-BY-4.0",
    ruleset,
    compatibleWith: [],
    dependencies: core ? { [core]: "1.0.0" } : {},
  };
}

/**
 * The packs a pack builds on after its rules change from one core pack to another: the new core takes the old
 * one's place. The old one stays while entries still point into it, so the checks can say so.
 */
export function rebase(pack: Pick<Pack, "content" | "manifest">, fromCore: string | undefined, toCore: string | undefined): PackManifest["dependencies"] {
  const deps = { ...pack.manifest.dependencies };
  // Not built on the old core: left that way on purpose.
  if (fromCore === toCore || (fromCore && !(fromCore in deps))) return deps;
  if (fromCore && !pointsInto(pack, fromCore)) delete deps[fromCore];
  if (toCore && toCore !== pack.manifest.id) deps[toCore] ??= "1.0.0";
  return deps;
}

export interface ValidationReport {
  errors: string[];
  warnings: string[];
}

const path = (p: PropertyKey[]) =>
  p
    .map((x) => (typeof x === "number" ? `[${x}]` : `.${String(x)}`))
    .join("")
    .replace(/^\./, "");

/** Validates one entry; returns readable errors ("features[0].level: Too small..."). */
export function validateEntity(raw: unknown): { entity?: Entity; errors: string[] } {
  const r = Entity.safeParse(raw);
  return r.success ? { entity: r.data, errors: [] } : { errors: r.error.issues.slice(0, 20).map((i) => `${path(i.path) || "(entry)"}: ${i.message}`) };
}

/**
 * Full check: schema, then load it next to `others` (the user's other packs, minus any older copy of this one)
 * the same way the app does, then quality hints.
 */
export function validatePack(raw: unknown, others: Pack[]): ValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const parsed = Pack.safeParse(raw);
  if (!parsed.success) {
    return { errors: parsed.error.issues.slice(0, 30).map((i) => `${path(i.path) || "(pack)"}: ${i.message}`), warnings };
  }
  const pack = parsed.data;
  const ids = new Map<string, number>();
  for (const e of pack.content) ids.set(e.id, (ids.get(e.id) ?? 0) + 1);
  for (const [id, n] of ids) if (n > 1) errors.push(t('Id "{id}" is used by {n} entries; ids must be unique in a pack.', { id, n }));

  try {
    ContentRegistry.from([...others.filter((p) => p.manifest.id !== pack.manifest.id), pack]);
  } catch (e) {
    if (e instanceof RegistryError) errors.push(...e.message.split("\n"));
    else throw e;
  }

  const m = pack.manifest;
  for (const dep of Object.keys(m.dependencies)) {
    const other = others.find((p) => p.manifest.id === dep);
    if (other && !packFitsRuleset(other.manifest, m.ruleset)) {
      errors.push(t('"{dep}" is for {other}, but this pack is for {mine}.', { dep, other: t(rulesetDef(other.manifest.ruleset).name), mine: t(rulesetDef(m.ruleset).name) }));
    }
  }
  // References into another pack ("srd-5-2:fighter") need that pack listed under "Builds on", and it must fit the ruleset.
  const known = new Map(others.map((o) => [o.manifest.id, o.manifest]));
  const reported = new Set<string>();
  for (const e of pack.content) {
    for (const [, packId] of JSON.stringify(e).matchAll(/"([a-z0-9][a-z0-9-]*):[a-z0-9][a-z0-9-]*"/g)) {
      const other = known.get(packId);
      if (!other || packId === m.id || reported.has(packId)) continue;
      reported.add(packId);
      if (!(packId in m.dependencies)) errors.push(t('"{entry}" points into "{dep}", which isn\'t listed under "Builds on".', { entry: e.name, dep: packId }));
      else if (!packFitsRuleset(other, m.ruleset)) warnings.push(t('"{entry}" points into "{dep}", which is for another ruleset.', { entry: e.name, dep: packId }));
    }
  }
  if (!m.description) warnings.push(t("The pack has no description."));
  if (m.authors.length === 0) warnings.push(t("No authors listed."));
  if (isPrivatePack(pack)) errors.push(t("Private packs can't be published."));
  if (/^cc-by/i.test(m.license) && pack.content.length && !m.attribution && m.dependencies["srd-5-2"]) {
    warnings.push(t("If you copied SRD text, add the SRD attribution to the manifest."));
  }
  const authoring = authoringOf(m.ruleset, [...others, pack]);
  const allowed = authoring.kinds;
  for (const e of pack.content) {
    // The pack that defines a game holds its system, whatever it asks of packs that add to it.
    if (!allowed.includes(e.kind) && !(e.kind === "system" && m.id === m.ruleset)) {
      const msg = t("{entry} doesn't belong in a pack for {ruleset}.", { entry: `${t(KIND_LABELS[e.kind])} "${e.name}"`, ruleset: t(rulesetDef(m.ruleset).name) });
      // A ruleset that declares what its expansions hold is enforced; the built-in guidance only warns.
      (authoring.source === "pack" ? errors : warnings).push(msg);
    }
    if (e.kind === "system") for (const problem of checkSystem(e)) errors.push(`${t(KIND_LABELS.system)} "${e.name}": ${problem}`);
    if (e.kind === "feat" && e.systemUse) {
      const sys = [...pack.content, ...others.flatMap((o) => o.content)].find((x) => x.kind === "system");
      if (sys && sys.kind === "system") for (const problem of checkUse(`${t(KIND_LABELS.feat)} "${e.name}"`, e.systemUse, sys)) errors.push(problem);
    }
    if ((e.kind === "feat" || e.kind === "item" || e.kind === "condition") && e.systemEffects.length) {
      const sys = [...pack.content, ...others.flatMap((o) => o.content)].find((x) => x.kind === "system");
      if (sys && sys.kind === "system") for (const problem of checkEffects(`${t(KIND_LABELS[e.kind])} "${e.name}"`, e.systemEffects, sys)) errors.push(problem);
    }
    const where = `${t(KIND_LABELS[e.kind])} "${e.name}"`;
    if (!e.description && e.kind !== "class" && e.kind !== "creature" && e.kind !== "language") warnings.push(t("{entry} has no description.", { entry: where }));
    if (e.kind === "table") {
      const gaps = tableGaps(e);
      if (gaps === "dice") errors.push(t("{entry}: its dice can't be read. Write them like 1d20 or 2d6.", { entry: where }));
      else if (gaps?.missing.length) warnings.push(t("{entry}: no result for {numbers}.", { entry: where, numbers: gaps.missing.slice(0, 10).join(", ") }));
      if (gaps && gaps !== "dice" && gaps.twice.length) warnings.push(t("{entry}: more than one result for {numbers}.", { entry: where, numbers: gaps.twice.slice(0, 10).join(", ") }));
    }
    if (e.kind === "adventure") for (const problem of checkAdventure(e, m.ruleset)) errors.push(`${where}: ${problem}`);
    if (e.kind === "subclass" && !e.playstyle) warnings.push(t("{entry}: add playstyle hints so the assistant can recommend it.", { entry: where }));
    if ((e.kind === "class" || e.kind === "subclass") && e.features.some((f) => !f.description)) warnings.push(t("{entry}: some features have no text.", { entry: where }));
    if (e.kind === "background" && backgroundGivesNothing(e)) warnings.push(t("{entry} gives nothing to play with: add a feature, skills, tools, ability increases or a feat.", { entry: where }));
  }
  return { errors, warnings };
}

/** 1.2.3 -> 1.2.4 (patch), 1.3.0 (minor), 2.0.0 (major). */
export function bumpVersion(v: string, part: "major" | "minor" | "patch"): string {
  const [a, b, c] = v.split(".").map(Number);
  return part === "major" ? `${a + 1}.0.0` : part === "minor" ? `${a}.${b + 1}.0` : `${a}.${b}.${c + 1}`;
}

/** Unique id for a new entry in this pack. */
export function freeId(pack: { content: { id: string }[] }, base: string): string {
  const taken = new Set(pack.content.map((e) => e.id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}
