/**
 * What a spell rolls: an attack, the save it asks for, and its damage or healing at the level it's cast. Read
 * from the spell's own text (both editions' wording), so spells from any pack roll. A spell whose text doesn't
 * say it this way simply has no button.
 */
import type { DiceFormula, DiceTerm } from "./dice";
import { formatFormula, parseDice } from "./dice";
import type { IndexedEntity } from "./registry";
import type { Ability } from "./schema";

export interface SpellRoll {
  /** Makes a spell attack. */
  attack: boolean;
  /** The save its targets make. */
  save?: Ability;
  effect?: { formula: DiceFormula; text: string; heals: boolean; type: string };
}

const ABILITIES: Record<string, Ability> = { strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha" };
const DICE = String.raw`\d+d\d+(?:\s*\+\s*\d+\b(?!\s*d\d))?`;

/** Adds `times` × the dice in `more` to a formula, joining dice of the same size. */
function plus(f: DiceFormula, more: DiceFormula | undefined, times: number): DiceFormula {
  if (!more || times <= 0) return f;
  const terms: DiceTerm[] = f.terms.map((x) => ({ ...x }));
  for (const x of more.terms) {
    const same = terms.find((y) => y.die === x.die);
    if (same) same.count += x.count * times;
    else terms.push({ ...x, count: x.count * times });
  }
  return { terms, modifier: f.modifier + more.modifier * times };
}

/** A cantrip's dice at a character level: the "(2d10)" its text gives for the highest level reached. */
function cantripDice(text: string, level: number): DiceFormula | undefined {
  let best: { at: number; dice: string } | undefined;
  for (const m of text.matchAll(/(\d+)(?:st|nd|rd|th)?(?:[ -]level)?\s*\((\d+d\d+)\)/gi)) {
    const at = Number(m[1]);
    if (at <= level && at > (best?.at ?? 0)) best = { at, dice: m[2] };
  }
  return best && parseDice(best.dice);
}

/** How a spell grows with its slot: the dice added for each step, and the level the steps count from. `type`: only this damage. */
function growth(text: string, type: string): { dice: DiceFormula; every: number; above: number } | undefined {
  const m = /([^.\n]*)\bincreases? by (\d+d\d+)(?:[^.]*?)for (?:each|every)( two)? (?:spell )?slot levels? above (?:level )?(\d)/i.exec(text);
  if (!m) return undefined;
  const named = [...m[1].matchAll(/([a-z]+) damage/gi)].map((x) => x[1].toLowerCase()).filter((x) => x !== "the");
  if (type && named.length && !named.includes(type)) return undefined;
  const dice = parseDice(m[2]);
  return dice ? { dice, every: m[3] ? 2 : 1, above: Number(m[4]) } : undefined;
}

/**
 * @param at    the slot level it's cast with, and the character's level (which cantrips grow with)
 * @param modifier the spellcasting ability modifier, for spells that add it
 */
export function spellRoll(def: Pick<IndexedEntity<"spell">, "level" | "description" | "higherLevel">, at: { slot: number; level: number }, modifier: number): SpellRoll {
  const text = def.description;
  const all = `${text}\n${def.higherLevel ?? ""}`;
  const save = /\b(strength|dexterity|constitution|intelligence|wisdom|charisma) saving throw/i.exec(text)?.[1].toLowerCase();
  const out: SpellRoll = { attack: /\bspell attack\b/i.test(text), ...(save ? { save: ABILITIES[save] } : {}) };

  const hurt = new RegExp(String.raw`(${DICE})(\s*(?:\+|plus) your spellcasting ability modifier)?\s+(?:([a-z]+)\s+)?damage`, "i").exec(text);
  const mend = new RegExp(String.raw`(?:regains?|restores?)[^.]*?(${DICE})(\s*(?:\+|plus) your spellcasting ability modifier)?`, "i").exec(text);
  const heals = !!mend && (!hurt || mend.index < hurt.index);
  const m = heals ? mend : hurt;
  let formula = m ? parseDice(m[1]) : undefined;
  if (!m || !formula) return out;
  const type = heals ? "" : (hurt?.[3] ?? "").toLowerCase();
  if (def.level === 0) formula = cantripDice(all, at.level) ?? formula;
  else {
    const g = growth(all, type);
    if (g) formula = plus(formula, g.dice, Math.floor((at.slot - g.above) / g.every));
  }
  if (m[2]) formula = { ...formula, modifier: formula.modifier + modifier };
  return { ...out, effect: { formula, text: formatFormula(formula), heals, type } };
}
