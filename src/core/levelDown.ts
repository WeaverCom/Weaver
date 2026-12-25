/**
 * Removing the most recent level: the reverse of levelUp. Whatever only that level allowed goes with it, decided by
 * the same rules that create the choices (feat, spell and option slots), so nothing is hard-coded per class:
 * a feat whose slot no longer exists, spells chosen for a slot that's gone, options above the new allowance, the
 * subclass if the class drops below its subclass level, and that level's hit point roll.
 */
import { levelOrder, optionalFeatureSlots, totalLevel, withFeats, type Character } from "./character";
import { featSlots } from "./feats";
import { spellChoiceSlots } from "./spellcasting";
import type { ContentRegistry } from "./registry";

export function removeLevel(c: Character, reg: ContentRegistry): Character {
  if (totalLevel(c) <= 1) throw new Error("A character needs at least one level.");
  const order = levelOrder(c);
  const classRef = order[order.length - 1];
  const cl = c.classes.find((x) => x.classRef === classRef)!;
  const def = reg.getKind(classRef, "class");
  const newLevel = cl.level - 1;
  const lostSubclass = cl.subclassRef && (newLevel === 0 || newLevel < (def?.subclassLevel ?? 1)) ? cl.subclassRef : undefined;
  const classes = newLevel === 0 ? c.classes.filter((x) => x !== cl) : c.classes.map((x) => (x === cl ? { ...x, level: newLevel, ...(lostSubclass ? { subclassRef: undefined } : {}) } : x));
  // Hit point rolls are per class, in the order the levels were gained: the last one belongs to this level.
  const rolls = { ...c.hp.rolls };
  if (rolls[classRef]?.length) rolls[classRef] = rolls[classRef].slice(0, -1);
  if (newLevel === 0) delete rolls[classRef];
  let next: Character = { ...c, classes, levelLog: order.slice(0, -1), hp: { ...c.hp, rolls }, updatedAt: new Date().toISOString() };

  // Sources that no longer exist: the class (at 0 levels) and a lost subclass.
  const gone = new Set([...(newLevel === 0 ? [classRef] : []), ...(lostSubclass ? [lostSubclass] : [])]);
  return withoutSources(next, gone, reg);
}

/** Removes what came from sources the character no longer has, and picks whose slot is gone. */
function withoutSources(c: Character, gone: ReadonlySet<string>, reg: ContentRegistry): Character {
  let next = c;
  next = { ...next, spells: next.spells.filter((s) => !gone.has(s.source)), optionalFeatures: next.optionalFeatures.filter((o) => !gone.has(o.grantedBy)) };

  // Feats: keep only those whose slot still exists (ability scores are recomputed).
  const slots = new Set(featSlots(next, reg).map((s) => s.id));
  const feats = next.feats.filter((f) => slots.has(f.slot));
  if (feats.length !== next.feats.length) next = withFeats(next, feats);

  // Spell choices tied to a slot that's gone.
  const spellSlots = new Set(spellChoiceSlots(next, reg).map((s) => s.id));
  next = { ...next, spells: next.spells.filter((s) => s.kind !== "choice" || !s.choiceId || spellSlots.has(s.choiceId)) };

  // Options (invocations, metamagic…): at most the new allowance per group, keeping the earliest picks.
  const allowed = new Map(optionalFeatureSlots(next, reg).map((s) => [`${s.grantedBy}|${s.group}`, s.allowed]));
  const used = new Map<string, number>();
  next = {
    ...next,
    optionalFeatures: next.optionalFeatures.filter((o) => {
      const key = `${o.grantedBy}|${o.group}`;
      const n = (used.get(key) ?? 0) + 1;
      used.set(key, n);
      return n <= (allowed.get(key) ?? Infinity);
    }),
  };
  return next;
}

/** Takes back the choice of a subclass, with what it gave, so another can be chosen. */
export function dropSubclass(c: Character, classRef: string, reg: ContentRegistry): Character {
  const old = c.classes.find((x) => x.classRef === classRef)?.subclassRef;
  if (!old) return c;
  const classes = c.classes.map((x) => (x.classRef === classRef ? { ...x, subclassRef: undefined } : x));
  return withoutSources({ ...c, classes, updatedAt: new Date().toISOString() }, new Set([old]), reg);
}

/** Takes back every level of a class, with what they gave. */
export function dropClass(c: Character, classRef: string, reg: ContentRegistry): Character {
  const cl = c.classes.find((x) => x.classRef === classRef);
  if (!cl) return c;
  const { [classRef]: _, ...rolls } = c.hp.rolls;
  const next: Character = {
    ...c,
    classes: c.classes.filter((x) => x !== cl),
    levelLog: levelOrder(c).filter((r) => r !== classRef),
    hp: { ...c.hp, rolls },
    updatedAt: new Date().toISOString(),
  };
  return withoutSources(next, new Set([classRef, ...(cl.subclassRef ? [cl.subclassRef] : [])]), reg);
}
