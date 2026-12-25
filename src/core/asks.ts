/**
 * What the GM asks of characters during play: make a save, take 12 damage, a condition, XP, a rest. It travels in
 * the shared campaign; each player answers with a tap in Play, and the answer travels back on their character. So
 * the player keeps control of their sheet, and nobody has to say numbers twice.
 */
import type { Ask, Campaign } from "./campaign";
import { touch as touchCampaign } from "./campaign";
import type { Character } from "./character";
import type { ContentRegistry } from "./registry";
import { damage, heal, longRest, setPlay, shortRest } from "./play";

/** After this long an ask nobody answered no longer matters (XP does: it's earned). */
const STALE_MS = 12 * 3_600_000;
const KEPT = 60;

export type NewAsk = Pick<Ask, "to" | "kind"> & Partial<Pick<Ask, "what" | "amount" | "dc">>;

export function ask(c: Campaign, a: NewAsk, now = new Date().toISOString()): Campaign {
  if (!a.to.length) return c;
  return touchCampaign({ ...c, asks: [...c.asks, { what: "", ...a, id: crypto.randomUUID(), at: now }].slice(-KEPT) });
}

export const dropAsk = (c: Campaign, id: string): Campaign => touchCampaign({ ...c, asks: c.asks.filter((a) => a.id !== id) });

const fresh = (a: Ask, now: number) => a.kind === "xp" || now - Date.parse(a.at) < STALE_MS;

/** What this character's player still has to answer, oldest first. */
export function asksFor(c: Pick<Campaign, "asks"> | undefined, ch: Character, now = Date.now()): Ask[] {
  const done = new Set(ch.asked.map((x) => x.id));
  return (c?.asks ?? []).filter((a) => a.to.includes(ch.id) && !done.has(a.id) && fresh(a, now));
}

/** What a character answered; undefined while it hasn't. */
export const answerOf = (a: Ask, ch: Character): number | undefined => ch.asked.find((x) => x.id === a.id)?.result;

/** The GM's latest rolls asked for, still worth showing. */
export const openRolls = (c: Pick<Campaign, "asks">, now = Date.now()): Ask[] => c.asks.filter((a) => a.kind === "roll" && fresh(a, now)).slice(-3);

/**
 * Asks that reach someone: the GM's own characters on this device, and those of players connected to the
 * campaign. Others can't answer, so there's nothing to ask them.
 */
export const canAsk = (c: Pick<Campaign, "link">, ch: Character, own: ReadonlySet<string>) => !!c.link || own.has(ch.id);

/** Notes the answer: a roll's total, or 1 (taken) / 0 (turned down). */
const answered = (ch: Character, a: Ask, result: number): Character => ({ ...ch, asked: [...ch.asked, { id: a.id, result: Math.round(result) }].slice(-200), updatedAt: new Date().toISOString() });

export const answerRoll = (ch: Character, a: Ask, total: number) => answered(ch, a, total);
export const turnDown = (ch: Character, a: Ask) => answered(ch, a, 0);

/** Does what was asked. `amount` is what the player says it comes to (half of it, resisted…). */
export function accept(ch: Character, a: Ask, reg: ContentRegistry, amount = a.amount ?? 0): Character {
  let next = ch;
  if (a.kind === "damage") next = damage(ch, amount, reg);
  if (a.kind === "heal") next = heal(ch, amount, reg);
  if (a.kind === "xp") next = { ...ch, xp: Math.min(10_000_000, ch.xp + amount) };
  if (a.kind === "rest") next = a.what === "long" ? longRest(ch, reg) : shortRest(ch, reg);
  if (a.kind === "condition") {
    const def = reg.all("condition").find((x) => x.name.toLowerCase() === a.what.toLowerCase());
    if (def && !ch.play.conditions.includes(def.ref)) next = setPlay(ch, { conditions: [...ch.play.conditions, def.ref] });
  }
  return answered(next, a, 1);
}

/** What a fight was worth: the foes that fell, and their XP by the packs' own numbers. */
export function fightWorth(c: Pick<Campaign, "combat">, worthOf: (creatureRef: string) => number | undefined): { fallen: number; foes: number; total: number } {
  const foes = (c.combat?.combatants ?? []).filter((x) => !x.characterId);
  const down = foes.filter((x) => x.hp === 0);
  return { foes: foes.length, fallen: down.length, total: down.reduce((n, x) => n + ((x.creatureRef && worthOf(x.creatureRef)) || 0), 0) };
}
