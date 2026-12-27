/**
 * Mixing rules editions: a character can use entries from packs written for another ruleset (a 2014
 * subclass on a 2024 character). Nothing here knows which editions exist: an entry is "from another
 * edition" when its pack doesn't fit the character's ruleset (packFitsRuleset).
 *
 * In a campaign, the GM approves or declines each such entry per character (Campaign.mixes).
 */
import { totalLevel, type Character } from "./character";
import type { ContentRegistry } from "./registry";
import { packFitsRuleset } from "./rulesets";
import { allPendingChoices, type ChoiceSection, type PendingItem } from "./choices";
import { ruleBreaks, type RuleBreak } from "./contentRules";
import { characterLocked, lockedSections, type Campaign } from "./campaign";
import { languageSlots, languagesLeft } from "./languages";
import { list, t } from "../i18n";

const REF = /^([a-z0-9][a-z0-9-]*):[a-z0-9][a-z0-9-]*$/;
/** Parts of a character that aren't choices: what happened in play, looks, story. */
const SKIP = new Set(["log", "appearance", "story", "notes", "sheet", "play"]);

export interface MixedEntry {
  ref: string;
  name: string;
  kind: string;
  ruleset: string;
}

/** Every entry the character uses that comes from a pack of another ruleset. */
export function mixedEntries(c: Character, reg: ContentRegistry): MixedEntry[] {
  const refs = new Set<string>();
  const walk = (v: unknown, key?: string) => {
    if (key && SKIP.has(key)) return;
    if (typeof v === "string") {
      if (REF.test(v)) refs.add(v);
    } else if (Array.isArray(v)) v.forEach((x) => walk(x));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(c);
  const out: MixedEntry[] = [];
  for (const ref of refs) {
    const e = reg.get(ref);
    const m = e && reg.manifests().find((x) => x.id === e.packId);
    if (e && m && !packFitsRuleset(m, c.ruleset)) out.push({ ref, name: e.name, kind: e.kind, ruleset: m.ruleset });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export type MixDecision = "approved" | "declined";

/** Where each mixed entry stands with the GM. */
export function mixStatus(mixes: Record<string, Record<string, MixDecision>> | undefined, characterId: string, ref: string): MixDecision | "pending" {
  return mixes?.[characterId]?.[ref] ?? "pending";
}

/** The build step where each kind of entry is chosen; anything else goes back to the first step. */
const SECTION_OF_KIND: Partial<Record<string, ChoiceSection>> = {
  species: "basics",
  background: "background",
  class: "classes",
  subclass: "classes",
  feat: "feats",
  spell: "spells",
  "optional-feature": "options",
  item: "inventory",
};

/**
 * Entries the GM declined become open choices again, in the step where they were chosen: the build
 * isn't finished (so Play stays locked) until the player replaces them.
 */
export function declinedChoices(c: Character, reg: ContentRegistry, mixes: Record<string, Record<string, MixDecision>> | undefined): PendingItem[] {
  return mixedEntries(c, reg)
    .filter((m) => mixStatus(mixes, c.id, m.ref) === "declined")
    .map((m) => ({ id: `declined:${m.ref}`, section: SECTION_OF_KIND[m.kind] ?? "basics", label: t("Your GM declined {name}: choose something else", { name: m.name }) }));
}

/** Items the player wrote in themselves (starting-equipment choices). */
export const customItems = (c: Character) => c.inventory.filter((e) => e.homebrew);

/** Mixes are keyed by entry ref; a player's own item has no ref, so it is keyed by its inventory id. */
export const customItemKey = (entryId: string) => `item:${entryId}`;

/** Where a player's own item stands with the GM. Outside a campaign there is no GM, so it just stands. */
export function customItemStatus(mixes: Record<string, Record<string, MixDecision>> | undefined, characterId: string, entryId: string, inCampaign: boolean): MixDecision | "pending" {
  return inCampaign ? mixStatus(mixes, characterId, customItemKey(entryId)) : "approved";
}

/** Own items the GM declined: open choices again in the equipment step. */
export function declinedCustomItems(c: Character, mixes: Record<string, Record<string, MixDecision>> | undefined): PendingItem[] {
  return customItems(c)
    .filter((e) => customItemStatus(mixes, c.id, e.id, true) === "declined")
    .map((e) => ({ id: `declined-item:${e.id}`, section: "inventory" as const, label: t("Your GM declined {name}: choose something else", { name: e.name || t("your own item") }) }));
}

/** What a character has to change for the campaign's rules, in words. */
export const ruleBreakText = (b: RuleBreak): string =>
  b.why === "entry"
    ? t("{name} isn't allowed in this campaign: choose something else", { name: b.names[0] })
    : b.why === "class"
      ? t("This campaign asks for levels in {name}", { name: list(b.names, "disjunction") })
      : t("This campaign doesn't allow this way of making ability scores: choose another");

/** Choices that go against the campaign's rules are open again, unless the GM made an exception. */
export function ruledOutChoices(c: Character, reg: ContentRegistry, campaign: Pick<Campaign, "rules" | "mixes">): PendingItem[] {
  return ruleBreaks(c, reg, campaign)
    .filter((b) => !b.excepted && mixStatus(campaign.mixes, c.id, b.key) !== "declined")
    .map((b) => ({ id: `ruled-out:${b.key}`, section: b.section, label: ruleBreakText(b) }));
}

/** Builder steps that may still change on a locked character: a choice is open there, or the player isn't done with them yet. */
export function openSections(c: Character, reg: ContentRegistry, campaign: Pick<Campaign, "rules" | "mixes"> | undefined): string[] {
  const sections = [...choicesToMake(c, reg, campaign).map((x) => x.section), ...c.unfinished];
  // A language still to choose, also when nothing asks for it (older characters).
  if (languageSlots(c, reg).some((s) => languagesLeft(s) > 0)) sections.push("languages");
  return [...new Set(sections)];
}

/** What the GM's lock holds on a character now. */
export const lockedNow = (c: Character, reg: ContentRegistry, campaign: Pick<Campaign, "rules" | "mixes" | "lockOverrides"> | undefined): ReadonlySet<string> =>
  lockedSections(campaign, c.id, totalLevel(c), openSections(c, reg, campaign));

/**
 * A change made in a step that was open: when it makes the last choice there, the step waits for the player to say
 * they're done (`doneWith`) instead of locking under their hands.
 */
export function keepWorking(before: Character, after: Character, section: string | null, reg: ContentRegistry, campaign: Pick<Campaign, "rules" | "mixes" | "lockOverrides"> | undefined): Character {
  if (!characterLocked(campaign, after.id)) return doneWith(after);
  if (!section || lockedNow(before, reg, campaign).has(section) || !lockedNow(after, reg, campaign).has(section)) return after;
  return { ...after, unfinished: [...after.unfinished, section] };
}

/** The player is done with a step, or with all of them. */
export function doneWith(c: Character, section?: string): Character {
  const unfinished = section ? c.unfinished.filter((s) => s !== section) : [];
  return unfinished.length === c.unfinished.length ? c : { ...c, unfinished, updatedAt: new Date().toISOString() };
}

/** Every choice still open: the character's own, plus anything the campaign's GM declined or doesn't allow. */
export function choicesToMake(c: Character, reg: ContentRegistry, campaign: Pick<Campaign, "rules" | "mixes"> | undefined): PendingItem[] {
  return [...allPendingChoices(c, reg), ...(campaign ? [...declinedChoices(c, reg, campaign.mixes), ...declinedCustomItems(c, campaign.mixes), ...ruledOutChoices(c, reg, campaign)] : [])];
}
