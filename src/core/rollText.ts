/**
 * The rolls written inside rules text: dice ("2d6 + 3") and attack bonuses ("+5 to hit", "Attack Roll: +5"), so
 * the interface can make each one roll where it's read. Read from the text, so any pack's words work.
 */
import { formatFormula, parseDice } from "./dice";

export interface RollPart {
  text: string;
  /** Dice to roll, as parseDice reads them. */
  dice?: string;
  /** A d20 roll's bonus. */
  bonus?: number;
  /** For an attack: the damage its text gives first, for a critical hit. */
  damage?: string;
}

const DICE = String.raw`\b\d{1,2}d\d{1,3}(?:\s*[+−–-]\s*\d+\b(?!\s*d\d))?`;
const ROLL = new RegExp(String.raw`(${DICE})|(attack roll:\s*)([+−-]\d+)|([+−-]\d+)(?=\s+to hit\b)`, "gi");
const plain = (s: string) => s.replace(/[−–]/g, "-");

/** The text in pieces, those that are rolls marked. Joining every `text` gives the text back. */
export function rollParts(text: string): RollPart[] {
  const out: RollPart[] = [];
  let last = 0;
  const push = (p: RollPart) => p.text && out.push(p);
  for (const m of text.matchAll(ROLL)) {
    const lead = m[2] ?? "";
    push({ text: text.slice(last, m.index) + lead });
    const shown = m[0].slice(lead.length);
    last = m.index + m[0].length;
    if (m[1]) {
      const f = parseDice(plain(m[1]));
      push(f ? { text: shown, dice: formatFormula(f) } : { text: shown });
    } else {
      const next = new RegExp(DICE, "i").exec(text.slice(last).split("\n")[0]);
      const f = next ? parseDice(plain(next[0])) : undefined;
      push({ text: shown, bonus: Number(plain(shown)), ...(f ? { damage: formatFormula(f) } : {}) });
    }
  }
  push({ text: text.slice(last) });
  return out;
}
