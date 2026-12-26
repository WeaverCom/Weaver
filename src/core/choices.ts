/**
 * Every decision the player still has to make, from every rules module, in one list.
 * The level-up wizard, the build page's to-do list and the assistant all read this, so a new rule's
 * choices show up everywhere once it's added here.
 */
import { POINT_BUY_BUDGET, pointBuySpent, validateBackgroundBonus, validateBase, validateSpeciesBonus } from "./abilities";
import { abilityGenOf, optionalFeatureSlots, pendingChoices, speciesBonusSources, type Character } from "./character";
import { featIncreaseProblems, featSlots } from "./feats";
import { hitPoints } from "./hp";
import type { ContentRegistry } from "./registry";
import { rulesetDef } from "./rulesets";
import { expertiseAllowed, skillSlots } from "./skills";
import { languageSlots, languagesLeft } from "./languages";
import { masteriesLeft, masterySlots } from "./masteries";
import { castingSources, effectiveSpells, spellChoiceSlots } from "./spellcasting";
import { equipmentSources } from "./equipment";
import { t } from "../i18n";

/** UI section that resolves the item (the wizard renders that section's editor). */
export type ChoiceSection = "basics" | "background" | "abilities" | "classes" | "options" | "feats" | "spells" | "skills" | "languages" | "masteries" | "hp" | "inventory";

export interface PendingItem {
  id: string;
  section: ChoiceSection;
  label: string;
  /** How many picks are left, when countable. */
  remaining?: number;
}

export function allPendingChoices(c: Character, reg: ContentRegistry): PendingItem[] {
  const out: PendingItem[] = [];
  for (const p of pendingChoices(c, reg)) {
    if (p.type === "species") out.push({ id: "species", section: "basics", label: t("Choose a species") });
    if (p.type === "background") out.push({ id: "background", section: "background", label: t("Choose a background") });
    if (p.type === "class") out.push({ id: "class", section: "classes", label: t("Take your first class level") });
    if (p.type === "subclass") out.push({ id: `subclass:${p.classRef}`, section: "classes", label: t("Choose a {class} subclass", { class: p.className }) });
  }
  const species = c.speciesRef ? reg.getKind(c.speciesRef, "species") : undefined;
  if (species?.variants.length && !c.speciesVariantId) out.push({ id: "lineage", section: "basics", label: t("Choose your {species} lineage", { species: species.name }) });

  const bg = c.backgroundRef ? reg.getKind(c.backgroundRef, "background") : undefined;
  const gen = abilityGenOf(c);
  const abilityProblems = [
    ...validateBase(gen),
    ...validateBackgroundBonus(gen, rulesetDef(c.ruleset).abilityIncreases === "background" ? (bg?.abilityOptions ?? []) : []),
    ...validateSpeciesBonus(gen, speciesBonusSources(c, reg)),
  ];
  if (abilityProblems.length) out.push({ id: "abilities", section: "abilities", label: abilityProblems[0] });
  else if (gen.method === "point-buy" && pointBuySpent(gen.base) < POINT_BUY_BUDGET) {
    out.push({ id: "abilities", section: "abilities", label: t("Spend your point-buy points"), remaining: POINT_BUY_BUDGET - pointBuySpent(gen.base) });
  }

  for (const slot of optionalFeatureSlots(c, reg)) {
    const remaining = slot.allowed - slot.chosen.length;
    if (remaining > 0)
      out.push({ id: `option:${slot.grantedBy}:${slot.group}`, section: "options", label: t("Choose {group} ({source})", { group: slot.group, source: slot.grantedByName }), remaining });
  }
  for (const slot of featSlots(c, reg)) {
    if (!slot.chosen)
      out.push({
        id: `feat:${slot.id}`,
        section: "feats",
        label: slot.type === "origin" ? t("Choose an origin feat ({source})", { source: slot.className }) : t("Choose a feat ({class} {n})", { class: slot.className, n: slot.level }),
      });
    else {
      const problems = featIncreaseProblems(c, slot, reg);
      if (problems.length) out.push({ id: `feat-increase:${slot.id}`, section: "feats", label: `${reg.get(slot.chosen.ref)?.name}: ${problems[0]}` });
    }
  }
  for (const s of castingSources(c, reg)) {
    const cantrips = s.cantrips - effectiveSpells(c, s, "cantrip", reg).length;
    const prepared = s.prepared - effectiveSpells(c, s, "prepared", reg).length;
    if (cantrips > 0) out.push({ id: `cantrips:${s.ref}`, section: "spells", label: t("Choose {class} cantrips", { class: s.name }), remaining: cantrips });
    if (prepared > 0) out.push({ id: `prepared:${s.ref}`, section: "spells", label: t("Prepare {class} spells", { class: s.name }), remaining: prepared });
  }
  for (const slot of spellChoiceSlots(c, reg)) {
    const remaining = slot.count - slot.chosen.length;
    if (remaining > 0) out.push({ id: `spell-choice:${slot.id}`, section: "spells", label: t("{source}: choose a level {n} spell", { source: slot.source, n: slot.spellLevel }), remaining });
  }
  for (const slot of skillSlots(c, reg)) {
    const remaining = slot.count - slot.picked.length;
    if (remaining > 0) out.push({ id: `skills:${slot.source}`, section: "skills", label: t("Choose skills: {what}", { what: slot.label }), remaining });
  }
  const expertise = expertiseAllowed(c, reg) - c.skills.expertise.length;
  if (expertise > 0) out.push({ id: "expertise", section: "skills", label: t("Choose skills for Expertise"), remaining: expertise });

  // Characters from before Weaver asked for languages aren't held back by them.
  if (!c.languages.optional) {
    for (const slot of languageSlots(c, reg)) {
      const remaining = languagesLeft(slot);
      if (remaining > 0)
        out.push({
          id: `languages:${slot.source}`,
          section: "languages",
          label: slot.source === "ruleset" ? t("Choose your starting languages") : t("Choose languages: {what}", { what: slot.label }),
          remaining,
        });
    }
  }

  // Nor by weapon masteries, for the same reason.
  if (!c.masteries.optional) {
    for (const slot of masterySlots(c, reg)) {
      const remaining = masteriesLeft(slot);
      if (remaining > 0) out.push({ id: `masteries:${slot.source}`, section: "masteries", label: t("Choose weapons to master"), remaining });
    }
  }

  if (c.hp.method === "rolled") {
    const missing = hitPoints(c, reg).rollSlots.reduce((n, s) => n + Math.max(0, s.count - (c.hp.rolls[s.classRef] ?? []).filter(Boolean).length), 0);
    if (missing > 0) out.push({ id: "hp-rolls", section: "hp", label: t("Roll hit points for your new levels"), remaining: missing });
  }
  for (const s of equipmentSources(c, reg)) {
    if (!s.taken) out.push({ id: `equipment:${s.ref}`, section: "inventory", label: t("Choose {name}'s starting equipment", { name: s.name }) });
  }
  return out;
}
