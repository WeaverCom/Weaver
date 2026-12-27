/**
 * Using up a carried item: what it does to whoever uses it, read from its rules text (both editions' wording),
 * so items from any pack work. A potion heals, gives temporary hit points, ends conditions or stays on the
 * character for its time; something thrown says what it deals. An item whose text says none of this is simply
 * used up. Dice are never rolled here: the caller passes what was rolled.
 */
import { ABILITY_NAMES } from "./abilities";
import { abilityModifier, proficiencyBonus, totalLevel, type Character, type InventoryEntry } from "./character";
import { formatFormula, parseDice, type DiceFormula } from "./dice";
import { durationRounds } from "./durations";
import { itemByName } from "./equipment";
import { abilityScores, inventoryItem } from "./modifiers";
import { consumeItem, damage, heal, setPlay, setTempHp } from "./play";
import type { ContentRegistry, IndexedEntity } from "./registry";
import type { Ability } from "./schema";

export interface ItemUse {
  /** Hit points it gives back, gives as temporary ones or takes from its user ("hurt"), or damage it deals to others. */
  does?: { what: "heal" | "temp" | "hurt" | "deal"; formula: DiceFormula; text: string; type: string };
  /** The save it asks for. */
  save?: { ability: Ability; dc: number };
  /** It stays on its user: for so many rounds, or until they end it. */
  lasts?: { rounds?: number };
  /** Conditions it ends, by name in lower case. */
  ends: string[];
}

const DICE = String.raw`\d+d\d+(?:\s*[+−-]\s*\d+\b(?!\s*d\d))?`;
const AMOUNT = String.raw`(?:\d+\s*\(\s*)?(${DICE}|\d+\b(?!d))\s*\)?`;
const ABILITY = Object.values(ABILITY_NAMES).join("|");
const abilityOf = (name: string) => (Object.keys(ABILITY_NAMES) as Ability[]).find((a) => ABILITY_NAMES[a].toLowerCase() === name.toLowerCase())!;
const re = (source: string) => new RegExp(source, "i");

const HEAL = [re(String.raw`\b(?:regains?|restores?|recovers?)\b[^.]*?\b${AMOUNT} hit points`), re(String.raw`\b(?:regains?|restores?|recovers?)\b[^.]*?\bhit points equal to ${AMOUNT}`)];
const TEMP = [re(`${AMOUNT} temporary hit points`), re(`temporary hit points equal to ${AMOUNT}`)];
const HURT = re(String.raw`\byou take ${AMOUNT}\s+(?:([a-z]+)\s+)?damage`);
const DEAL = re(String.raw`\b(?:takes?|taking|deals?) (?:an extra )?(?:\d+\s*\(\s*)?(${DICE})\s*\)?\s+(?:([a-z]+)\s+)?damage`);
const SAVES = /\b(?:must (?:succeed|make)|makes?)\b[^.]*\bsaving throw/i;

function amount(text: string): { formula: DiceFormula; text: string } {
  const formula = parseDice(text) ?? { terms: [], modifier: Number(text) };
  return { formula, text: formula.terms.length ? formatFormula(formula) : String(formula.modifier) };
}

function whatItDoes(text: string, sentences: string[]): ItemUse["does"] {
  const first = (list: RegExp[], among: string[]) => among.flatMap((s) => list.map((r) => r.exec(s)?.[1])).find(Boolean);
  // Healing that comes turn by turn isn't what using it gives at once.
  const healed = first(
    HEAL,
    sentences.filter((s) => !/\bat the (?:start|end) of\b/i.test(s)),
  );
  if (healed) return { what: "heal", ...amount(healed), type: "" };
  const temp = first(TEMP, sentences);
  if (temp) return { what: "temp", ...amount(temp), type: "" };
  const hurt = HURT.exec(text);
  const m = hurt ?? DEAL.exec(text);
  return m ? { what: hurt ? "hurt" : "deal", ...amount(m[1]), type: (m[2] ?? "").toLowerCase() } : undefined;
}

function saveIn(text: string, c: Character, reg: ContentRegistry): ItemUse["save"] {
  const fixed = re(String.raw`\bDC (\d+) (${ABILITY}) saving throw`).exec(text);
  if (fixed) return { ability: abilityOf(fixed[2]), dc: Number(fixed[1]) };
  const own = re(String.raw`\b(${ABILITY}) saving throw \(DC (\d+) plus your (${ABILITY}) modifier and (?:your )?proficiency bonus\)`).exec(text);
  if (!own) return undefined;
  return { ability: abilityOf(own[1]), dc: Number(own[2]) + abilityModifier(abilityScores(c, reg)[abilityOf(own[3])]) + proficiencyBonus(Math.max(1, totalLevel(c))) };
}

/** How long it's on whoever used it. What a failed save brings doesn't count: the player says how that went. */
function lastsIn(sentences: string[]): ItemUse["lasts"] {
  const own = sentences.filter((s) => !SAVES.test(s));
  for (const s of own) {
    const m = /\bfor (?:up to |the next )?(\d+ (?:round|minute|hour|day)s?)\b/i.exec(s);
    if (m) return { rounds: durationRounds(m[1]) };
  }
  // "for 1d4 hours", "you gain the effect of the Clairvoyance spell".
  return own.some((s) => /\bfor \d+d\d+ (?:round|minute|hour|day)s?\b|\bgains? the\b[^.]*\beffects?\b/i.test(s)) ? {} : undefined;
}

/** The item's entry: its own, or the pack item its name says it is. */
const itemDef = (e: InventoryEntry, reg: ContentRegistry): IndexedEntity<"item"> | undefined => inventoryItem(e, reg).def ?? (e.name ? itemByName(e.name, reg) : undefined);
const itemText = (e: InventoryEntry, reg: ContentRegistry) => (itemDef(e, reg)?.description || e.notes).replace(/’/g, "'");

export function itemUse(c: Character, e: InventoryEntry, reg: ContentRegistry): ItemUse {
  const text = itemText(e, reg);
  const sentences = text.split(/\n+|(?<=[.!?])\s+/);
  const read = whatItDoes(text, sentences);
  const deals = read?.what === "deal";
  const drunk = /\b(?:drink(?:s|ing)?|swallow(?:s|ing)?)\b/i.test(text);
  // A potion that lets its drinker breathe fire deals its damage later, from the effect it leaves.
  const does = deals && drunk ? undefined : read;
  const save = saveIn(text, c, reg);
  // Thrown, splashed or poured on someone else: nothing of it stays on whoever used it.
  const aimed = !drunk && (deals || /\b(?:throw|throwing|splash)\b/i.test(text));
  const lasts = aimed ? undefined : (lastsIn(sentences) ?? (deals ? {} : undefined));
  const names = new Set(reg.all("condition").map((x) => x.name.toLowerCase()));
  const ends = sentences.flatMap((s) =>
    /\b(?:removes?|cures?)\b|\bends? (?:on you|the)\b/i.test(s) && !/\bsaving throws?\b/i.test(s) ? [...names].filter((n) => new RegExp(String.raw`\b${n}\b`, "i").test(s)) : [],
  );
  return { ...(does ? { does } : {}), ...(save ? { save } : {}), ...(lasts ? { lasts } : {}), ends: [...new Set(ends)] };
}

/** Is it used up when used? The pack says so; for something the player wrote, its notes do (a salve that heals). */
export function isUsedUp(c: Character, e: InventoryEntry, reg: ContentRegistry): boolean {
  const def = itemDef(e, reg);
  if (def) return !!def.consumable;
  const what = itemUse(c, e, reg).does?.what;
  return what === "heal" || what === "temp";
}

/**
 * Uses one up: it leaves the inventory and does to the character what its text says. `rolled` is what its dice
 * came to; without it, only what needs no dice happens (its hit points may have gone to someone else).
 */
export function spendItem(c: Character, entryId: string, reg: ContentRegistry, rolled?: number): Character {
  const e = c.inventory.find((x) => x.id === entryId);
  if (!e || e.quantity <= 0) return c;
  const use = itemUse(c, e, reg);
  const { name } = inventoryItem(e, reg);
  const def = itemDef(e, reg);
  let next = consumeItem(c, entryId, reg);
  if (rolled !== undefined && rolled > 0) {
    if (use.does?.what === "heal") next = heal(next, rolled, reg);
    if (use.does?.what === "temp") next = setTempHp(next, rolled);
    if (use.does?.what === "hurt") next = damage(next, rolled, reg);
  }
  if (use.ends.length) {
    const ended = (ref: string) => use.ends.includes(reg.get(ref)?.name.toLowerCase() ?? "");
    next = setPlay(next, { conditions: next.play.conditions.filter((ref) => !ended(ref)), ...(use.ends.includes("exhaustion") ? { exhaustion: 0 } : {}) });
  }
  if (use.lasts) {
    // A second one doesn't add up with the first: its time starts over. Attack and damage bonuses are the coated weapon's.
    const effect = {
      id: crypto.randomUUID(),
      name,
      description: itemText(e, reg).slice(0, 2_000),
      modifiers: (def?.modifiers ?? []).filter((m) => m.target !== "attack" && m.target !== "damage"),
      ...(use.lasts.rounds ? { rounds: use.lasts.rounds } : {}),
    };
    next = setPlay(next, { effects: [...next.play.effects.filter((x) => x.name !== name || x.description !== effect.description), effect] });
  }
  return next;
}
