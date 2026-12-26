/**
 * community-format character options -> Weaver entities: classes, subclasses,
 * species, backgrounds, feats. Used only by the in-app importer on files the
 * user provides; see importCommunity.ts.
 *
 * Version rules (2024 play):
 * - Entries with `reprintedAs` are skipped: a newer version exists.
 * - Among same-named entries, 2024 ones (source XPHB / edition "one") win.
 * - Anything whose kind+name already exists in the core pack is skipped.
 */
import type { StartingEquipment } from "../schema";
import { knownByLevel, SKILL_NAMES, type Ability, type EntityInput as Entity, type OptionalFeatureProgression, type SkillChoice, type Spellcasting } from "../schema";
import { renderEntries, renderTags, slugify } from "./communityData";

import { languagesFromText } from "../languages";
import { srdSpellIds } from "../spellcasting";
// biome-ignore lint/suspicious/noExplicitAny: shapes of outside files, checked field by field
type Raw = Record<string, any>;

const ABILITIES: Ability[] = ["str", "dex", "con", "int", "wis", "cha"];
const SIZES: Record<string, "tiny" | "small" | "medium" | "large"> = { T: "tiny", S: "small", M: "medium", L: "large" };
const FEAT_CATEGORY: Record<string, string> = {
  O: "origin",
  G: "general",
  FS: "fighting-style",
  "FS:P": "fighting-style:paladin",
  "FS:R": "fighting-style:ranger",
  EB: "epic-boon",
  D: "dragonmark",
  DG: "dragonmark",
};
/** 2014-era race entries that are flavor, not rules. */
const FLAVOR_TRAITS = new Set(["age", "alignment"]);
const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());
const lc = (s: unknown) => String(s ?? "").toLowerCase();
const is2024 = (x: Raw) => x.source === "XPHB" || x.edition === "one";

export interface CoreIndex {
  packId: string;
  /** `${kind}:${lowercase name}` of everything in the core pack. */
  names: Set<string>;
  /** `${kind}:${id}` of everything in the core pack. */
  ids: Set<string>;
  /** Original name (lowercase) -> SRD name, for spells the SRD renames ("somebody's tiny hut" -> "Tiny Hut"). */
  spellRenames?: Map<string, string>;
  /** Rules edition being converted. 2014 prefers classic entries and reads the `srd` flag; 2024 prefers 2024 entries and reads `srd52`. */
  edition?: "2024" | "2014";
  /** Building the core pack itself: keep ONLY SRD-flagged entries (and use their SRD names). Default: user import. */
  srdMode?: boolean;
}

const srdFlag = (core: CoreIndex) => (core.edition === "2014" ? "srd" : "srd52");
const isSrd = (x: Raw, core: CoreIndex) => !!x[srdFlag(core)];
/** Leave out: in core mode anything not in the SRD; in import mode anything the core already has. */
const skipEntry = (x: Raw, kind: string, core: CoreIndex) => (core.srdMode ? !isSrd(x, core) : isSrd(x, core) || core.names.has(`${kind}:${lc(x.name)}`));
/** SRD name when building the core and the SRD renamed it. */
const displayName = (x: Raw, core: CoreIndex): string => {
  const flag = x[srdFlag(core)];
  return core.srdMode && typeof flag === "string" ? flag : String(x.name);
};

export interface CharacterFiles {
  classes: Raw[];
  subclasses: Raw[];
  classFeatures: Raw[];
  subclassFeatures: Raw[];
  races: Raw[];
  backgrounds: Raw[];
  feats: Raw[];
}

const NOT_INHERITED = ["srd", "srd52", "basicRules", "basicRules2024", "reprintedAs", "page", "otherSources", "referenceSources"];

type ArrOp = { mode: string; index?: number; items?: unknown; replace?: unknown; names?: unknown };

/** The name of an array element, for `_mod` operations that find one by name. */
const elName = (x: unknown) => (typeof x === "string" ? x : x && typeof x === "object" ? (x as Raw).name : undefined);

/**
 * Applies a copy's `_mod` to the merged entry: the array operations the data format uses to add, insert,
 * replace or remove elements of a field ("entries" mostly: the extra feature a variant background brings).
 * Text replacements ("*") and other modes are left out; the copy keeps the base's text there.
 */
export function applyMods(x: Raw, mod: Raw | undefined): Raw {
  if (!mod) return x;
  const out: Raw = { ...x };
  for (const [prop, ops] of Object.entries(mod)) {
    if (prop === "*" || prop === "_") continue;
    for (const op of (Array.isArray(ops) ? ops : [ops]) as ArrOp[]) {
      if (!op || typeof op !== "object") continue;
      const arr: unknown[] = Array.isArray(out[prop]) ? [...out[prop]] : [];
      const items = op.items === undefined ? [] : Array.isArray(op.items) ? op.items : [op.items];
      if (op.mode === "appendArr") out[prop] = [...arr, ...items];
      else if (op.mode === "prependArr") out[prop] = [...items, ...arr];
      else if (op.mode === "insertArr") out[prop] = [...arr.slice(0, op.index ?? arr.length), ...items, ...arr.slice(op.index ?? arr.length)];
      else if (op.mode === "replaceArr") {
        const r = op.replace;
        const i = typeof r === "object" && r && typeof (r as Raw).index === "number" ? (r as Raw).index : arr.findIndex((e) => elName(e) === r);
        if (i >= 0) out[prop] = [...arr.slice(0, i), ...items, ...arr.slice(i + 1)];
      } else if (op.mode === "removeArr") {
        const gone = new Set((Array.isArray(op.names) ? op.names : op.names !== undefined ? [op.names] : items.map(elName)).map(String));
        out[prop] = arr.filter((e) => !gone.has(String(elName(e))));
      }
    }
  }
  return out;
}

/**
 * One entry that copies another (`_copy`): the base's fields, the copy's own fields over them, then the copy's
 * `_mod`. Like the data format, a copy doesn't inherit the base's publication flags (SRD, reprints, page)
 * unless `_preserve`d.
 */
export function mergeCopy(own: Raw, base: Raw): Raw {
  const { _copy, ...mine } = own;
  const preserve: Raw = _copy?._preserve ?? {};
  const inherited = { ...base };
  for (const k of NOT_INHERITED) if (!preserve[k]) delete inherited[k];
  return applyMods({ ...inherited, ...mine }, _copy?._mod);
}

/** Resolves `_copy` (shallow merge, own fields win, then `_mod`). Copies of copies are followed up to 5 levels. */
function resolveCopies(list: Raw[], match: (a: Raw, ref: Raw) => boolean): Raw[] {
  const resolve = (x: Raw, depth = 0): Raw => {
    if (!x._copy || depth > 5) return x;
    const base = list.find((y) => y !== x && match(y, x._copy));
    if (!base) return x;
    const resolvedBase = resolve(base, depth + 1);
    return { ...mergeCopy(x, resolvedBase), _featureClassSource: resolvedBase._featureClassSource ?? resolvedBase.classSource };
  };
  return list.map((x) => resolve(x));
}

/** Prefers 2024 versions, then the first seen. Key = kind + lowercase name. */
/**
 * One version per name. 2024: skip entries reprinted elsewhere and prefer 2024 versions.
 * 2014: skip 2024 entries (classic entries are all "reprinted" in 2024, so reprints are kept).
 */
function pickVersions<T extends Raw>(list: T[], key: (x: T) => string, edition: "2024" | "2014" = "2024"): T[] {
  const best = new Map<string, T>();
  for (const x of list) {
    if (edition === "2014" ? is2024(x) : x.reprintedAs) continue;
    const k = key(x);
    const cur = best.get(k);
    if (!cur || (edition === "2024" && !is2024(cur) && is2024(x))) best.set(k, x);
  }
  return [...best.values()];
}

// ---------- skills & HP helpers ----------

const SKILL_BY_LC = new Map(SKILL_NAMES.map((n) => [n.toLowerCase(), n]));
const skillName = (s: string) => SKILL_BY_LC.get(s.toLowerCase());

/** the community data format `skillProficiencies` / `startingProficiencies.skills` -> fixed skills + a choice. */
export function skillsFrom(list: Raw[] | undefined): { fixed: string[]; choice?: SkillChoice } {
  const o = list?.[0];
  if (!o) return { fixed: [] };
  const fixed = Object.keys(o)
    .filter((k) => o[k] === true)
    .map(skillName)
    .filter((x): x is NonNullable<typeof x> => !!x);
  let choice: SkillChoice | undefined;
  if (o.choose) {
    const from = (o.choose.from ?? []).map((x: string) => skillName(x)).filter(Boolean) as string[];
    choice = { count: o.choose.count ?? 1, from: from.length === SKILL_NAMES.length ? [] : from };
  } else if (typeof o.any === "number") choice = { count: o.any, from: [] };
  return { fixed, ...(choice ? { choice } : {}) };
}

const ABILITY_BY_NAME: Record<string, Ability> = {
  strength: "str",
  dexterity: "dex",
  constitution: "con",
  intelligence: "int",
  wisdom: "wis",
  charisma: "cha",
};

/** Reads "base Armor Class equals 10 plus your Dexterity and Constitution modifiers" style rules. */
export function acFormulaFromText(text: string) {
  const m =
    text.match(/base armor class equals (\d+) plus your (\w+)(?:,? and (\w+))? modifiers?/i) ??
    // 2014 wording: "your AC equals 10 + your Dexterity modifier + your Constitution modifier"
    text.match(/(?:AC|Armor Class) equals (\d+) \+ your (\w+) modifier(?: \+ your (\w+) modifier)?/i);
  if (!m) return undefined;
  const abilities = [m[2], m[3]]
    .filter(Boolean)
    .map((a) => ABILITY_BY_NAME[a.toLowerCase()])
    .filter(Boolean);
  if (!abilities.length) return undefined;
  const allowsShield = /use a shield and still gain/i.test(text) || !/shield/i.test(text);
  return { base: Number(m[1]), abilities, allowsShield };
}

const WORD_NUM: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5 };

/**
 * Reads use limits from rules text:
 * "a number of times equal to your Proficiency Bonus / Charisma modifier", "once/twice ... until you finish a Long Rest",
 * "can't do so again until you finish a Short or Long Rest". Returns undefined when the text sets no limit.
 */
export function resourceFromText(name: string, text: string) {
  const t = text.replace(/\s+/g, " ");
  const restMatch = t.match(/(?:until you|when you|you must) finish a (Short or Long|Long|Short) Rest/i);
  if (!restMatch) return undefined;
  const recharge = /short/i.test(restMatch[1]) ? "short" : "long";
  let max: number | "proficiency" | { ability: Ability; min: number } | undefined;
  const times = t.match(/a number of times equal to (?:your |twice your )?(Proficiency Bonus|(\w+) modifier)/i);
  if (times) max = times[2] ? (ABILITY_BY_NAME[times[2].toLowerCase()] ? { ability: ABILITY_BY_NAME[times[2].toLowerCase()], min: 1 } : undefined) : "proficiency";
  if (max === undefined) {
    const n =
      t.match(/\b(once|twice|three times)\b[^.]*?(?:until|before) you finish a (?:Short or Long|Long|Short) Rest/i) ??
      t.match(/use (?:this feature|this trait|it) (once|twice|three times)\b/i) ??
      t.match(/once you use (?:this|it)[^.]*?(?:can't [^.]*?again until|must finish a (?:Short or Long|Long|Short) Rest before)/i);
    if (n) max = ({ once: 1, twice: 2, "three times": 3 } as Record<string, number>)[(n[1] ?? "once").toLowerCase()] ?? 1;
  }
  return max === undefined ? undefined : { name, max, recharge: recharge as "short" | "long" };
}

/** Adds what a feature's text defines: an unarmored AC formula and use limits. */
export function enrichFeature<T extends { name?: string; description: string }>(f: T) {
  const out: T & { acFormula?: ReturnType<typeof acFormulaFromText>; resource?: ReturnType<typeof resourceFromText> } = { ...f };
  const ac = acFormulaFromText(f.description);
  if (ac) out.acFormula = ac;
  const res = f.name ? resourceFromText(f.name, f.description) : undefined;
  if (res) out.resource = res;
  return out;
}

type ChoiceFeature = { level: number; name: string; description: string };
const NORMAL_CASTING = /^(spellcasting|pact magic)$/i;

/**
 * Reads picks that features describe in text, for any class (core or imported):
 * - Expertise: "Expertise in two of your skill proficiencies" / "Choose two of your skill proficiencies ... Expertise".
 * - Spell picks: "Choose one level 6 Warlock spell", "You gain a level 7 Warlock spell of your choice",
 *   and "...levels 13 (level 7 spell), 15 (level 8 spell)" for later picks stated in the same text.
 * `repeats`: other levels where the same feature appears again (its Expertise repeats; spell picks don't,
 * because later spell picks are stated in the text).
 */
export function extractLevelChoices(features: ChoiceFeature[], repeats: (f: ChoiceFeature) => number[] = () => []) {
  const levelGrants: { level: number; grants: { expertise: number }; source: string }[] = [];
  const spellChoices: { level: number; count: number; spellLevel: number; listRef: string; source: string }[] = [];
  for (const f of features) {
    if (NORMAL_CASTING.test(f.name)) continue;
    const t = f.description;
    const exp =
      t.match(/expertise\b[^.]*?\bin (one|two|three|four) of your skill proficiencies/i) ??
      t.match(/choose (one|two|three|four) of your skill proficiencies[^.]*expertise/i) ??
      // 2014 wording: "choose two of your skill proficiencies ... Your proficiency bonus is doubled"
      t.match(/choose (one|two|three|four) of your skill proficiencies[\s\S]{0,240}?proficiency bonus is doubled/i) ??
      // later grants: "choose another two skill proficiencies", "choose two more of your proficiencies"
      t.match(/choose another (one|two|three|four) skill proficienc/i) ??
      t.match(/choose (one|two|three|four) more of your (?:skill )?proficiencies/i);
    if (exp) for (const level of [f.level, ...repeats(f)]) levelGrants.push({ level, grants: { expertise: WORD_NUM[exp[1].toLowerCase()] }, source: f.name });
    const pick =
      t.match(/choose (one|two|three) level (\d) (\w+) spells?/i) ??
      t.match(/gain (a|one) level (\d) (\w+) spell of your choice/i) ??
      // 2014 wording: "choose one 6th-level spell from the warlock spell list"
      t.match(/choose (one|two|three) (\d)(?:st|nd|rd|th)-level spells? from the (\w+) spell list/i);
    if (pick) {
      const listRef = slugify(pick[3]);
      spellChoices.push({ level: f.level, count: WORD_NUM[pick[1].toLowerCase()], spellLevel: Number(pick[2]), listRef, source: f.name });
      for (const m of t.matchAll(/(\d+) \(level (\d) spell\)/g)) {
        spellChoices.push({ level: Number(m[1]), count: 1, spellLevel: Number(m[2]), listRef, source: f.name });
      }
      // 2014: "one 7th-level spell at 13th level, one 8th-level spell at 15th level..."
      for (const m of t.matchAll(/one (\d)(?:st|nd|rd|th)-level spell at (\d+)(?:st|nd|rd|th) level/gi)) {
        spellChoices.push({ level: Number(m[2]), count: 1, spellLevel: Number(m[1]), listRef, source: f.name });
      }
    }
  }
  // The same pick can be stated twice (a summary at 11th level and its own feature at 13th): keep one.
  const seen = new Set<string>();
  const uniqueChoices = spellChoices.filter((c) => {
    const k = `${c.level}:${c.spellLevel}:${c.listRef}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { levelGrants, spellChoices: uniqueChoices };
}
/** @deprecated name kept for scripts; use enrichFeature. */
export const withAcFormula = enrichFeature;

/** "cure wounds|xphb" / "thaumaturgy|xphb#c" -> a spell ref: core ref when the core has it, else a local id. */
export function spellRefOf(raw: string, core: CoreIndex, rename: Map<string, string> = core.spellRenames ?? new Map()): string {
  const name = raw.split("|")[0].split("#")[0].trim();
  const id = slugify(rename.get(name.toLowerCase()) ?? name);
  const known = [id, ...srdSpellIds(id)].find((x) => core.ids.has(`spell:${x}`));
  return known ? `${core.packId}:${known}` : id;
}

/** the community data format additionalSpells -> granted spells. Level keys are class or character levels; "s1" style keys are skipped. */
export function grantedSpellsOf(list: Raw[] | undefined, core: CoreIndex, opts: { variantFor?: (name: string) => string | undefined; rename?: Map<string, string> } = {}) {
  const out: { level: number; spells: string[]; kind: "prepared" | "known" | "innate"; variant?: string }[] = [];
  for (const entry of list ?? []) {
    const variant = entry.name && opts.variantFor ? opts.variantFor(String(entry.name)) : undefined;
    if (entry.name && opts.variantFor && !variant) continue;
    for (const kind of ["prepared", "known", "innate"] as const) {
      for (const [lvl, v] of Object.entries((entry[kind] ?? {}) as Raw)) {
        if (!/^\d+$/.test(lvl)) continue;
        // Values: ["spell"], {"_": [...]}, {"daily": {"1": [...]}}, {"rest": ...}; choices ({choose}) are skipped.
        const names: string[] = [];
        const walk = (x: unknown) => {
          if (typeof x === "string") names.push(x);
          else if (Array.isArray(x)) x.forEach(walk);
          else if (x && typeof x === "object" && !("choose" in (x as Raw))) Object.values(x as Raw).forEach(walk);
        };
        walk(v);
        if (names.length) out.push({ level: Number(lvl), spells: names.map((n) => spellRefOf(n, core, opts.rename)), kind, ...(variant ? { variant } : {}) });
      }
    }
  }
  return out;
}

/** the community data format startingProficiencies -> readable proficiency lists. */
export function proficienciesOf(sp: Raw | undefined) {
  const list = (xs: unknown[] | undefined) =>
    (xs ?? [])
      .filter((x): x is string => typeof x === "string")
      .map((x) => titleCase(renderTags(x)))
      .map((x) => (/^(Light|Medium|Heavy)$/.test(x) ? `${x} armor` : /^(Simple|Martial)$/.test(x) ? `${x} weapons` : x));
  return { armor: list(sp?.armor), weapons: list(sp?.weapons), tools: list(sp?.tools) };
}

/** Reads "+N max HP per level" rules (Dwarven Toughness, Tough) from rules text. */
export function hpPerLevelFromText(text: string): number | undefined {
  const t = text.toLowerCase();
  const eq = t.match(/hit points? maximum increases by an amount equal to (twice |three times )?your (?:character )?level/);
  if (eq) return eq[1]?.startsWith("twice") ? 2 : eq[1] ? 3 : 1;
  const per = t.match(/hit points? maximum increases by (\d+),? and it increases by \1 again whenever you gain a level/);
  return per ? Number(per[1]) : undefined;
}

const PROGRESSION: Record<string, "full" | "half" | "half-floor" | "third" | "pact"> = {
  // "artificer" = 2024 half casters (rounded up); "1/2" = 2014 half casters (rounded down, no slots at level 1).
  full: "full",
  "1/2": "half-floor",
  artificer: "half",
  "1/3": "third",
  pact: "pact",
};

/** the community data format caster fields -> Weaver spellcasting. `listHint` = text that may name the spell list ("Wizard spell list"). */
export function spellcastingOf(x: Raw, listHint = ""): Spellcasting | undefined {
  const progression = PROGRESSION[x.casterProgression];
  if (!progression || !ABILITIES.includes(x.spellcastingAbility)) return undefined;
  const prepared = x.preparedSpellsProgression ?? x.spellsKnownProgression;
  // 2014 prepared casters: "<$level$> + <$wis_mod$>" or "<$level$> / 2 + <$cha_mod$>".
  const formula = typeof x.preparedSpells === "string" ? x.preparedSpells.match(/<\$level\$>\s*(?:\/\s*(\d))?\s*\+\s*<\$\w+_mod\$>/) : null;
  const listClass = listHint.match(/\b(Artificer|Bard|Cleric|Druid|Paladin|Ranger|Sorcerer|Warlock|Wizard) spell list/)?.[1];
  return {
    ability: x.spellcastingAbility,
    progression,
    cantrips: knownByLevel(x.cantripProgression ?? []),
    prepared: knownByLevel(prepared ?? []),
    ...(formula ? { preparedFormula: { levelDivisor: Number(formula[1] ?? 1) } } : {}),
    ...(listClass ? { spellListRef: slugify(listClass) } : {}),
  };
}

const NOT_A_COUNTER =
  /cantrip|spell|slot|level|known|proficiency|damage|die|dice|movement|martial|sneak|bonus|invocation|infusion|maneuver|metamagic|range|aura|feature|exhaust|prepared|cr\b|weapon mastery/i;

/**
 * Per-level counters from a class's table ("Rages", "Ki Points", "Sorcery Points") -> resources.
 * Recharge comes from the feature whose text mentions the counter; text-derived limits of that
 * feature are dropped so the same thing isn't tracked twice.
 */
export function tableResources(c: Raw, features: { name: string; description: string; resource?: unknown }[]) {
  const out: { name: string; max: number[]; recharge: "short" | "long"; shortRestRegain?: number }[] = [];
  for (const group of c.classTableGroups ?? []) {
    const rows: unknown[][] = group.rows ?? [];
    if (rows.length !== 20) continue;
    (group.colLabels ?? []).forEach((rawLabel: string, col: number) => {
      const label = renderTags(String(rawLabel)).trim();
      if (!label || NOT_A_COUNTER.test(label)) return;
      const values = rows.map((r) => {
        const v = r[col];
        if (typeof v === "number") return v;
        if (typeof v === "string") return /unlimited|∞/i.test(v) ? 99 : /^\d+$/.test(v.trim()) ? Number(v) : v.trim() === "—" || v.trim() === "-" ? 0 : NaN;
        return NaN;
      });
      if (values.some((v) => Number.isNaN(v)) || values.every((v) => v === 0)) return;
      const word = label
        .toLowerCase()
        .replace(/ points?$/, "")
        .replace(/s$/, "");
      const feature = features.find((f) => lc(f.name) === word || lc(f.name) === lc(label)) ?? features.find((f) => lc(f.description).includes(word) && /finish a (short|long)/i.test(f.description));
      const text = feature?.description ?? "";
      const recharge = /finish a short (or long )?rest/i.test(text) && !/regain one expended use when you finish a short rest/i.test(text) ? "short" : "long";
      const partial = /regain one expended use when you finish a short rest/i.test(text);
      if (feature && lc(feature.name) === word) delete feature.resource;
      out.push({ name: label, max: values.map((v) => Math.min(100, v)), recharge, ...(partial ? { shortRestRegain: 1 } : {}) });
    });
  }
  return out;
}

/** Class feature keys ("Ability Score Improvement|Fighter|XPHB|6") -> feat slot levels. */
export function featSlotsFromKeys(keys: string[]): { level: number; type: "general" | "epic-boon" }[] {
  const out: { level: number; type: "general" | "epic-boon" }[] = [];
  for (const k of keys) {
    const [name, , , level] = k.split("|");
    if (/^ability score improvement$/i.test(name)) out.push({ level: Number(level), type: "general" });
    else if (/^epic boon$/i.test(name)) out.push({ level: Number(level), type: "epic-boon" });
  }
  return out.sort((a, b) => a.level - b.level);
}

// ---------- classes & subclasses ----------

/** the community data format `optionalfeatureProgression` -> Weaver progressions (20 totals each). */
export function progressions(list: Raw[] | undefined): OptionalFeatureProgression[] {
  return (list ?? [])
    .filter((p) => Array.isArray(p.featureType) && p.featureType.length && p.progression)
    .map((p) => ({ name: String(p.name), featureTypes: p.featureType.map(String), known: knownByLevel(p.progression) }));
}

function featureIndex(features: Raw[], keyOf: (f: Raw) => string) {
  const m = new Map<string, Raw>();
  for (const f of features) m.set(keyOf(f), f);
  return m;
}

/** Flattens a feature and the features it references (refClassFeature / refSubclassFeature) into a list. */
function expandFeature(f: Raw, lookup: (ref: string, kind: "class" | "subclass") => Raw | undefined, out: Raw[], depth = 0) {
  out.push(f);
  if (depth > 4) return;
  const walk = (e: unknown) => {
    if (Array.isArray(e)) return e.forEach(walk);
    if (!e || typeof e !== "object") return;
    const o = e as Raw;
    if (o.type === "refSubclassFeature" || o.type === "refClassFeature") {
      const ref = lookup(o.subclassFeature ?? o.classFeature, o.type === "refSubclassFeature" ? "subclass" : "class");
      if (ref) expandFeature(ref, lookup, out, depth + 1);
      return;
    }
    walk(o.entries);
  };
  walk(f.entries);
}

/** the community data format equipment types ("any martial weapon" and so on), as the player reads them. */
const EQUIPMENT_TYPES: Record<string, string> = {
  weaponSimple: "simple weapon",
  weaponMartial: "martial weapon",
  weaponSimpleMelee: "simple melee weapon",
  weaponMartialMelee: "martial melee weapon",
  weaponSimpleRanged: "simple ranged weapon",
  weaponMartialRanged: "martial ranged weapon",
  instrumentMusical: "musical instrument",
  setGaming: "gaming set",
  toolArtisan: "set of artisan's tools",
  focusSpellcastingArcane: "arcane focus",
  focusSpellcastingDruidic: "druidic focus",
  focusSpellcastingHoly: "holy symbol",
};
const SMALL_WORDS = new Set(["of", "the", "and", "a", "an", "in", "on", "with", "for", "to"]);
/** "dungeoneer's pack" -> "Dungeoneer's Pack", "sprig of mistletoe" -> "Sprig of Mistletoe". */
const titleWords = (s: string) =>
  s.replace(/(^|[\s(/-])([a-z][a-z']*)/g, (m, pre: string, word: string, at: number) => (at > 0 && SMALL_WORDS.has(word) ? m : pre + word.charAt(0).toUpperCase() + word.slice(1)));

/**
 * Starting equipment from the community data format (`startingEquipment.defaultData` for classes, `startingEquipment`
 * for backgrounds): groups of options ("A"/"B"/"C", or "_" when there's no choice). Items keep their
 * names; coins are in copper pieces ({ value }, or a pouch's `containsValue`).
 */
export function startingEquipmentOf(groups: unknown): StartingEquipment | undefined {
  if (!Array.isArray(groups) || groups.length === 0) return undefined;
  const out: StartingEquipment = [];
  for (const g of groups) {
    if (!g || typeof g !== "object") continue;
    const options = Object.entries(g as Raw).map(([key, list]) => {
      const items: { name: string; quantity: number; choice?: boolean; choiceOf?: string }[] = [];
      let coins = 0;
      for (const x of Array.isArray(list) ? list : []) {
        if (typeof x === "string") items.push({ name: titleWords(x.split("|")[0]), quantity: 1 });
        else if (x && typeof x === "object") {
          const o = x as Raw;
          const qty = Math.max(1, Number(o.quantity) || 1);
          if (typeof o.value === "number") coins += o.value;
          else if (typeof o.item === "string")
            items.push({
              name: typeof o.displayName === "string" ? renderTags(o.displayName).charAt(0).toUpperCase() + renderTags(o.displayName).slice(1) : titleWords(o.item.split("|")[0]),
              quantity: qty,
            });
          else if (typeof o.special === "string") items.push({ name: renderTags(o.special).charAt(0).toUpperCase() + renderTags(o.special).slice(1), quantity: qty });
          else if (typeof o.equipmentType === "string") {
            const type = EQUIPMENT_TYPES[o.equipmentType] ?? o.equipmentType;
            const lead = qty > 1 ? `${qty} ` : /^[aeiou]/i.test(type) ? "An " : "A ";
            items.push({ name: `${lead}${type}${qty > 1 ? "s" : ""} of your choice`, quantity: qty, choice: true, choiceOf: o.equipmentType });
          }
          if (typeof o.containsValue === "number") coins += o.containsValue;
        }
      }
      return { label: key === "_" ? "" : key.toUpperCase(), items, coins };
    });
    if (options.length) out.push({ options });
  }
  return out.length ? out : undefined;
}

/** "{@dice 5d4 × 10|...}" -> 5d4 x 10 GP. */
export function startingGoldOf(text: unknown): { count: number; die: number; multiplier: number } | undefined {
  const m = typeof text === "string" ? text.match(/(\d+)d(\d+)(?:\s*[×x*]\s*(\d+))?/) : null;
  return m ? { count: Number(m[1]), die: Number(m[2]), multiplier: Number(m[3] ?? 1) } : undefined;
}

export function convertClasses(files: CharacterFiles, core: CoreIndex): Entity[] {
  const out: Entity[] = [];
  const cfIdx = featureIndex(files.classFeatures, (f) => lc(`${f.name}|${f.className}|${f.classSource}|${f.level}|${f.source ?? f.classSource}`));
  const sfIdx = featureIndex(files.subclassFeatures, (f) => lc(`${f.name}|${f.className}|${f.classSource}|${f.subclassShortName}|${f.subclassSource}|${f.level}|${f.source ?? f.subclassSource}`));
  /** Empty class source in a key means "the class's own source" (PHB-era keys: "Rage|Barbarian||1"). */
  const lookupClass = (ref: string, defaultClassSource = "PHB") => {
    const [name, cls, clsSrc, level, src] = ref.split("|");
    const source = clsSrc || defaultClassSource;
    return cfIdx.get(lc(`${name}|${cls}|${source}|${level}|${src || source}`));
  };
  /** Empty key parts mean "same as the subclass": class source of the original, subclass source. */
  const lookupSub = (ref: string, defaultClassSource: string, defaultSubSource: string) => {
    const [name, cls, clsSrc, short, subSrc, level, src] = ref.split("|");
    const find = (sub: string) => sfIdx.get(lc(`${name}|${cls}|${clsSrc || defaultClassSource}|${short}|${sub}|${level}|${src || sub}`));
    // A blank subclass source means the core rulebook in the data format (a book's subclass reusing core features).
    return find(subSrc || defaultSubSource) ?? (subSrc ? undefined : find("PHB"));
  };
  const R = core.spellRenames;
  const toFeature = (f: Raw) => enrichFeature({ level: Number(f.level), name: renderTags(f.name, R), description: renderEntries(f.entries, R) });

  // Classes. Which class (source) each name maps to, so subclasses attach to the right version.
  const classes = pickVersions(files.classes, (c) => lc(c.name), core.edition);
  const classRefByName = new Map<string, { ref: string; source: string }>();
  for (const c of classes) {
    if (core.srdMode && !isSrd(c, core)) continue;
    const id = slugify(c.name);
    if (!core.srdMode && (core.names.has(`class:${lc(c.name)}`) || isSrd(c, core))) {
      classRefByName.set(lc(c.name), { ref: `${core.packId}:${id}`, source: c.source });
      continue;
    }
    classRefByName.set(lc(c.name), { ref: id, source: c.source });
    const featureKeys: string[] = (c.classFeatures ?? []).map((x: Raw | string) => (typeof x === "string" ? x : x.classFeature));
    const subclassLevel = (c.classFeatures ?? []).filter((x: Raw | string) => typeof x !== "string" && x.gainSubclassFeature).map((x: Raw) => Number(x.classFeature.split("|")[3]))[0] ?? 3;
    const features: Raw[] = [];
    for (const k of featureKeys) {
      const f = lookupClass(k, c.source);
      if (f && !(core.srdMode && !isSrd(f, core))) expandFeature(f, (r, kind) => (kind === "class" ? lookupClass(r, c.source) : undefined), features);
    }
    const req = c.multiclassing?.requirements ?? {};
    const reqAny = Array.isArray(req.or);
    const mins = Object.fromEntries(Object.entries(reqAny ? req.or[0] : req).filter(([a, v]) => ABILITIES.includes(a as Ability) && typeof v === "number"));
    out.push({
      kind: "class",
      ...(startingEquipmentOf(c.startingEquipment?.defaultData) ? { startingEquipment: startingEquipmentOf(c.startingEquipment?.defaultData) } : {}),
      ...(startingGoldOf(c.startingEquipment?.goldAlternative) ? { startingGold: startingGoldOf(c.startingEquipment?.goldAlternative) } : {}),
      id,
      name: c.name,
      description: "",
      tags: c.spellcastingAbility ? ["spellcaster"] : ["martial"],
      hitDie: ([6, 8, 10, 12].includes(c.hd?.faces) ? c.hd.faces : 8) as 6 | 8 | 10 | 12,
      // 2014 classes have no primaryAbility field; their multiclass requirements name the same abilities.
      primaryAbilities: (() => {
        const listed = (c.primaryAbility ?? []).flatMap((o: Raw) => Object.keys(o).filter((a) => ABILITIES.includes(a as Ability))) as Ability[];
        if (listed.length) return listed;
        const fromReq = Object.keys(mins) as Ability[];
        return fromReq.length ? fromReq : ABILITIES.includes(c.spellcastingAbility) ? [c.spellcastingAbility as Ability] : (["str"] as Ability[]);
      })(),
      savingThrows: (c.proficiency ?? []).filter((a: string) => ABILITIES.includes(a as Ability)).slice(0, 2) as Ability[],
      subclassLevel,
      ...(ABILITIES.includes(c.spellcastingAbility) ? { spellcastingAbility: c.spellcastingAbility } : {}),
      ...(Object.keys(mins).length ? { multiclassMinimum: mins } : {}),
      ...(reqAny ? { multiclassMinimumAny: true } : {}),
      ...(skillsFrom(c.startingProficiencies?.skills).choice ? { skillChoices: skillsFrom(c.startingProficiencies?.skills).choice } : {}),
      features: features.map(toFeature),
      resources: tableResources(c, features.map(toFeature)),
      optionalFeatureProgression: progressions(c.optionalfeatureProgression),
      featSlots: featSlotsFromKeys(featureKeys),
      proficiencies: proficienciesOf(c.startingProficiencies),
      grantedSpells: grantedSpellsOf(c.additionalSpells, core),
      ...extractLevelChoices(features.map(toFeature)),
      ...(spellcastingOf(c) ? { spellcasting: spellcastingOf(c) } : {}),
    });
  }

  // Subclasses: only those built for the class version we kept. Subclasses of core
  // classes attach to the core class even when the class file itself wasn't selected.
  const classFor = (s: Raw) =>
    classRefByName.get(lc(s.className)) ??
    (core.names.has(`class:${lc(s.className)}`) ? { ref: `${core.packId}:${slugify(s.className)}`, source: core.edition === "2014" ? "PHB" : "XPHB" } : undefined);
  const subclasses = resolveCopies(files.subclasses, (a, r) => a.name === r.name && a.source === r.source && a.className === r.className && a.classSource === r.classSource).filter((s) => {
    const cls = classFor(s);
    return cls && s.classSource === cls.source;
  });
  for (const s of pickVersions(subclasses, (s) => `${lc(s.className)}|${lc(s.name)}`, core.edition)) {
    if (skipEntry(s, "subclass", core)) continue;
    const cls = classFor(s)!;
    const features: Raw[] = [];
    for (const k of s.subclassFeatures ?? []) {
      const clsSrc = s._featureClassSource ?? s.classSource;
      const f = lookupSub(k, clsSrc, s.source);
      if (f && !(core.srdMode && !isSrd(f, core))) expandFeature(f, (r, kind) => (kind === "subclass" ? lookupSub(r, clsSrc, s.source) : lookupClass(r, clsSrc)), features);
    }
    // The first feature is usually the subclass intro ("College of X"): use it as the description.
    const intro = features[0] && lc(features[0].name) === lc(s.name) ? features.shift() : undefined;
    out.push({
      kind: "subclass",
      id: slugify(s.name),
      name: s.name,
      classRef: cls.ref,
      description: intro
        ? renderEntries(
            (intro.entries ?? []).filter((e: unknown) => typeof e === "string"),
            R,
          )
        : "",
      tags: [String(s.source)],
      features: features.map(toFeature).sort((a, b) => a.level - b.level),
      optionalFeatureProgression: progressions(s.optionalfeatureProgression),
      grantedSpells: grantedSpellsOf(s.additionalSpells, core),
      ...extractLevelChoices([...(intro ? [intro] : []), ...features].map(toFeature)),
      ...(() => {
        const casting = spellcastingOf(s, [...(intro ? [intro] : []), ...features].map((f) => renderEntries(f.entries)).join("\n"));
        if (!casting) return {};
        // Spell list from another class must point at the core class when the core has it.
        const list = casting.spellListRef;
        return { spellcasting: list && core.ids.has(`class:${list}`) ? { ...casting, spellListRef: `${core.packId}:${list}` } : casting };
      })(),
    });
  }
  return out;
}

// ---------- species ----------

/** the community data format `ability` on races/subraces -> fixed increases + a choice (2014 rules). */
export function abilityBonusesOf(ability: Raw[] | undefined) {
  const first = ability?.[0];
  if (!first) return undefined;
  const fixed: Partial<Record<Ability, number>> = {};
  for (const [k, v] of Object.entries(first)) if (ABILITIES.includes(k as Ability) && typeof v === "number") fixed[k as Ability] = v;
  const ch = first.choose;
  const choose = ch?.from ? { count: ch.count ?? 1, amount: ch.amount ?? 1, from: (ch.from as string[]).filter((a) => ABILITIES.includes(a as Ability)) as Ability[] } : undefined;
  if (!Object.keys(fixed).length && !choose) return undefined;
  return { fixed, ...(choose?.from.length ? { choose } : {}) };
}

/** Race + unnamed subrace increases both apply: add fixed values, keep the first choice. */
function mergeAbility(a: Raw[] | undefined, b: Raw[] | undefined): Raw[] | undefined {
  if (!a?.length) return b;
  if (!b?.length) return a;
  const out: Raw = { ...a[0] };
  for (const [k, v] of Object.entries(b[0])) out[k] = typeof v === "number" && typeof out[k] === "number" ? out[k] + v : (out[k] ?? v);
  return [out];
}

const raceTraits = (entries: unknown, R?: Map<string, string>) =>
  ((entries ?? []) as Raw[])
    .filter((e) => e && typeof e === "object" && e.name && !FLAVOR_TRAITS.has(lc(e.name)))
    .map((e) => enrichFeature({ name: renderTags(e.name, R), description: renderEntries(e.entries ?? [], R) }));

/**
 * Species. 2024: lineages from `_versions`. 2014: subraces from the separate `subrace` list
 * (unnamed subraces hold base data and are merged into the race), and ability increases come
 * from race + subrace. In 2024 mode, legacy races' increases are dropped (2024 puts them on backgrounds).
 */
export function convertRaces(races: Raw[], core: CoreIndex, subraces: Raw[] = []): Entity[] {
  const out: Entity[] = [];
  const edition = core.edition ?? "2024";
  const resolved = resolveCopies(races, (a, r) => a.name === r.name && a.source === r.source);
  for (const r0 of pickVersions(resolved, (x) => lc(x.name), edition)) {
    if (skipEntry(r0, "species", core)) continue;
    const subs = edition === "2014" ? subraces.filter((s) => s.raceName === r0.name && s.raceSource === r0.source && (!core.srdMode || isSrd(s, core))) : [];
    // Unnamed subraces carry base data for the race (e.g. Human's +1 to all).
    const base = subs.find((s) => !s.name);
    const r = base ? { ...r0, ability: mergeAbility(r0.ability, base.ability), entries: [...(r0.entries ?? []), ...(base.entries ?? [])] } : r0;
    const size = (r.size ?? ["M"]).map((s: string) => SIZES[s]).filter(Boolean);
    const variants = [
      ...expandVersions(r._versions).map((v) => {
        const short = v.name.includes(";") ? v.name.split(";").pop()!.trim() : v.name;
        return { id: slugify(short), name: short, ...variantTraits(v._mod) };
      }),
      ...subs
        .filter((s) => s.name)
        .map((s) => {
          const bonuses = abilityBonusesOf(s.ability);
          return { id: slugify(`${s.name} ${r0.name}`), name: `${s.name} ${r0.name}`, traits: raceTraits(s.entries, core.spellRenames), replaces: [], ...(bonuses ? { abilityBonuses: bonuses } : {}) };
        }),
    ];
    const traits = raceTraits(r.entries, core.spellRenames);
    if (edition === "2014" && !core.srdMode) giveLanguages(traits, r);
    const bonuses = edition === "2014" ? abilityBonusesOf(r.ability) : undefined;
    const name = displayName(r0, core);
    out.push({
      kind: "species",
      id: slugify(name),
      name,
      ...(bonuses ? { abilityBonuses: bonuses } : {}),
      description: (r.creatureTypes ?? []).length ? `Creature type: ${r.creatureTypes.map(titleCase).join(", ")}.` : "",
      tags: [String(r.source)],
      size: size.length ? size : ["medium"],
      speed: typeof r.speed === "number" ? r.speed : typeof r.speed?.walk === "number" ? r.speed.walk : 30,
      traits,
      skillProficiencies: skillsFrom(r.skillProficiencies).fixed,
      ...(skillsFrom(r.skillProficiencies).choice ? { skillChoices: skillsFrom(r.skillProficiencies).choice } : {}),
      ...(hpPerLevelFromText(traits.map((t: Raw) => t.description).join("\n")) ? { hpBonusPerLevel: hpPerLevelFromText(traits.map((t: Raw) => t.description).join("\n")) } : {}),
      variants,
      grantedSpells: grantedSpellsOf(r.additionalSpells, core, {
        // additionalSpells entries are named after the lineage ("Drow" -> "Drow Lineage").
        variantFor: (name) => variants.find((v: { id: string; name: string }) => v.name.toLowerCase().includes(name.toLowerCase()))?.id,
      }),
    });
  }
  return out;
}

/**
 * Languages a 2014 species gives outside its rules text: named in its data only, or, for the ones made to swap
 * lineages, the book's general rule (Common and one other). In 2024 they come from the ruleset instead.
 */
function giveLanguages(traits: Raw[], r: Raw): void {
  if (traits.some((x) => languagesFromText(x.description))) return;
  const languages = languagesOf(r.languageProficiencies) ?? (r.lineage ? { fixed: ["Common"], choose: { count: 1, from: [], fromCategories: [] } } : undefined);
  if (!languages) return;
  const own = traits.find((x) => /^languages?$/i.test(x.name));
  if (own) own.languages = languages;
  else traits.push({ name: "Languages", description: "", languages });
}

/** the community data format `_versions`, with `_abstract` templates expanded per `_implementations` ({{color}} -> "Black"). */
function expandVersions(versions: Raw[] | undefined): Raw[] {
  const out: Raw[] = [];
  for (const v of versions ?? []) {
    if (!v._abstract) {
      if (v.name) out.push(v);
      continue;
    }
    for (const impl of v._implementations ?? []) {
      const vars: Record<string, string> = impl._variables ?? {};
      const filled = JSON.parse(JSON.stringify(v._abstract).replace(/\{\{(\w+)\}\}/g, (_m, k) => vars[k] ?? k));
      if (filled.name) out.push(filled);
    }
  }
  return out;
}

/** A version's `_mod` on entries -> the variant's own traits + the base trait names it replaces or removes. */
function variantTraits(mod: Raw | undefined) {
  const traits: { name: string; description: string }[] = [];
  const replaces: string[] = [];
  const ops = mod?.entries ? (Array.isArray(mod.entries) ? mod.entries : [mod.entries]) : [];
  for (const op of ops) {
    if (op.mode === "replaceArr" && op.replace) replaces.push(String(op.replace));
    if (op.mode === "removeArr") replaces.push(...[op.names ?? []].flat().map(String));
    for (const item of [op.items ?? []].flat()) {
      if (item && typeof item === "object" && item.name) traits.push({ name: renderTags(item.name), description: renderEntries(item.entries ?? []) });
    }
  }
  return { traits, replaces };
}

/** The languages a book's own text lists: "Languages: Choose one of Elvish, Giant, or Moth Song". */
function languagesListed(entries: unknown): string[] {
  const m = /"name":"Languages?:?","entry":"Choose (?:one|two|three) of ([^"]+)"/.exec(JSON.stringify(entries ?? []));
  return m ? m[1].split(/,\s*(?:or\s+)?|\s+or\s+/).map((x) => renderTags(x.trim())) : [];
}

/**
 * Languages a background or feat gives. The first alternative is used. The data calls a book's own languages
 * "other": in a choice they're read from the text (`entries`), elsewhere they're left out.
 */
function languagesOf(list: Raw[] | undefined, entries?: unknown) {
  const first = list?.[0];
  if (!first) return undefined;
  const fixed = Object.keys(first)
    .filter((k) => first[k] === true && k !== "other")
    .map(titleCase);
  const given = (first.choose?.from ?? []) as string[];
  const listed = given.includes("other") ? languagesListed(entries) : [];
  const from = listed.length ? listed : given.filter((x) => x !== "other").map(titleCase);
  const any = Number(first.anyStandard ?? 0) + Number(first.any ?? 0);
  const count = any + (from.length ? Number(first.choose.count ?? 1) : 0);
  if (!fixed.length && !count) return undefined;
  // A choice from a list along with free ones becomes free ones: a grant holds one choice.
  return { fixed, ...(count ? { choose: { count, from: any ? [] : from, fromCategories: [] } } : {}) };
}

// ---------- backgrounds ----------

function featFromKey(key: string, core: CoreIndex): { ref: string; note?: string } {
  const [namePart] = key.split("|");
  const [name, note] = namePart.split(";").map((s) => s.trim());
  const id = slugify(name);
  return { ref: core.ids.has(`feat:${id}`) ? `${core.packId}:${id}` : id, ...(note ? { note: titleCase(note) } : {}) };
}

/**
 * 2014 backgrounds list their feature as an entry named "Feature: Name"; a variant adds its own, named like
 * "<Place> Feature: <Name>" (kept as "<Name> (<Place>)").
 */
export function backgroundFeatures(b: Raw, core: CoreIndex): { name: string; description: string }[] {
  const FEATURE = /^(.*?)\s*\bfeature:\s*/i;
  return (b.entries ?? [])
    .filter((e: unknown): e is Raw => !!e && typeof e === "object" && typeof (e as Raw).name === "string" && FEATURE.test((e as Raw).name))
    .map((e: Raw) => {
      const where = FEATURE.exec(e.name)?.[1]?.trim();
      const name = renderTags(e.name.replace(FEATURE, ""));
      return { name: where ? `${name} (${renderTags(where)})` : name, description: renderEntries(e.entries ?? [], core.spellRenames) };
    });
}

export function convertBackgrounds(backgrounds: Raw[], core: CoreIndex): Entity[] {
  const out: Entity[] = [];
  const resolved = resolveCopies(backgrounds, (a, r) => a.name === r.name && a.source === r.source);
  for (const b of pickVersions(resolved, (x) => lc(x.name), core.edition)) {
    if (skipEntry(b, "background", core)) continue;
    const abilityFrom: string[] = b.ability?.[0]?.choose?.weighted?.from ?? b.ability?.[0]?.choose?.from ?? [];
    const featKey = Object.keys(b.feats?.[0] ?? {})[0];
    const feat = featKey ? featFromKey(featKey, core) : undefined;
    const keys = (o: Raw | undefined) => Object.keys(o ?? {}).filter((k) => o![k] === true);
    out.push({
      kind: "background",
      ...(startingEquipmentOf(b.startingEquipment) ? { startingEquipment: startingEquipmentOf(b.startingEquipment) } : {}),
      id: slugify(displayName(b, core)),
      name: displayName(b, core),
      description: renderEntries(
        (b.entries ?? []).filter((e: unknown) => typeof e === "string"),
        core.spellRenames,
      ),
      tags: [String(b.source)],
      abilityOptions: abilityFrom.filter((a) => ABILITIES.includes(a as Ability)) as Ability[],
      skillProficiencies: skillsFrom(b.skillProficiencies).fixed,
      toolProficiencies: keys(b.toolProficiencies?.[0]).map(titleCase),
      ...(languagesOf(b.languageProficiencies, b.entries) ? { languages: languagesOf(b.languageProficiencies, b.entries) } : {}),
      features: backgroundFeatures(b, core),
      ...(feat ? { featRef: feat.ref } : {}),
      ...(feat?.note ? { featNote: feat.note } : {}),
    });
  }
  return out;
}

// ---------- feats ----------

function prerequisiteText(pre: Raw[] | undefined): string | undefined {
  if (!pre?.length) return undefined;
  const one = (p: Raw): string[] => {
    const parts: string[] = [];
    if (p.level) parts.push(`Level ${typeof p.level === "number" ? p.level : p.level.level}+`);
    if (p.ability)
      parts.push(
        p.ability
          .map((a: Raw) =>
            Object.entries(a)
              .map(([k, v]) => `${k.toUpperCase()} ${v}+`)
              .join(" and "),
          )
          .join(" or "),
      );
    if (p.race) parts.push(p.race.map((r: Raw) => titleCase(r.name ?? "")).join(" or "));
    if (p.feat) parts.push(p.feat.map((f: string) => titleCase(f.split("|")[0])).join(" or "));
    if (p.spellcasting || p.spellcasting2020 || p.spellcastingFeature) parts.push("Spellcasting or Pact Magic feature");
    if (p.proficiency)
      parts.push(
        p.proficiency
          .map((o: Raw) =>
            Object.entries(o)
              .map(([k, v]) => `${titleCase(String(v))} ${k} proficiency`)
              .join(", "),
          )
          .join(" or "),
      );
    if (p.background) parts.push(p.background.map((b: Raw) => titleCase(b.name ?? "")).join(" or "));
    if (p.feature) parts.push(p.feature.map((f: string) => titleCase(f)).join(" or "));
    if (p.campaign) parts.push(`${p.campaign.join(" or ")} campaign`);
    if (p.pact) parts.push(`Pact of the ${titleCase(String(p.pact))}`);
    if (p.spell) parts.push(p.spell.map((x: Raw | string) => (typeof x === "string" ? titleCase(x.split("|")[0].split("#")[0]) : (x.entrySummary ?? x.entry ?? ""))).join(" or "));
    if (p.optionalfeature) parts.push(p.optionalfeature.map((x: string) => titleCase(x.split("|")[0])).join(" or "));
    if (p.item) parts.push(p.item.map((x: string) => titleCase(x.split("|")[0])).join(" or "));
    if (p.otherSummary?.entry) parts.push(renderTags(p.otherSummary.entry));
    else if (p.other) parts.push(renderTags(p.other));
    return parts;
  };
  return (
    pre
      .map((p) => one(p).join(", "))
      .filter(Boolean)
      .join("; or ") || undefined
  );
}

/** the community data format feat `ability` -> Weaver abilityIncrease. The first alternative is used (ASI: +2 to one, or +1 to two). */
function abilityIncreaseOf(f: Raw) {
  const first = f.ability?.[0];
  if (!first) return undefined;
  const cap = typeof first.max === "number" ? first.max : 20;
  if (first.choose) {
    const from = (first.choose.from ?? ABILITIES).filter((a: string) => ABILITIES.includes(a as Ability)) as Ability[];
    const amount = first.choose.amount ?? 1;
    const count = first.choose.count ?? 1;
    return { from, points: amount * count, maxPerAbility: amount, cap };
  }
  const fixed = Object.entries(first).filter(([a, v]) => ABILITIES.includes(a as Ability) && typeof v === "number") as [Ability, number][];
  if (!fixed.length) return undefined;
  return { from: fixed.map(([a]) => a), points: fixed.reduce((n, [, v]) => n + v, 0), maxPerAbility: Math.max(...fixed.map(([, v]) => v)), cap };
}

/** Structured requirements from the community data format prerequisite alternatives. */
function featRequirements(pre: Raw[] | undefined) {
  if (!pre?.length) return {};
  const levels = pre.map((p) => (typeof p.level === "number" ? p.level : p.level?.level)).filter((n): n is number => typeof n === "number");
  const mins: Partial<Record<Ability, number>> = {};
  let abilityOptions = 0;
  for (const p of pre) {
    for (const a of p.ability ?? []) {
      for (const [k, v] of Object.entries(a)) {
        if (ABILITIES.includes(k as Ability) && typeof v === "number") {
          mins[k as Ability] = v;
          abilityOptions++;
        }
      }
    }
  }
  const feature = pre.flatMap((p) => p.feature ?? [])[0];
  return {
    ...(levels.length ? { minLevel: Math.min(...levels) } : {}),
    ...(abilityOptions ? { abilityMinimum: mins } : {}),
    ...(abilityOptions > 1 ? { abilityMinimumAny: true } : {}),
    ...(feature ? { requiresFeature: String(feature) } : {}),
    ...(pre.some((p) => p.spellcasting || p.spellcasting2020 || p.spellcastingFeature) ? { requiresSpellcasting: true } : {}),
  };
}

/** Skill picks a feat gives (Skilled: three skills or tools -> 3 skills). Tools are left to the player. */
function featSkillGrant(f: Raw) {
  for (const src of [...(f.skillProficiencies ?? []), ...(f.skillToolLanguageProficiencies ?? [])]) {
    const choose = Array.isArray(src.choose) ? src.choose[0] : src.choose;
    if (choose?.count && (choose.from ?? []).some((x: string) => /skill/i.test(x) || skillName(x))) {
      const from = (choose.from ?? []).map((x: string) => skillName(x)).filter(Boolean) as string[];
      return { count: choose.count, from: (choose.from ?? []).includes("anySkill") ? [] : from };
    }
    if (typeof src.any === "number") return { count: src.any, from: [] };
  }
  return undefined;
}

/** `srdOnly`: build the core (SRD entries only, SRD names). Otherwise: user import, skipping what the core has. */
export function convertFeats(feats: Raw[], core: CoreIndex, opts: { srdOnly?: boolean } = {}): Entity[] {
  const out: Entity[] = [];
  const ctx: CoreIndex = { ...core, srdMode: core.srdMode || opts.srdOnly };
  for (const f of pickVersions(feats, (x) => lc(x.name), core.edition)) {
    if (skipEntry(f, "feat", ctx)) continue;
    const name = displayName(f, ctx);
    const prerequisite = prerequisiteText(f.prerequisite);
    const increase = abilityIncreaseOf(f);
    const hp = hpPerLevelFromText(renderEntries(f.entries ?? []));
    out.push({
      kind: "feat",
      id: slugify(name),
      name,
      description: renderEntries(f.entries ?? [], core.spellRenames),
      tags: [String(f.source)],
      // 2014 feats have no category: they are all taken at Ability Score Improvement levels.
      ...(f.category ? { category: FEAT_CATEGORY[f.category] ?? String(f.category) } : core.edition === "2014" ? { category: "general" } : {}),
      ...(prerequisite ? { prerequisite: prerequisite.slice(0, 500) } : {}),
      ...(hp ? { hpBonusPerLevel: hp } : {}),
      ...featRequirements(f.prerequisite),
      ...(increase ? { abilityIncrease: increase } : {}),
      repeatable: !!f.repeatable,
      ...(featSkillGrant(f) ? { grants: { skills: featSkillGrant(f) } } : {}),
      ...(languagesOf(f.languageProficiencies) ? { languages: languagesOf(f.languageProficiencies) } : {}),
      grantedSpells: grantedSpellsOf(f.additionalSpells, core),
    });
  }
  return out;
}

// ---------- optional features (invocations, metamagic, maneuvers, ...) ----------

export function convertOptionalFeatures(list: Raw[], opts: { srdOnly: boolean; core?: CoreIndex }): Entity[] {
  const out: Entity[] = [];
  const ctx: CoreIndex = { packId: "", names: new Set(), ids: new Set(), ...opts.core, srdMode: opts.core?.srdMode || opts.srdOnly };
  for (const o of pickVersions(list, (x) => lc(x.name), ctx.edition)) {
    if (skipEntry(o, "optional-feature", ctx)) continue;
    const name = displayName(o, ctx);
    const levelPre = (o.prerequisite ?? []).map((p: Raw) => p.level).find(Boolean);
    const minLevel = typeof levelPre === "number" ? levelPre : levelPre?.level;
    // Everything except the level goes into the text prerequisite.
    const rest = (o.prerequisite ?? []).map((p: Raw) => {
      const { level: _l, ...other } = p;
      void _l;
      return other;
    });
    const prerequisite = prerequisiteText(rest.filter((p: Raw) => Object.keys(p).length));
    out.push({
      kind: "optional-feature",
      id: slugify(name),
      name,
      description: renderEntries(o.entries ?? [], ctx.spellRenames),
      tags: [String(o.source)],
      featureTypes: o.featureType.map(String),
      ...(minLevel ? { minLevel } : {}),
      ...(levelPre?.class?.name ? { minLevelClass: lc(levelPre.class.name) } : {}),
      ...(prerequisite ? { prerequisite: prerequisite.slice(0, 500) } : {}),
      repeatable: !!o.repeatable || JSON.stringify(o.entries ?? []).includes('"name":"Repeatable"'),
    });
  }
  return out;
}
