import { traitLevel } from "./schema";
/**
 * Feats at Ability Score Improvement and Epic Boon levels (2024 rules).
 * - ASI slot: any General feat you qualify for (Ability Score Improvement itself is one, and repeatable).
 *   Fighting-style feats count too when you have the Fighting Style feature.
 * - Epic Boon slot (level 19): an Epic Boon feat, or a General feat.
 * Ability increases are chosen by the player and folded into the final scores.
 */
import { ABILITY_NAMES } from "./abilities";
import { abilityGenOf, totalLevel, withFeats, type Character } from "./character";
import { scoresWithFeats } from "./abilities";
import type { ContentRegistry, IndexedEntity } from "./registry";
import type { Ability } from "./schema";
import { t } from "../i18n";

export interface FeatSlot {
  /** "classRef@level" */
  id: string;
  classRef: string;
  className: string;
  level: number;
  type: "general" | "epic-boon" | "origin";
  chosen?: Character["feats"][number];
}

/** "You gain an Origin feat of your choice" in a species trait. */
const ORIGIN_FEAT_TEXT = /gain an? Origin feat of your choice/i;

export function featSlots(c: Character, reg: ContentRegistry): FeatSlot[] {
  const out: FeatSlot[] = [];
  for (const cl of c.classes) {
    const def = reg.getKind(cl.classRef, "class");
    for (const s of def?.featSlots ?? []) {
      if (s.level > cl.level) continue;
      const id = `${cl.classRef}@${s.level}`;
      out.push({ id, classRef: cl.classRef, className: def!.name, level: s.level, type: s.type, chosen: c.feats.find((f) => f.slot === id) });
    }
  }
  // Species that hand out an Origin feat of your choice (2024 Human: Versatile), read from the trait's text.
  const species = c.speciesRef ? reg.getKind(c.speciesRef, "species") : undefined;
  if (species) {
    const variant = species.variants.find((v) => v.id === c.speciesVariantId);
    const replaced = new Set(variant?.replaces ?? []);
    for (const t of [...species.traits.filter((x) => !replaced.has(x.name)), ...(variant?.traits ?? [])]) {
      if (!ORIGIN_FEAT_TEXT.test(t.description) || traitLevel(t) > totalLevel(c)) continue;
      const id = `${species.ref}@origin:${t.name}`;
      out.push({ id, classRef: species.ref, className: species.name, level: traitLevel(t), type: "origin", chosen: c.feats.find((f) => f.slot === id) });
    }
  }
  return out;
}

/** Why the character can't take this feat right now (empty = eligible). Ignores the slot's own pick. */
export function featBlockers(c: Character, feat: IndexedEntity<"feat">, slot: FeatSlot, reg: ContentRegistry): string[] {
  const blockers: string[] = [];
  const level = totalLevel(c);
  const others = c.feats.filter((f) => f.slot !== slot.id);
  // Scores without this slot's own increases.
  const scores = scoresWithFeats(abilityGenOf(c), others);
  if (feat.minLevel && level < feat.minLevel) blockers.push(`Level ${feat.minLevel}+`);
  const mins = Object.entries(feat.abilityMinimum ?? {}) as [Ability, number][];
  if (mins.length) {
    const ok = ([a, m]: [Ability, number]) => scores[a] >= m;
    if (!(feat.abilityMinimumAny ? mins.some(ok) : mins.every(ok))) blockers.push(mins.map(([a, m]) => `${ABILITY_NAMES[a]} ${m}`).join(feat.abilityMinimumAny ? " or " : " and "));
  }
  if (feat.requiresSpellcasting && !c.classes.some((cl) => reg.getKind(cl.classRef, "class")?.spellcastingAbility)) blockers.push(t("Spellcasting feature"));
  if (feat.requiresFeature) {
    const has = c.classes.some((cl) => {
      const def = reg.getKind(cl.classRef, "class");
      const sub = cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined;
      const name = feat.requiresFeature!.toLowerCase();
      return (
        [...(def?.features ?? []), ...(sub?.features ?? [])].some((f) => f.level <= cl.level && f.name.toLowerCase() === name) ||
        [...(def?.optionalFeatureProgression ?? []), ...(sub?.optionalFeatureProgression ?? [])].some((p) => p.name.toLowerCase() === name && (p.known[cl.level - 1] ?? 0) > 0)
      );
    });
    if (!has) blockers.push(t("{name} feature", { name: feat.requiresFeature }));
  }
  // The feat a background gives counts too: taking it again would waste the pick.
  const bg = c.backgroundRef ? reg.getKind(c.backgroundRef, "background") : undefined;
  const bgFeat = bg?.featRef ? [bg.featRef.includes(":") ? bg.featRef : `${bg.packId}:${bg.featRef}`] : [];
  const taken = [...others.map((f) => f.ref), ...c.optionalFeatures.map((o) => o.ref), ...bgFeat];
  if (!feat.repeatable && taken.includes(feat.ref)) blockers.push("Already taken");
  return blockers;
}

/** Feats that fit the slot type, with their blockers (so the UI can show why some are unavailable). */
export function featOptions(c: Character, slot: FeatSlot, reg: ContentRegistry) {
  const fits = (f: IndexedEntity<"feat">) =>
    slot.type === "origin" ? f.category === "origin" : f.category === "general" || f.category?.startsWith("fighting-style") || (slot.type === "epic-boon" && f.category === "epic-boon");
  return reg
    .all("feat")
    .filter(fits)
    .map((feat) => ({ feat, blockers: featBlockers(c, feat, slot, reg) }))
    .sort((a, b) => a.blockers.length - b.blockers.length || a.feat.name.localeCompare(b.feat.name));
}

export function chooseFeat(c: Character, slot: FeatSlot, ref: string, reg: ContentRegistry): Character {
  const feat = reg.getKind(ref, "feat");
  if (!feat) throw new Error(`Unknown feat ${ref}`);
  const blockers = featBlockers(c, feat, slot, reg);
  if (blockers.length) throw new Error(`Can't take ${feat.name}: ${blockers.join(", ")}.`);
  // Auto-assign a single fixed increase (e.g. a feat that only raises STR).
  const inc = feat.abilityIncrease;
  const increases = inc && inc.from.length === 1 ? { [inc.from[0]]: inc.points } : {};
  return withFeats(c, [...c.feats.filter((f) => f.slot !== slot.id), { ref, slot: slot.id, increases }]);
}

export function removeFeat(c: Character, slot: FeatSlot): Character {
  return withFeats(
    c,
    c.feats.filter((f) => f.slot !== slot.id),
  );
}

/** Sets this slot's increase for one ability (0 removes it). */
export function setFeatIncrease(c: Character, slot: FeatSlot, ability: Ability, value: number): Character {
  return withFeats(
    c,
    c.feats.map((f) => {
      if (f.slot !== slot.id) return f;
      const increases = { ...f.increases };
      if (value > 0) increases[ability] = value;
      else delete increases[ability];
      return { ...f, increases };
    }),
  );
}

/** Problems with the chosen increases (wrong total, too much on one ability, over the cap). */
export function featIncreaseProblems(c: Character, slot: FeatSlot, reg: ContentRegistry): string[] {
  const chosen = slot.chosen;
  const inc = chosen ? reg.getKind(chosen.ref, "feat")?.abilityIncrease : undefined;
  if (!chosen || !inc) return [];
  const entries = Object.entries(chosen.increases) as [Ability, number][];
  const total = entries.reduce((n, [, v]) => n + v, 0);
  const problems: string[] = [];
  if (total !== inc.points) problems.push(`Assign ${inc.points} point${inc.points > 1 ? "s" : ""} (${total} assigned).`);
  if (entries.some(([a]) => !inc.from.includes(a))) problems.push(t("Increase an ability from the feat's list."));
  if (entries.some(([, v]) => v > inc.maxPerAbility)) problems.push(t("At most +{n} to one ability.", { n: inc.maxPerAbility }));
  const scores = scoresWithFeats(abilityGenOf(c), c.feats);
  for (const [a] of entries) if (scores[a] > inc.cap) problems.push(`${ABILITY_NAMES[a]} can't go above ${inc.cap}.`);
  return problems;
}
