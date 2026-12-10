import { t, msg } from "../i18n";
import type { EntityKind } from "./schema";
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
  /** Where creation-time ability increases come from: the background (2024) or the species (2014). */
  abilityIncreases: "background" | "species";
  /** Bundled core pack, if Weaver ships one for this ruleset. */
  corePackId?: string;
  /** How the community-format importer reads data for this ruleset. */
  dataFiles?: { edition: "2014" | "2024" };
  /** How to expand this ruleset: what an expansion pack may add and the steps to write one. */
  authoring?: Authoring;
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
export const CLASS_KINDS: EntityKind[] = ["class", "subclass", "species", "background", "feat", "optional-feature", "spell", "item", "condition", "creature", "rule", "lore"];
/** Entry kinds that work in a game system defined by a pack (no classes, species or spells). */
export const SYSTEM_KINDS: EntityKind[] = ["system", "feat", "item", "condition", "creature", "rule", "lore"];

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

export const RULESETS: RulesetDef[] = [
  {
    id: "5e-2024",
    name: "5th Edition (2024 rules)",
    abilityIncreases: "background",
    corePackId: "srd-5-2",
    dataFiles: { edition: "2024" },
    authoring: { kinds: CLASS_KINDS, firstKind: "subclass", steps: [...DND_STEPS, msg("2024 rules: backgrounds give the ability score increases and an origin feat.")] },
  },
  {
    id: "5e-2014",
    name: "5th Edition (2014 rules)",
    abilityIncreases: "species",
    corePackId: "srd-5-1",
    dataFiles: { edition: "2014" },
    authoring: { kinds: CLASS_KINDS, firstKind: "subclass", steps: [...DND_STEPS, msg("2014 rules: species give the ability score increases; backgrounds give skills and equipment.")] },
  },
];

/** The ruleset new characters start with. */
export const DEFAULT_RULESET = "5e-2024";

/** Known definition, or defaults for an id only packs know about (newest rules, its id as name). */
export function rulesetDef(id: string): RulesetDef {
  return RULESETS.find((r) => r.id === id) ?? { id, name: id, abilityIncreases: "background" };
}

/** Every ruleset that has at least one pack, known ones first. */
export function availableRulesets(manifests: { id?: string; ruleset: string; compatibleWith?: string[]; name?: string }[]): RulesetDef[] {
  const ids = new Set(manifests.flatMap((m) => [m.ruleset, ...(m.compatibleWith ?? [])]));
  // A homebrew system has no entry above: name it after the pack that defines it.
  const named = (id: string): RulesetDef => ({ ...rulesetDef(id), name: (manifests.find((m) => m.ruleset === id && m.id === id) ?? manifests.find((m) => m.ruleset === id && m.name))?.name ?? id });
  return [
    ...RULESETS.filter((r) => ids.has(r.id)),
    ...[...ids]
      .filter((id) => !RULESETS.some((r) => r.id === id))
      .sort()
      .map(named),
  ];
}

/** Does a pack apply to characters of this ruleset? */
export const packFitsRuleset = (m: { ruleset: string; compatibleWith?: string[] }, ruleset: string) => m.ruleset === ruleset || (m.compatibleWith ?? []).includes(ruleset);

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
