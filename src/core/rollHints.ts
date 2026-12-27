/**
 * What a character's conditions, exhaustion and armor do to their own rolls ("Poisoned: disadvantage on attack rolls
 * and ability checks"), read from the packs' text. Only ever offered: many come with an "if" (while you can see
 * what frightens you) that the player knows and Weaver doesn't.
 */
import { ABILITY_NAMES } from "./abilities";
import type { Character } from "./character";
import { armorBurden } from "./encumbrance";
import { untrainedArmor } from "./proficiencies";
import type { ContentRegistry } from "./registry";
import type { Ability } from "./schema";

/** What a d20 roll is for. */
export interface RollAbout {
  kind: "attack" | "check" | "save";
  ability?: Ability;
  skill?: string;
}
export interface RollHint {
  /** The condition's ref, or the armor's. */
  ref: string;
  mode?: "advantage" | "disadvantage";
  /** Taken from the roll. */
  minus?: number;
}

/** Does "attack rolls and Dexterity saving throws" cover this roll? */
function covers(what: string, about: RollAbout): boolean {
  if (/\bd20 tests?\b/.test(what)) return true;
  if (about.kind === "attack") return /\battack rolls?\b/.test(what);
  if (about.kind === "check") return /\bability checks?\b/.test(what);
  if (!/\bsaving throws?\b/.test(what)) return false;
  const named = (Object.keys(ABILITY_NAMES) as Ability[]).filter((a) => what.includes(ABILITY_NAMES[a].toLowerCase()));
  return !named.length || (!!about.ability && named.includes(about.ability));
}

function hintIn(text: string, about: RollAbout, exhaustion: number): Omit<RollHint, "ref"> | undefined {
  const flat = text.toLowerCase().replace(/’/g, "'");
  for (const line of flat.split(/\n|\.\s|, and (?=your |the creature's )/)) {
    const s = line
      .replace(/\*\*[^*]*\*\*/g, "")
      .replace(/^[-\s]+/, "")
      .trim();
    // "| 3 | Disadvantage on attack rolls and saving throws |": a table by exhaustion level.
    const row = /^\|\s*(\d+)\s*\|\s*(dis)?advantage on ([^|]+)/.exec(s);
    if (row) {
      if (Number(row[1]) <= exhaustion && covers(row[3], about)) return { mode: row[2] ? "disadvantage" : "advantage" };
      continue;
    }
    const own = /^(?:you|the creature|an? [\w -]*creature) (?:has|have|makes?)\b.*?\b(dis)?advantage on (.+)$/.exec(s);
    if (own && covers(own[2].split(/\bwhile\b|\bagainst\b/)[0], about)) return { mode: own[1] ? "disadvantage" : "advantage" };
    const attacks = /^(?:your|the creature's) attack rolls have (dis)?advantage/.exec(s);
    if (attacks && about.kind === "attack") return { mode: attacks[1] ? "disadvantage" : "advantage" };
    const minus = /\broll is reduced by (\d+) times your exhaustion level/.exec(s);
    if (minus && exhaustion) return { minus: Number(minus[1]) * exhaustion };
  }
  return undefined;
}

export function rollHints(c: Character, reg: ContentRegistry, about: RollAbout): RollHint[] {
  const refs = [...c.play.conditions];
  const tired = c.play.exhaustion ? reg.all("condition").find((x) => x.name.toLowerCase() === "exhaustion")?.ref : undefined;
  if (tired && !refs.includes(tired)) refs.push(tired);
  const armor = about.skill === "Stealth" ? armorBurden(c, reg) : undefined;
  const worn: RollHint[] = armor?.stealth ? [{ ref: armor.ref, mode: "disadvantage" }] : [];
  const felt = refs.flatMap((ref) => {
    const def = reg.get(ref);
    const hint = def && hintIn(def.description, about, ref === tired ? c.play.exhaustion : 0);
    return hint ? [{ ref, ...hint }] : [];
  });
  // Without the training for what they wear: disadvantage on whatever takes Strength or Dexterity.
  const clumsy: RollHint[] =
    about.kind === "attack" || about.ability === "str" || about.ability === "dex"
      ? untrainedArmor(c, reg)
          .filter((a) => a.spoils)
          .map((a) => ({ ref: a.ref, mode: "disadvantage" }))
      : [];
  return [...worn, ...clumsy, ...felt];
}
