import { t, msg } from "../i18n";
import { searchKey } from "./lore";
import type { EntityKind, LanguageGrant } from "./schema";
/**
 * Rulesets as data. A pack declares the ruleset it's written for (`manifest.ruleset`, any id) and may list
 * others it also works with (`manifest.compatibleWith`). Characters use one ruleset and only see packs for it.
 *
 * Rules that differ between editions are flags here, not code branches, so a new revision ("5e-2026") or a
 * homebrew ruleset is one more entry (or nothing at all: unknown ids get the newest rules as defaults).
 */
export interface RulesetDef {
  id: string;
  name: string;
  /** What sets it apart, in a line, for who has to choose one. */
  about?: string;
  /** Where creation-time ability increases come from: the background (2024) or the species (2014). */
  abilityIncreases: "background" | "species";
  /** Languages every character knows, and how many they choose. */
  languages?: LanguageGrant;
  /** Bundled core pack, if Weaver ships one for this ruleset. */
  corePackId?: string;
  /** A shield worn without training spoils rolls and spells as armor does (2014). Otherwise it only gives no Armor Class. */
  shieldsAsArmor?: boolean;
  /** How the community-format importer reads data for this ruleset. */
  dataFiles?: { edition: "2014" | "2024" };
  /** How to expand this ruleset: what an expansion pack may add and the steps to write one. */
  authoring?: Authoring;
  /** The ruleset this one builds on: every pack for that one also works in this one. */
  basedOn?: string;
}

/** What the Workshop offers for a ruleset: the kinds of entry that make sense in it, and a short how-to. */
export interface Authoring {
  kinds: EntityKind[];
  /** Kind first offered when making a new entry. */
  firstKind: EntityKind;
  /** Plain steps, shown in the Workshop for packs of this ruleset. */
  steps: string[];
}

/** Entry kinds of a class-based 5e ruleset. */
export const CLASS_KINDS: EntityKind[] = [
  "class",
  "subclass",
  "species",
  "background",
  "feat",
  "optional-feature",
  "spell",
  "item",
  "condition",
  "language",
  "creature",
  "rule",
  "table",
  "lore",
  "adventure",
];
/** Entry kinds that work in a game system defined by a pack (no classes, species or spells). */
export const SYSTEM_KINDS: EntityKind[] = ["system", "feat", "item", "condition", "creature", "rule", "table", "lore", "adventure"];

const DND_STEPS = [
  msg("Start a pack for this ruleset. It builds on the core rules, so your entries can point at its classes, spells and items."),
  msg("Add entries: a subclass for a core class, a species, spells, items, creatures. Start from a template or copy an existing entry."),
  msg("Check the pack; fix errors, then raise the version when you share a new release."),
  msg("Export it. Players add the file in Packs and pick this ruleset on their characters."),
];
const SYSTEM_STEPS = [
  msg("Start a pack with your own ruleset id. It doesn't depend on the 5e core rules."),
  msg("Add one Game system entry that says what a character has: stats, tracks, rolls, steps."),
  msg("Add feats, items, conditions and creatures for it. Features use a category that matches a group of the system."),
  msg("Check the pack, then export it. Expansions of your system are packs with the same ruleset id."),
];

/** 2024: Common and two standard languages. 2014: Common; the rest comes from the species and background. */
const LANGUAGES_2024: LanguageGrant = { fixed: ["Common"], choose: { count: 2, from: [], fromCategories: ["standard"] } };
const LANGUAGES_2014: LanguageGrant = { fixed: ["Common"] };

export const RULESETS: RulesetDef[] = [
  {
    id: "5e-2024",
    name: "5th Edition (2024 rules)",
    about: msg("The newest rules. Your background shapes your abilities."),
    abilityIncreases: "background",
    languages: LANGUAGES_2024,
    corePackId: "srd-5-2",
    dataFiles: { edition: "2024" },
    authoring: { kinds: CLASS_KINDS, firstKind: "subclass", steps: [...DND_STEPS, msg("2024 rules: backgrounds give the ability score increases and an origin feat.")] },
  },
  {
    id: "5e-2014",
    name: "5th Edition (2014 rules)",
    about: msg("The older rules, still played at many tables. Your species shapes your abilities."),
    abilityIncreases: "species",
    languages: LANGUAGES_2014,
    corePackId: "srd-5-1",
    shieldsAsArmor: true,
    dataFiles: { edition: "2014" },
    authoring: { kinds: CLASS_KINDS, firstKind: "subclass", steps: [...DND_STEPS, msg("2014 rules: species give the ability score increases; backgrounds give skills and equipment.")] },
  },
];

/** The ruleset new characters start with. */
export const DEFAULT_RULESET = "5e-2024";

/** What a pack can say about the ruleset it defines (see `rulesetInfo` in the pack manifest). */
interface DefiningManifest {
  id: string;
  name: string;
  description?: string;
  ruleset: string;
  rulesetInfo?: { name?: string; basedOn?: string; abilityIncreases?: "background" | "species"; languages?: LanguageGrant };
}

/** Rulesets people made, from the packs that define them. Set by the app whenever the packs change. */
let custom = new Map<string, DefiningManifest>();

/** Reads the rulesets the user's packs define (a pack whose id is its ruleset id, with `rulesetInfo`). */
export function defineRulesets(manifests: { id: string; name: string; description?: string; ruleset: string; rulesetInfo?: DefiningManifest["rulesetInfo"] }[]): void {
  custom = new Map(manifests.filter((m) => m.id === m.ruleset && m.rulesetInfo && !RULESETS.some((r) => r.id === m.id)).map((m) => [m.id, m]));
}

/** Known definition, or defaults for an id only packs know about (newest rules, its id as name). */
export function rulesetDef(id: string, depth = 0): RulesetDef {
  const known = RULESETS.find((r) => r.id === id);
  if (known) return known;
  const m = custom.get(id);
  if (!m?.rulesetInfo) return { id, name: id, abilityIncreases: "background", languages: LANGUAGES_2024 };
  const info = m.rulesetInfo;
  // A variant takes what it doesn't say from the ruleset it builds on: its core pack, data files, how to expand it.
  const base = info.basedOn && info.basedOn !== id && depth < 8 ? rulesetDef(info.basedOn, depth + 1) : undefined;
  return {
    id,
    name: info.name ?? m.name,
    ...(m.description ? { about: m.description } : {}),
    abilityIncreases: info.abilityIncreases ?? base?.abilityIncreases ?? "background",
    languages: info.languages ?? base?.languages ?? LANGUAGES_2024,
    ...(base?.shieldsAsArmor ? { shieldsAsArmor: true } : {}),
    ...(base?.corePackId ? { corePackId: base.corePackId } : {}),
    ...(base?.dataFiles ? { dataFiles: base.dataFiles } : {}),
    ...(base?.authoring ? { authoring: base.authoring } : {}),
    ...(info.basedOn ? { basedOn: info.basedOn } : {}),
  };
}

/** The rulesets this one builds on, nearest first (a variant of a variant of 5e: the variant, then 5e). */
export function rulesetBases(id: string): string[] {
  const out: string[] = [];
  for (let b = rulesetDef(id).basedOn; b && b !== id && !out.includes(b) && out.length < 8; b = rulesetDef(b).basedOn) out.push(b);
  return out;
}

/** Every ruleset that has at least one pack, known ones first. */
export function availableRulesets(manifests: { id?: string; ruleset: string; compatibleWith?: string[]; name?: string; description?: string }[]): RulesetDef[] {
  const ids = new Set(manifests.flatMap((m) => [m.ruleset, ...(m.compatibleWith ?? [])]));
  // A homebrew system has no entry above: name it after the pack that defines it.
  const named = (id: string): RulesetDef => {
    if (custom.has(id)) return rulesetDef(id);
    const own = manifests.find((m) => m.ruleset === id && m.id === id) ?? manifests.find((m) => m.ruleset === id && m.name);
    return { ...rulesetDef(id), name: own?.name ?? id, ...(own?.description ? { about: own.description } : {}) };
  };
  return [
    ...RULESETS.filter((r) => ids.has(r.id)),
    ...[...ids]
      .filter((id) => !RULESETS.some((r) => r.id === id))
      .sort()
      .map(named),
  ];
}

/** For a long list: those in `used` first, in that order, then the known ones and the rest by name. */
export function usedFirst(rulesets: RulesetDef[], used: string[]): RulesetDef[] {
  const place = (r: RulesetDef) => {
    const n = used.indexOf(r.id);
    return n >= 0 ? n : used.length + (RULESETS.some((x) => x.id === r.id) ? 0 : 1);
  };
  return [...rulesets].sort((a, b) => place(a) - place(b) || (place(a) > used.length ? a.name.localeCompare(b.name) : 0));
}

/** Every word of the search is in its name or what it says about itself, whatever the accents and capitals. */
export function matchesRuleset(r: { name: string; about?: string }, query: string): boolean {
  const text = searchKey(`${r.name} ${r.about ?? ""}`);
  return searchKey(query)
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/** Does a pack apply to characters of this ruleset? */
export function packFitsRuleset(m: { ruleset: string; compatibleWith?: string[] }, ruleset: string): boolean {
  const fits = (r: string) => m.ruleset === r || (m.compatibleWith ?? []).includes(r);
  // Packs for the ruleset a variant builds on work in the variant too.
  return fits(ruleset) || rulesetBases(ruleset).some(fits);
}

/** The ruleset's name in the interface language ("5th Edition (2024 rules)"). */
export const rulesetName = (id: string) => t(rulesetDef(id).name);
/** Short form for tight spaces ("2024 rules"). */
export const rulesetShort = (id: string) => {
  const year = /\d{4}/.exec(rulesetDef(id).name)?.[0];
  return year ? t("{year} rules", { year }) : rulesetName(id);
};

/** Where a ruleset's expansion rules came from: a pack that declares them, or the built-in defaults. */
export type AuthoringSource = "pack" | "builtin";

/**
 * What an expansion of a ruleset may contain. A pack that defines the ruleset can declare it (`manifest.authoring`,
 * the pack whose id is the ruleset id first); otherwise a game system (`hasSystem`) means system kinds, a known
 * ruleset uses its own list, and anything else gets the class-based kinds.
 */
export function authoringFor(
  id: string,
  hasSystem: boolean,
  manifests: { id: string; ruleset: string; authoring?: { kinds?: EntityKind[]; steps: string[] } }[] = [],
): Authoring & { source: AuthoringSource } {
  const declared = [...manifests.filter((m) => m.ruleset === id && m.authoring)].sort((a, b) => Number(b.id === id) - Number(a.id === id))[0]?.authoring;
  const base = hasSystem
    ? { kinds: SYSTEM_KINDS, firstKind: "feat" as EntityKind, steps: SYSTEM_STEPS }
    : (rulesetDef(id).authoring ?? { kinds: CLASS_KINDS, firstKind: "subclass" as EntityKind, steps: DND_STEPS });
  if (!declared) return { ...base, source: "builtin" };
  const kinds = declared.kinds ?? base.kinds;
  return { kinds, firstKind: kinds.includes(base.firstKind) ? base.firstKind : kinds[0], steps: declared.steps.length ? declared.steps : base.steps, source: "pack" };
}
