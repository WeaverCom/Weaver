/**
 * A ready-to-play start: pick a class and Weaver fills in the choices a new player usually makes the same
 * way (best scores to the class's main abilities, a species, a background, the first skills on offer,
 * spells, the first equipment option). Everything stays editable; whatever it couldn't settle is left as a
 * normal open choice. Also a plain fantasy name generator.
 */
import { bestSpeciesBonus, STANDARD_ARRAY, type AbilityGen } from "./abilities";
import { abilityGenOf, chooseOptionalFeature, chooseSubclass, levelUp, optionalFeatureSlots, setAbilityGen, setBackground, speciesBonusSources, type Character } from "./character";
import { chooseFeat, featOptions, featSlots } from "./feats";
import { allPendingChoices } from "./choices";
import { choiceKey, choiceOptions, equipmentSources, takeStartingEquipment } from "./equipment";
import type { ContentRegistry } from "./registry";
import { expertiseAllowed, skillRows, skillSlots, toggleExpertise, toggleSkillPick } from "./skills";
import { languageSlots, languagesLeft, pickLanguage } from "./languages";
import { masteriesLeft, masterySlots, pickMastery, weaponKinds } from "./masteries";
import { addSpell, castingSources, chosenSpells, spellOptions } from "./spellcasting";
import type { Ability } from "./schema";

const pick = <T>(list: T[], rand: () => number): T | undefined => list[Math.floor(rand() * list.length)];

/** Standard array in the order that suits the class: main abilities first, then CON, DEX, WIS and the rest. */
export function arrayFor(primary: Ability[]): Record<Ability, number> {
  const order: Ability[] = [...primary];
  for (const a of ["con", "dex", "wis", "cha", "int", "str"] as Ability[]) if (!order.includes(a)) order.push(a);
  return Object.fromEntries(order.map((a, i) => [a, STANDARD_ARRAY[i]])) as Record<Ability, number>;
}

const SYLLABLES: [string[], string[], string[]] = [
  ["Al", "Bran", "Cael", "Dar", "El", "Fen", "Gal", "Hal", "Ith", "Jor", "Kel", "Lor", "Mar", "Nar", "Or", "Pel", "Quin", "Ros", "Syl", "Tor", "Ul", "Vel", "Wyn", "Yar", "Zan"],
  ["a", "e", "i", "o", "u", "ae", "ia", "ei"],
  ["dric", "lyn", "wen", "thor", "mir", "dis", "ra", "len", "van", "bar", "sa", "nor", "dan", "wyn", "rel"],
];

/** A made-up fantasy name. Not tied to a species. */
export function randomName(rand: () => number = Math.random): string {
  const part = (i: 0 | 1 | 2) => pick(SYLLABLES[i], rand) ?? "";
  return part(0) + part(1) + part(2);
}

export function quickStart(c: Character, classRef: string, reg: ContentRegistry, rand: () => number = Math.random): Character {
  const def = reg.getKind(classRef, "class");
  if (!def) throw new Error("Unknown class.");
  let next = c.classes.length === 0 ? levelUp(c, classRef, reg) : c;

  // A subclass, for the classes that take it at once (2014 clerics, sorcerers and warlocks), core first.
  const taken = next.classes.find((cl) => cl.classRef === classRef);
  if (taken && !taken.subclassRef && taken.level >= def.subclassLevel) {
    const subs = reg.subclassesOf(classRef);
    const sub = subs.find((x) => x.packId.startsWith("srd-")) ?? subs[0];
    if (sub) next = chooseSubclass(next, classRef, sub.ref, reg);
  }

  // Species and background from the packs this character may use (core first).
  if (!next.speciesRef) {
    const s =
      pick(
        reg.all("species").filter((x) => x.packId.startsWith("srd-")),
        rand,
      ) ?? pick(reg.all("species"), rand);
    if (s) next = { ...next, speciesRef: s.ref, ...(s.variants.length ? { speciesVariantId: s.variants[0].id } : {}) };
  }
  if (!next.backgroundRef) {
    const b =
      pick(
        reg.all("background").filter((x) => x.packId.startsWith("srd-")),
        rand,
      ) ?? pick(reg.all("background"), rand);
    if (b) next = setBackground(next, b.ref);
  }

  // Ability scores: standard array to the class's main abilities, background bonus +2 / +1 on the best fits.
  const bg = next.backgroundRef ? reg.getKind(next.backgroundRef, "background") : undefined;
  const gen: AbilityGen = { ...abilityGenOf(next), method: "standard-array", base: arrayFor(def.primaryAbilities) };
  // 2014 species raise abilities themselves (a 2024 one gives nothing here).
  gen.speciesBonus = bestSpeciesBonus(gen.base, speciesBonusSources(next, reg));
  if (bg?.abilityOptions.length) {
    const ranked = [...bg.abilityOptions].sort((a, b) => gen.base[b] - gen.base[a]);
    gen.backgroundBonus = ranked.length >= 2 ? { [ranked[0]]: 2, [ranked[1]]: 1 } : { [ranked[0]]: 1 };
  }
  next = setAbilityGen(next, gen);

  // Skills: the first ones on offer in every open choice that the background, species or an earlier pick doesn't give.
  for (const slot of skillSlots(next, reg)) {
    const trained = new Set(skillRows(next, reg).flatMap((r) => (r.proficient ? [r.skill] : [])));
    const open = slot.from.filter((s) => !trained.has(s));
    for (const skill of open.slice(0, Math.max(0, slot.count - slot.picked.length))) next = toggleSkillPick(next, skill, slot.source);
  }

  // Class options (fighting style, invocations...): the first ones on offer.
  for (let guard = 0; guard < 20; guard++) {
    const slot = optionalFeatureSlots(next, reg).find((x) => x.allowed > x.chosen.length && x.options.length);
    if (!slot) break;
    next = chooseOptionalFeature(next, slot, slot.options[0]);
  }
  // Feats the character already has a slot for (an origin feat from the species): the first one they qualify for.
  for (const slot of featSlots(next, reg).filter((x) => !x.chosen)) {
    const first = featOptions(next, slot, reg).find((o) => o.blockers.length === 0);
    if (first) next = chooseFeat(next, slot, first.feat.ref, reg);
  }
  // Expertise: on the first proficient skills.
  for (let guard = 0; guard < 6 && next.skills.expertise.length < expertiseAllowed(next, reg); guard++) {
    const row = skillRows(next, reg).find((r) => r.proficient && !r.expertise);
    if (!row) break;
    next = toggleExpertise(next, row.skill);
  }

  // Languages: any of those on offer, for every choice in turn.
  for (const { source } of languageSlots(next, reg)) {
    for (let guard = 0; guard < 20; guard++) {
      const slot = languageSlots(next, reg).find((s) => s.source === source);
      const language = slot && languagesLeft(slot) > 0 ? pick([...slot.options.map((l) => l.name), ...slot.named], rand) : undefined;
      if (!language) break;
      next = pickLanguage(next, reg, source, language);
    }
  }

  // Spells: lowest-level first, alphabetical.
  for (const source of castingSources(next, reg)) {
    for (const kind of ["cantrip", "prepared"] as const) {
      const limit = kind === "cantrip" ? source.cantrips : source.prepared;
      const options = spellOptions(next, source, kind, reg);
      for (let i = chosenSpells(next, source, kind).length; i < limit && options.length; i++) next = addSpell(next, source, kind, options.shift()!.ref, reg);
    }
  }

  // Starting equipment: the first option of every part, the first item of every "of your choice".
  for (const source of equipmentSources(next, reg)) {
    if (source.taken) continue;
    const picks = source.groups.map((g) => g.options[0].label);
    const chosen: Record<string, string> = {};
    source.groups.forEach((g, gi) =>
      g.options[0].items.forEach((it, ii) => {
        const fits = it.choice ? choiceOptions(it.choiceOf, reg) : [];
        for (let k = 0; k < it.quantity && fits.length; k++) chosen[choiceKey(gi, ii, k)] = fits[0].ref;
      }),
    );
    try {
      next = takeStartingEquipment(next, source, picks, reg, chosen);
    } catch {
      /* leave it as an open choice */
    }
  }

  // Weapon masteries: the weapons they carry first.
  const carried = next.inventory.flatMap((e) => {
    const def = e.ref ? reg.getKind(e.ref, "item") : undefined;
    return def?.mastery ? weaponKinds(def, reg) : [];
  });
  for (const { source } of masterySlots(next, reg)) {
    for (let guard = 0; guard < 20; guard++) {
      const slot = masterySlots(next, reg).find((s) => s.source === source);
      if (!slot || masteriesLeft(slot) === 0) break;
      next = pickMastery(next, reg, source, (slot.options.find((w) => carried.includes(w.name)) ?? slot.options[0]).name);
    }
  }
  return next;
}

/** How many choices remain after a quick start (usually none). */
export const openChoices = (c: Character, reg: ContentRegistry) => allPendingChoices(c, reg).length;
