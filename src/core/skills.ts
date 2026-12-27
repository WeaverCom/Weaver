/**
 * Skill proficiencies and modifiers.
 * Sources: background (fixed), species (fixed + choice), starting class (choice), grants from
 * class/subclass levels and feats (extra skill picks, Expertise counts), "other" picks
 * (multiclassing, GM) and skill modifiers. Nothing here knows a specific class or feat.
 */
import { abilityModifier, proficiencyBonus, totalLevel, type Character } from "./character";
import { abilityScores, collectModifiers, modifierTotal } from "./modifiers";
import type { ContentRegistry } from "./registry";
import { SKILL_NAMES, SKILLS, type Ability, type Grants, type Skill, type SkillChoice } from "./schema";
import { t, tn } from "../i18n";

/** "class", "species", "other", or "grant:<id>" for a pick some grant gives. */
export type PickSource = string;

interface GrantInstance {
  id: string;
  label: string;
  grants: Grants;
}

/** Every grant the character currently has: class/subclass level grants and feats (each feat taken counts). */
export function activeGrants(c: Character, reg: ContentRegistry): GrantInstance[] {
  const out: GrantInstance[] = [];
  for (const cl of c.classes) {
    for (const src of [reg.getKind(cl.classRef, "class"), cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined]) {
      for (const g of src?.levelGrants ?? []) {
        if (g.level <= cl.level) out.push({ id: `${src!.ref}@${g.level}`, label: `${g.source} (${src!.name} ${g.level})`, grants: g.grants });
      }
    }
  }
  const bg = c.backgroundRef ? reg.getKind(c.backgroundRef, "background") : undefined;
  const bgFeat = bg?.featRef ? reg.getKind(bg.featRef.includes(":") ? bg.featRef : `${bg.packId}:${bg.featRef}`, "feat") : undefined;
  if (bgFeat?.grants) out.push({ id: `background:${bgFeat.ref}`, label: `${bgFeat.name} (${bg!.name})`, grants: bgFeat.grants });
  for (const f of c.feats) {
    const def = reg.getKind(f.ref, "feat");
    if (def?.grants) out.push({ id: `feat:${f.slot}`, label: def.name, grants: def.grants });
  }
  return out;
}

/** How many skills can have Expertise in total. */
export const expertiseAllowed = (c: Character, reg: ContentRegistry) => activeGrants(c, reg).reduce((n, g) => n + (g.grants.expertise ?? 0), 0);

export interface SkillSlot {
  source: PickSource;
  label: string;
  count: number;
  /** Allowed skills (all skills when the choice says "any"). */
  from: Skill[];
  picked: Skill[];
}

export interface SkillRow {
  skill: Skill;
  ability: (typeof SKILLS)[Skill];
  proficient: boolean;
  expertise: boolean;
  /** Where the proficiency comes from, for the UI. */
  sources: string[];
  modifier: number;
}

const asSkills = (list: string[]) => list.filter((s): s is Skill => s in SKILLS);
const choiceFrom = (ch: SkillChoice) => (ch.from.length ? asSkills(ch.from) : SKILL_NAMES);

export function skillSlots(c: Character, reg: ContentRegistry): SkillSlot[] {
  const slots: SkillSlot[] = [];
  const picked = (source: PickSource) => asSkills(c.skills.picks.filter((p) => p.source === source).map((p) => p.skill));
  const start = c.classes[0] ? reg.getKind(c.classes[0].classRef, "class") : undefined;
  if (start?.skillChoices) {
    slots.push({ source: "class", label: t("{class} skills", { class: start.name }), count: start.skillChoices.count, from: choiceFrom(start.skillChoices), picked: picked("class") });
  }
  const species = c.speciesRef ? reg.getKind(c.speciesRef, "species") : undefined;
  if (species?.skillChoices) {
    slots.push({ source: "species", label: t("{species} skill", { species: species.name }), count: species.skillChoices.count, from: choiceFrom(species.skillChoices), picked: picked("species") });
  }
  for (const g of activeGrants(c, reg)) {
    if (!g.grants.skills) continue;
    const source = `grant:${g.id}`;
    slots.push({ source, label: g.label, count: g.grants.skills.count, from: choiceFrom(g.grants.skills), picked: picked(source) });
  }
  return slots;
}

/** Skills granted without a choice, with their source names. */
function fixedSkills(c: Character, reg: ContentRegistry): Map<Skill, string[]> {
  const out = new Map<Skill, string[]>();
  const add = (skills: string[], source: string) => {
    for (const s of asSkills(skills)) out.set(s, [...(out.get(s) ?? []), source]);
  };
  const bg = c.backgroundRef ? reg.getKind(c.backgroundRef, "background") : undefined;
  if (bg) add(bg.skillProficiencies, bg.name);
  const species = c.speciesRef ? reg.getKind(c.speciesRef, "species") : undefined;
  if (species) add(species.skillProficiencies, species.name);
  return out;
}

/** The part of the proficiency bonus that goes on checks without proficiency (Jack of All Trades, Remarkable Athlete). */
export function halfProficiency(c: Character, reg: ContentRegistry, ability: Ability, initiative = false): number {
  const pb = proficiencyBonus(totalLevel(c));
  const from = c.classes.flatMap((cl) =>
    [reg.getKind(cl.classRef, "class"), cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined].flatMap((src) =>
      (src?.features ?? []).flatMap((f) => (f.halfProficiency && f.level <= cl.level ? [f.halfProficiency] : [])),
    ),
  );
  return Math.max(0, ...from.filter((h) => (!h.abilities.length || h.abilities.includes(ability)) && (!initiative || h.initiative)).map((h) => (h.roundUp ? Math.ceil(pb / 2) : Math.floor(pb / 2))));
}

export function skillRows(c: Character, reg: ContentRegistry): SkillRow[] {
  const pb = proficiencyBonus(totalLevel(c));
  const fixed = fixedSkills(c, reg);
  const scores = abilityScores(c, reg);
  const grantLabels = new Map(skillSlots(c, reg).map((s) => [s.source, s.label]));
  const label = (source: string) => (({ class: "class choice", species: "species choice", other: "other" }) as Record<string, string>)[source] ?? grantLabels.get(source) ?? source;
  const mods = collectModifiers(c, reg);
  return SKILL_NAMES.map((skill) => {
    const sources = [...(fixed.get(skill) ?? []), ...c.skills.picks.filter((p) => p.skill === skill).map((p) => label(p.source))];
    const proficient = sources.length > 0;
    const expertise = proficient && c.skills.expertise.includes(skill);
    const ability = SKILLS[skill];
    const bonus = expertise ? pb * 2 : proficient ? pb : halfProficiency(c, reg, ability);
    const extra = modifierTotal(mods, "skill", { skill }).total;
    return { skill, ability, proficient, expertise, sources, modifier: abilityModifier(scores[ability]) + bonus + extra };
  });
}

export function passivePerception(c: Character, reg: ContentRegistry): number {
  return 10 + (skillRows(c, reg).find((r) => r.skill === "Perception")?.modifier ?? 0);
}

/** Problems to show: too many picks, picks outside the allowed list, duplicate proficiencies. */
export function skillProblems(c: Character, reg: ContentRegistry): string[] {
  const problems: string[] = [];
  const fixed = fixedSkills(c, reg);
  for (const slot of skillSlots(c, reg)) {
    if (slot.picked.length > slot.count) problems.push(t("{choice}: choose {count}, you have {n}.", { choice: slot.label, count: slot.count, n: slot.picked.length }));
    const bad = slot.picked.filter((s) => !slot.from.includes(s));
    if (bad.length) problems.push(t("{choice}: {skills} isn't on the list.", { choice: slot.label, skills: bad.map((s) => t(s)).join(", ") }));
  }
  const dupes = c.skills.picks.filter((p) => fixed.has(p.skill as Skill)).map((p) => p.skill);
  if (dupes.length) problems.push(t("Already proficient from another source: {skills}. Pick something else.", { skills: [...new Set(dupes)].map((s) => t(s)).join(", ") }));
  const allowed = expertiseAllowed(c, reg);
  if (c.skills.expertise.length > allowed) problems.push(t("Expertise in {n} skills; your features allow {allowed}.", { n: c.skills.expertise.length, allowed }));
  // Picks from slots that no longer exist (e.g. a feat was removed).
  const stale = stalePicks(c, reg);
  if (stale.length)
    problems.push(
      tn(stale.length, "{skills}: the choice that gave this is gone. Remove it.", "{skills}: the choice that gave these is gone. Remove them.", { skills: stale.map((p) => t(p.skill)).join(", ") }),
    );
  return problems;
}

export function toggleSkillPick(c: Character, skill: Skill, source: PickSource): Character {
  const has = c.skills.picks.some((p) => p.skill === skill && p.source === source);
  const picks = has ? c.skills.picks.filter((p) => !(p.skill === skill && p.source === source)) : [...c.skills.picks, { skill, source }];
  // Losing the proficiency also removes expertise in it.
  const stillProficient = picks.some((p) => p.skill === skill);
  const expertise = stillProficient ? c.skills.expertise : c.skills.expertise.filter((s) => s !== skill);
  return { ...c, skills: { picks, expertise }, updatedAt: new Date().toISOString() };
}

export function toggleExpertise(c: Character, skill: Skill): Character {
  const has = c.skills.expertise.includes(skill);
  return {
    ...c,
    skills: { ...c.skills, expertise: has ? c.skills.expertise.filter((s) => s !== skill) : [...c.skills.expertise, skill] },
    updatedAt: new Date().toISOString(),
  };
}

/** Picks whose slot no longer exists (e.g. the feat that granted them was removed). */
export function stalePicks(c: Character, reg: ContentRegistry) {
  const sources = new Set(["other", ...skillSlots(c, reg).map((s) => s.source)]);
  return c.skills.picks.filter((p) => !sources.has(p.source));
}

export function removeStalePicks(c: Character, reg: ContentRegistry): Character {
  const stale = new Set(stalePicks(c, reg));
  const picks = c.skills.picks.filter((p) => !stale.has(p));
  const proficient = new Set(
    skillRows({ ...c, skills: { ...c.skills, picks } }, reg)
      .filter((r) => r.proficient)
      .map((r) => r.skill as string),
  );
  return { ...c, skills: { picks, expertise: c.skills.expertise.filter((s) => proficient.has(s)) }, updatedAt: new Date().toISOString() };
}
