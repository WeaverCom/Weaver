/**
 * What a campaign's GM forbids or requires, entry by entry: "no Artificer", "everyone is a Mystic", "no
 * College of Swords". It works on entries of any pack, so nothing here knows any of them by name.
 *
 * - Not allowed: players' lists don't offer it. A character that already has it must choose something else.
 * - Required: species, backgrounds and subclasses offer only the required ones of their kind (for a subclass,
 *   of its class); for classes, every character needs levels in one of them and may add other classes.
 *
 * Refs always resolve, whatever the rules: sheets keep working, and the GM sees and hands out everything.
 * The GM can make an exception for one character, kept with the other decisions in Campaign.mixes.
 */
import { z } from "zod";
import type { Campaign } from "./campaign";
import { abilityGenOf, type Character } from "./character";
import type { ChoiceSection } from "./choices";
import { qualify, type ContentRegistry, type IndexedEntity } from "./registry";

export const RULED_KINDS = ["class", "subclass", "species", "background", "feat", "optional-feature", "spell", "item"] as const;
export type RuledKind = (typeof RULED_KINDS)[number];
/** Kinds every character has, so asking for one of them can always be met. */
export const REQUIRABLE_KINDS: readonly RuledKind[] = ["class", "subclass", "species", "background"];

export const ContentRule = z.object({
  rule: z.enum(["banned", "required"]),
  kind: z.enum(RULED_KINDS),
  /** For players who don't have the pack. */
  name: z.string().max(200),
  /** Subclasses: the class they belong to. */
  classRef: z.string().max(300).optional(),
});
export type ContentRule = z.infer<typeof ContentRule>;
export type ContentRules = Record<string, ContentRule>;

type Ruled = { rules: Pick<Campaign["rules"], "entries" | "abilityMethods">; mixes: Campaign["mixes"] };

const isRuled = (kind: string): kind is RuledKind => (RULED_KINDS as readonly string[]).includes(kind);
const classOf = (e: IndexedEntity) => (e.kind === "subclass" ? qualify(e.classRef, e.packId) : undefined);

/** The rule for an entry, as the GM sets it. */
export function ruleFor(e: IndexedEntity, rule: ContentRule["rule"]): ContentRule | undefined {
  if (!isRuled(e.kind) || (rule === "required" && !REQUIRABLE_KINDS.includes(e.kind))) return undefined;
  const classRef = classOf(e);
  return { rule, kind: e.kind, name: e.name.slice(0, 200), ...(classRef ? { classRef } : {}) };
}

export const requiredOf = (rules: ContentRules, kind: RuledKind, classRef?: string): [string, ContentRule][] =>
  Object.entries(rules).filter(([, r]) => r.rule === "required" && r.kind === kind && (kind !== "subclass" || r.classRef === classRef));

/** Whether the rules allow having this entry. A missing required class isn't about any one entry (see ruleBreaks). */
function permitted(rules: ContentRules, ref: string, kind: string, classRef?: string): boolean {
  if (rules[ref]) return rules[ref].rule === "required";
  if (kind !== "species" && kind !== "background" && kind !== "subclass") return true;
  return requiredOf(rules, kind, classRef).length === 0;
}

const excepted = (c: Character, campaign: Ruled, key: string) => campaign.mixes[c.id]?.[key] === "approved";

const cache = new WeakMap<ContentRegistry, { c: Character; campaign: Ruled; reg: ContentRegistry }>();

/** The registry with lists that offer only what the campaign lets this character choose. */
export function offeredTo(reg: ContentRegistry, c: Character, campaign: Ruled | undefined): ContentRegistry {
  if (!campaign || !Object.keys(campaign.rules.entries).length) return reg;
  const last = cache.get(reg);
  if (last && last.c === c && last.campaign === campaign) return last.reg;
  const rules = campaign.rules.entries;
  // The first class has to be a required one; later levels may add others.
  const firstClass = c.classes.length === 0 && requiredOf(rules, "class").length > 0;
  const offered = reg.withOffer((e) => {
    if (!isRuled(e.kind)) return true;
    if (excepted(c, campaign, e.ref)) return true;
    if (firstClass && e.kind === "class" && rules[e.ref]?.rule !== "required") return false;
    return permitted(rules, e.ref, e.kind, classOf(e));
  });
  cache.set(reg, { c, campaign, reg: offered });
  return offered;
}

export interface RuleBreak {
  /** Where the GM's exception is kept (Campaign.mixes): the entry's ref, or what the rule is about. */
  key: string;
  section: ChoiceSection;
  /** entry: has something it may not have. class: lacks a required class. method: ability scores made another way. */
  why: "entry" | "class" | "method";
  /** The entry's name (entry), or the names of the required classes (class). */
  names: string[];
  ref?: string;
  /** The GM made an exception. */
  excepted: boolean;
}

/** Where a character's choices go against the campaign's rules, exceptions included. */
export function ruleBreaks(c: Character, reg: ContentRegistry, campaign: Ruled): RuleBreak[] {
  const rules = campaign.rules.entries;
  const out: RuleBreak[] = [];
  const add = (b: Omit<RuleBreak, "excepted">) => {
    if (!out.some((x) => x.key === b.key)) out.push({ ...b, excepted: excepted(c, campaign, b.key) });
  };
  // Items aren't checked: the GM may have handed one out.
  const has = (ref: string | undefined, kind: RuledKind, section: ChoiceSection, classRef?: string) => {
    if (ref && !permitted(rules, ref, kind, classRef)) add({ key: ref, ref, section, why: "entry", names: [reg.get(ref)?.name ?? rules[ref]?.name ?? ref] });
  };
  has(c.speciesRef, "species", "basics");
  has(c.backgroundRef, "background", "background");
  for (const cl of c.classes) {
    has(cl.classRef, "class", "classes");
    has(cl.subclassRef, "subclass", "classes", cl.classRef);
  }
  for (const f of c.feats) has(f.ref, "feat", "feats");
  // Fighting styles are feats in some editions; the rule goes by ref either way.
  for (const o of c.optionalFeatures) has(o.ref, "optional-feature", "options");
  for (const s of c.spells) has(s.ref, "spell", "spells");

  const classes = requiredOf(rules, "class");
  if (classes.length && c.classes.length && !c.classes.some((cl) => classes.some(([ref]) => ref === cl.classRef)))
    add({ key: "rule:class", section: "classes", why: "class", names: classes.map(([ref, r]) => reg.get(ref)?.name ?? r.name) });
  const methods = campaign.rules.abilityMethods;
  if (methods.length && !methods.includes(abilityGenOf(c).method)) add({ key: "rule:abilities", section: "abilities", why: "method", names: [] });
  return out;
}
