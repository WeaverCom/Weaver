/**
 * Trying a pack out: sample characters made with what it adds, at a few levels, the way quick build makes them.
 * What comes back is what a player would run into: a level that can't be taken, a choice nothing fits, a number
 * that isn't one. Problems the same character has without the pack's own part aren't the pack's, so they're left out.
 */
import { newCharacter, chooseSubclass, levelUp, setBackground, totalLevel, type Character } from "./character";
import { allPendingChoices } from "./choices";
import { chooseFeat, featIncreaseProblems, featOptions, featSlots, setFeatIncrease } from "./feats";
import { hitPoints } from "./hp";
import { quickStart } from "./quickstart";
import { ContentRegistry, type IndexedEntity } from "./registry";
import { packFitsRuleset } from "./rulesets";
import { type Ability, type Pack } from "./schema";
import { deriveSheet } from "./sheet";
import { chooseSpell, spellChoiceOptions, spellChoiceSlots } from "./spellcasting";
import { findSystem, groupSlots, pickFeature, setLevel, systemModel, trackStates } from "./system";

export const BENCH_LEVELS = [1, 5, 11, 20];

export interface BenchRun {
  /** What was tried: the pack's entries it's made of. */
  name: string;
  levels: { level: number; hp?: number; ac?: number; problems: string[] }[];
}

/** Any number in a value that isn't one. */
function badNumbers(v: unknown, path = ""): string[] {
  if (typeof v === "number") return Number.isFinite(v) ? [] : [path];
  if (Array.isArray(v)) return v.flatMap((x, i) => badNumbers(x, `${path}[${i}]`));
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => badNumbers(x, path ? `${path}.${k}` : k));
  return [];
}

/** Always the same picks, so a run can be repeated. */
const steady = () => 0;

/** Feats: the first that fits every open slot, and its increases spread where they're allowed. */
function takeFeats(c: Character, reg: ContentRegistry): Character {
  let next = c;
  for (const slot of featSlots(next, reg)) {
    if (!slot.chosen) {
      const option = featOptions(next, slot, reg).find((o) => o.blockers.length === 0);
      if (option) next = chooseFeat(next, slot, option.feat.ref, reg);
    }
  }
  const abilities: Ability[] = ["str", "dex", "con", "int", "wis", "cha"];
  for (const { id } of featSlots(next, reg)) {
    // The first spread that leaves nothing to say: one ability by 1 or 2, else two by 1.
    const slot = () => featSlots(next, reg).find((s) => s.id === id)!;
    const settled = (x: Character) => featIncreaseProblems(x, featSlots(x, reg).find((s) => s.id === id)!, reg).length === 0;
    if (!slot().chosen || settled(next)) continue;
    const tries: Character[] = abilities.flatMap((a) => [1, 2].map((n) => setFeatIncrease(next, slot(), a, n)));
    for (const a of abilities)
      for (const b of abilities)
        if (a < b) {
          const one = setFeatIncrease(next, slot(), a, 1);
          tries.push(setFeatIncrease(one, featSlots(one, reg).find((s) => s.id === id)!, b, 1));
        }
    next = tries.find(settled) ?? next;
  }
  return next;
}

/** Spells picked once from a list (one of each high level, say): the first on offer. */
function takeSpells(c: Character, reg: ContentRegistry): Character {
  let next = c;
  for (let guard = 0; guard < 60; guard++) {
    const open = spellChoiceSlots(next, reg).find((s) => s.chosen.length < s.count && spellChoiceOptions(next, s, reg).length);
    if (!open) break;
    next = chooseSpell(next, open, spellChoiceOptions(next, open, reg)[0].ref, reg);
  }
  return next;
}

interface Recipe {
  name: string;
  classRef: string;
  subclassRef?: string;
  speciesRef?: string;
  backgroundRef?: string;
}

function build(r: Recipe, level: number, ruleset: string, reg: ContentRegistry): Character {
  let c = newCharacter("Sample", ruleset);
  const species = r.speciesRef ? reg.getKind(r.speciesRef, "species") : undefined;
  if (species) c = { ...c, speciesRef: species.ref, ...(species.variants.length ? { speciesVariantId: species.variants[0].id } : {}) };
  if (r.backgroundRef) c = setBackground(c, r.backgroundRef);
  while (totalLevel(c) < level) c = levelUp(c, r.classRef);
  const def = reg.getKind(r.classRef, "class");
  const sub = r.subclassRef ?? reg.subclassesOf(r.classRef)[0]?.ref;
  if (def && sub && level >= def.subclassLevel) c = chooseSubclass(c, r.classRef, sub, reg);
  return takeSpells(takeFeats(quickStart(c, r.classRef, reg, steady), reg), reg);
}

function look(c: Character, reg: ContentRegistry): { hp?: number; ac?: number; problems: string[] } {
  const problems = allPendingChoices(c, reg).map((p) => p.label);
  const sheet = deriveSheet(c, reg);
  const hp = hitPoints(c, reg).max;
  problems.push(...badNumbers(sheet).map((p) => `${p}: NaN`));
  if (!(hp > 0)) problems.push(`HP ${hp}`);
  return { hp, ac: sheet.combat.ac, problems };
}

function recipes(pack: Pack, reg: ContentRegistry): { recipe: Recipe; baseline?: Recipe }[] {
  const own = (e: { id: string }) => `${pack.manifest.id}:${e.id}`;
  const classes = reg.all("class");
  const mine = <K extends IndexedEntity["kind"]>(kind: K) => reg.all(kind).filter((e) => e.packId === pack.manifest.id) as IndexedEntity<K>[];
  // The class sample characters take when the pack brings none: one that isn't the pack's.
  const plain = classes.find((c) => c.packId !== pack.manifest.id) ?? classes[0];
  if (!plain) return [];
  const out: { recipe: Recipe; baseline?: Recipe }[] = [];
  for (const cls of mine("class")) {
    const subs = reg.subclassesOf(cls.ref);
    for (const sub of subs.length ? subs : [undefined]) out.push({ recipe: { name: sub ? `${cls.name}, ${sub.name}` : cls.name, classRef: cls.ref, subclassRef: sub?.ref } });
  }
  for (const sub of mine("subclass")) {
    const cls = classes.find((c) => reg.subclassesOf(c.ref).some((s) => s.ref === sub.ref));
    if (!cls || cls.packId === pack.manifest.id) continue;
    out.push({
      recipe: { name: `${cls.name}, ${sub.name}`, classRef: cls.ref, subclassRef: sub.ref },
      baseline: { name: "", classRef: cls.ref, subclassRef: reg.subclassesOf(cls.ref).find((s) => s.packId !== pack.manifest.id)?.ref },
    });
  }
  for (const s of mine("species")) out.push({ recipe: { name: s.name, classRef: plain.ref, speciesRef: s.ref }, baseline: { name: "", classRef: plain.ref } });
  for (const b of mine("background")) out.push({ recipe: { name: b.name, classRef: plain.ref, backgroundRef: own(b) }, baseline: { name: "", classRef: plain.ref } });
  return out;
}

function benchSystem(pack: Pack, ruleset: string, reg: ContentRegistry): BenchRun[] {
  const sys = findSystem(reg, ruleset);
  if (!sys) return [];
  const top = sys.levels?.max ?? 1;
  const levels = [...new Set([1, Math.ceil(top / 4), Math.ceil(top / 2), top])];
  return [
    {
      name: pack.manifest.name,
      levels: levels.map((level) => {
        try {
          let c = setLevel(newCharacter("Sample", ruleset), sys, level);
          for (const { id } of groupSlots(c, sys, reg))
            for (let guard = 0; guard < 50; guard++) {
              const slot = groupSlots(c, sys, reg).find((s) => s.id === id);
              const before = c;
              for (const o of slot?.options ?? []) {
                // One that can't be taken (already full, a requirement) is passed over.
                try {
                  c = pickFeature(c, sys, reg, id, o.ref);
                } catch {
                  continue;
                }
                if (c !== before) break;
              }
              if (c === before) break;
            }
          const problems = badNumbers(systemModel(c, sys, reg).vars).map((p) => `${p}: NaN`);
          for (const track of trackStates(c, sys, reg)) if (!(track.max > 0)) problems.push(`${track.name}: ${track.max}`);
          return { level, problems };
        } catch (e) {
          return { level, problems: [e instanceof Error ? e.message : String(e)] };
        }
      }),
    },
  ];
}

/** Tries everything a pack adds that a character is made of. `others`: the packs it's used with. */
export function benchPack(pack: Pack, others: Pack[], levels = BENCH_LEVELS): BenchRun[] {
  const ruleset = pack.manifest.ruleset;
  const { registry: reg } = ContentRegistry.load(
    [...others.filter((p) => p.manifest.id !== pack.manifest.id && packFitsRuleset(p.manifest, ruleset)), pack],
    others.map((p) => p.manifest.id),
  );
  if (findSystem(reg, ruleset)) return benchSystem(pack, ruleset, reg);
  const attempt = (r: Recipe, level: number) => {
    try {
      return look(build(r, level, ruleset, reg), reg);
    } catch (e) {
      return { problems: [e instanceof Error ? e.message : String(e)] };
    }
  };
  const known = new Map<string, string[]>();
  return recipes(pack, reg).map(({ recipe, baseline }) => ({
    name: recipe.name,
    levels: levels.map((level) => {
      const found = attempt(recipe, level);
      if (!baseline || !found.problems.length) return { level, ...found };
      const key = `${baseline.classRef}|${baseline.subclassRef}|${level}`;
      if (!known.has(key)) known.set(key, attempt(baseline, level).problems);
      return { level, ...found, problems: found.problems.filter((p) => !known.get(key)!.includes(p)) };
    }),
  }));
}
