/**
 * Turns community-format JSON files the user picked into a
 * private Weaver pack. Runs entirely on the device: nothing is uploaded, and
 * private packs can't be published or shared from Weaver.
 *
 * Skips anything the core pack already has, and older versions that the community data format
 * marks as reprinted, so the import only adds what's new (2024 versions win).
 */
import type { z } from "zod";
import { Entity, type LanguageGrant, Pack, SCHEMA_VERSION, type EntityInput } from "../schema";
import { rulesetDef } from "../rulesets";
import { applyKnownRules } from "./knownRules";
import { convertConditions, convertCreatures, convertItems, convertLanguages, convertSpells, dedupe, renderEntries, slugify, srdRenames, type ConvertOptions } from "./communityData";
import { convertBackgrounds, convertClasses, convertFeats, convertOptionalFeatures, convertRaces, type CharacterFiles, type CoreIndex } from "./communityCharacter";

// biome-ignore lint/suspicious/noExplicitAny: shapes of outside files, checked field by field
type Raw = Record<string, any>;

/** Short stable hash, so re-importing the same sources replaces the same pack. */
function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

const DATA_KEYS = ["spell", "item", "baseitem", "itemEntry", "condition", "class", "subclass", "race", "background", "feat", "optionalfeature", "monster", "language"];
/** the community data format "fluff" arrays: the books' descriptive text (lore) for each kind of entry. */
const FLUFF_KEYS: [string, string][] = [
  ["raceFluff", "species"],
  ["backgroundFluff", "background"],
  ["featFluff", "feat"],
  ["classFluff", "class"],
  ["subclassFluff", "subclass"],
];

/** Fluff entries as plain text. Top-level sections are unwrapped so the text doesn't open with the entry's own name. */
function fluffText(entries: unknown): string {
  const unwrap = (e: unknown): unknown => (e && typeof e === "object" && !Array.isArray(e) && (e as Raw).type === "section" ? (e as Raw).entries : e);
  const list = Array.isArray(entries) ? entries.map(unwrap) : unwrap(entries);
  return renderEntries(list).trim();
}

/** Lore by kind and lowercase name, each with the book it comes from. `_copy` entries borrow the text they point at. */
function fluffIndex(get: (k: string) => Raw[]): Map<string, { source: string; text: string }[]> {
  const out = new Map<string, { source: string; text: string }[]>();
  for (const [key, kind] of FLUFF_KEYS) {
    const list = get(key);
    const byId = new Map(list.map((f) => [`${f.name}|${f.source}`, f]));
    for (const f of list) {
      let src: Raw | undefined = f;
      for (let hops = 0; src && !src.entries && src._copy && hops < 3; hops++) src = byId.get(`${src._copy.name}|${src._copy.source}`);
      const text = src?.entries ? fluffText(src.entries) : "";
      if (!text) continue;
      const k = `${kind}:${String(f.name).toLowerCase()}`;
      out.set(k, [...(out.get(k) ?? []), { source: String(f.source), text }]);
    }
  }
  return out;
}

/**
 * Entries for the languages that things in this import give but nothing describes (a species' own tongue), so
 * they're in the compendium and on offer like any other. `known`: the names that already have an entry.
 */
function namedLanguages(entities: EntityInput[], known: Set<string>, category: string): EntityInput[] {
  const out = new Map<string, EntityInput>();
  const add = (grant: z.input<typeof LanguageGrant> | undefined, tags: string[] | undefined, speaker?: string) => {
    for (const name of [...(grant?.fixed ?? []), ...(grant?.choose?.from ?? [])]) {
      const k = name.toLowerCase();
      if (known.has(k) || out.has(k)) continue;
      out.set(k, { kind: "language", id: `language-${slugify(name)}`, name, tags: tags ?? [], category, ...(speaker ? { speakers: speaker } : {}) });
    }
  };
  // Species first: whoever is born to a language is who speaks it.
  for (const e of entities) if (e.kind === "species") for (const x of [...(e.traits ?? []), ...(e.variants ?? []).flatMap((v) => v.traits ?? [])]) add(x.languages, e.tags, e.name);
  for (const e of entities) {
    if (e.kind === "background" || e.kind === "feat") add(e.languages, e.tags);
    if (e.kind === "class" || e.kind === "subclass") for (const f of e.features ?? []) add(f.languages, e.tags);
  }
  return [...out.values()];
}

/** True if the parsed JSON looks like the community data format data rather than a Weaver pack. */
export function isCommunityData(json: unknown): boolean {
  if (!json || typeof json !== "object" || "manifest" in json) return false;
  const o = json as Raw;
  return DATA_KEYS.some((k) => Array.isArray(o[k])) || FLUFF_KEYS.some(([k]) => Array.isArray(o[k])) || isSpellSources(o);
}

/** spells/sources.json: { SOURCE: { "Spell Name": { class: [...] } } } */
function isSpellSources(o: Raw): boolean {
  const first = Object.values(o)[0];
  return !!first && typeof first === "object" && !Array.isArray(first) && Object.values(first as Raw).some((v) => (v as Raw)?.class);
}

export function coreIndex(core: Pack): CoreIndex {
  return {
    packId: core.manifest.id,
    names: new Set(core.content.map((e) => `${e.kind}:${e.name.toLowerCase()}`)),
    ids: new Set(core.content.map((e) => `${e.kind}:${e.id}`)),
  };
}

export interface DataImport {
  pack: Pack;
  counts: Record<string, number>;
  /** Entries skipped because the core already has them or a newer version exists. */
  skipped: number;
  /** Spells with no class list because sources.json wasn't included. */
  missingSpellClasses: boolean;
  /** Entries left out because they don't fit Weaver's format (e.g. incomplete classes). */
  invalid: string[];
}

/**
 * `files` = parsed JSON of every file the user selected. `core` = the bundled SRD pack of the chosen
 * ruleset (SRD 5.2 for 2024 play, SRD 5.1 for 2014 play); its ruleset decides the edition.
 */
export function convertDataFiles(files: unknown[], core: Pack): DataImport {
  const edition = rulesetDef(core.manifest.ruleset).dataFiles?.edition ?? "2024";
  const flag = edition === "2014" ? "srd" : "srd52";
  const get = (k: string) => files.flatMap((f) => (Array.isArray((f as Raw)[k]) ? ((f as Raw)[k] as Raw[]) : []));
  let spellSources: Raw | undefined;
  for (const f of files) if (isSpellSources(f as Raw) && !Array.isArray((f as Raw).spell)) spellSources = { ...spellSources, ...(f as Raw) };

  // Spell names the SRD renamed, read from the user's spell files, so granted spell lists point at core spells.
  const idx = { ...coreIndex(core), spellRenames: srdRenames([get("spell")], flag), edition } as const;
  // Not in the core, and the right version for the edition (2024: not reprinted; 2014: not a 2024 entry).
  const is2024Entry = (x: Raw) => x.source === "XPHB" || x.source === "XDMG" || x.source === "XMM" || x.edition === "one";
  const fresh = (kind: string) => (x: Raw) => !x[flag] && (edition === "2014" ? !is2024Entry(x) : !x.reprintedAs) && !idx.names.has(`${kind}:${String(x.name).toLowerCase()}`);
  const charFiles: CharacterFiles = {
    classes: get("class"),
    subclasses: get("subclass"),
    classFeatures: get("classFeature"),
    subclassFeatures: get("subclassFeature"),
    races: get("race"),
    backgrounds: get("background"),
    feats: get("feat"),
  };

  const classes = convertClasses(charFiles, idx);
  const spells = get("spell");
  const items = [...get("baseitem"), ...get("item")];
  const conditions = get("condition");
  const languages = get("language");
  const opts: ConvertOptions = {
    srdOnly: false,
    flag,
    itemEntries: get("itemEntry"),
    spellSources,
    corePackId: idx.packId,
    coreClasses: new Set(core.content.filter((e) => e.kind === "class").map((e) => e.id)),
    localClasses: new Set(classes.filter((e) => e.kind === "class").map((e) => e.id)),
  };
  const none = new Map<string, string>();
  const all: EntityInput[] = [
    ...classes,
    ...convertRaces(charFiles.races, idx, get("subrace")),
    ...convertBackgrounds(charFiles.backgrounds, idx),
    ...convertFeats(charFiles.feats, idx),
    ...convertOptionalFeatures(get("optionalfeature"), { srdOnly: false, core: idx }),
    ...convertSpells(spells.filter(fresh("spell")), opts, none).entities,
    ...convertItems(items.filter(fresh("item")), opts, none).entities,
    ...convertConditions(conditions.filter(fresh("condition")), opts, none).entities,
    ...convertLanguages(languages.filter(fresh("language")), opts, none).entities,
    ...convertCreatures(get("monster").filter(fresh("creature")), opts, none).entities,
  ];
  const weapons = new Set([...core.content, ...all].flatMap((e) => (e.kind === "item" && e.weapon ? [e.name.toLowerCase()] : [])));
  applyKnownRules(all, (name) => weapons.has(name));
  const described = new Set([...core.content, ...all].filter((e) => e.kind === "language").map((e) => e.name.toLowerCase()));
  all.push(...namedLanguages(all, described, edition === "2014" ? "exotic" : "rare"));
  // Validate each entry on its own, so one odd entry doesn't block the import.
  const invalid: string[] = [];
  const valid: Entity[] = all.flatMap((e) => {
    const r = Entity.safeParse(e);
    if (!r.success) invalid.push(`${e.kind}: ${e.name}`);
    return r.success ? [r.data] : [];
  });
  // Subclasses whose class was left out would dangle.
  const classIds = new Set(valid.filter((e) => e.kind === "class").map((e) => e.id));
  const kept = valid.filter((e) => {
    if (e.kind !== "subclass" || e.classRef.includes(":") || classIds.has(e.classRef)) return true;
    invalid.push(`subclass: ${e.name} (its class could not be imported)`);
    return false;
  });
  const { entities } = dedupe(kept);

  // Class spell lists by name, from sources.json, so a class from one book can use spells from the
  // core and other books (their spells can't name a class they don't know).
  if (spellSources) {
    const byClass = new Map<string, Set<string>>();
    for (const book of Object.values(spellSources) as Raw[]) {
      if (!book || typeof book !== "object") continue;
      for (const [spell, info] of Object.entries(book as Raw)) {
        for (const cl of (info as Raw)?.class ?? []) {
          const key = String(cl?.name ?? "").toLowerCase();
          if (!key) continue;
          if (!byClass.has(key)) byClass.set(key, new Set());
          byClass.get(key)!.add(spell.toLowerCase());
          // The core may know it under its SRD name ("Tiny Hut" for "Somebody's Tiny Hut").
          const srdName = idx.spellRenames.get(spell.toLowerCase());
          if (srdName) byClass.get(key)!.add(srdName.toLowerCase());
        }
      }
    }
    for (const e of entities) {
      if (e.kind !== "class" || !e.spellcasting) continue;
      const list = byClass.get(e.name.toLowerCase());
      if (list?.size) e.spellList = [...list].sort();
    }
  }

  // The books' descriptive text goes first, so players can tell what an option is before choosing it.
  // Matched by name and, when possible, the same book (tags carry the source code).
  const lore = fluffIndex(get);
  for (const e of entities) {
    const found = lore.get(`${e.kind}:${e.name.toLowerCase()}`);
    if (!found) continue;
    const pick = found.find((f) => e.tags.includes(f.source)) ?? found.find((f) => (edition === "2024") === is2024Entry({ source: f.source })) ?? found[0];
    if (!e.description.includes(pick.text.slice(0, 60))) e.description = e.description ? `${pick.text}\n\n${e.description}` : pick.text;
  }

  // Lore for entries the core pack already has (a book's description of a core species, class or
  // background), only from the books in this import, as separate "lore" entries that point at them.
  const books = new Set(entities.flatMap((e) => e.tags).filter((t) => /^[A-Z][A-Za-z0-9-]{1,11}$/.test(t)));
  const coreByName = new Map(core.content.map((e) => [`${e.kind}:${e.name.toLowerCase()}`, e]));
  const loreEntries: Entity[] = [];
  for (const [key, list] of lore) {
    const target = coreByName.get(key);
    if (!target) continue;
    for (const f of list) {
      if (!books.has(f.source)) continue;
      loreEntries.push({
        kind: "lore",
        id: `lore-${target.kind}-${target.id}-${f.source.toLowerCase()}`,
        name: target.name,
        description: f.text,
        tags: [f.source],
        target: `${core.manifest.id}:${target.id}`,
      } as Entity);
    }
  }
  entities.push(...dedupe(loreEntries).entities);

  // Background feats may point at feats the user didn't import: drop dangling refs.
  const localIds = new Set(entities.map((e) => e.id));
  for (const e of entities) {
    if (e.kind === "background" && e.featRef && !e.featRef.includes(":") && !localIds.has(e.featRef)) {
      delete e.featRef;
      delete e.featNote;
    }
  }

  const total =
    Object.values(charFiles).reduce((n, l) => n + l.length, 0) -
    charFiles.classFeatures.length -
    charFiles.subclassFeatures.length +
    spells.length +
    items.length +
    conditions.length +
    languages.length +
    get("optionalfeature").length +
    get("monster").length;
  const sources = [...new Set(entities.flatMap((e) => e.tags).filter((t) => /^[A-Za-z0-9-]{2,12}$/.test(t)))].sort();
  const label = sources.slice(0, 4).join(", ") + (sources.length > 4 ? ", …" : "");
  const pack = Pack.parse({
    manifest: {
      schemaVersion: SCHEMA_VERSION,
      id: `local-${hash(sources.join(",") || "import")}`,
      name: `My import${label ? ` (${label})` : ""}`,
      version: "1.0.0",
      description: "Imported on this device from files you provided. Private: it stays on this device and can't be published.",
      authors: [],
      license: "Private (user-provided content)",
      ruleset: core.manifest.ruleset,
      dependencies: { [idx.packId]: core.manifest.version },
    },
    content: entities,
  });

  const counts: Record<string, number> = {};
  for (const e of pack.content) counts[e.kind] = (counts[e.kind] ?? 0) + 1;
  return {
    pack,
    counts,
    skipped: Math.max(0, total - pack.content.length),
    missingSpellClasses: !spellSources && spells.some(fresh("spell")),
    invalid,
  };
}
