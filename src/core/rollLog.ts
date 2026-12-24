/**
 * Rolls the whole table sees. A player's rolls are already in their character's log, which the GM's device gets;
 * when the GM turns sharing on, the latest go on the campaign's board for everyone. The GM's own rolls are kept
 * on the campaign; the secret ones never leave the GM's device.
 */
import type { Campaign, SharedRoll } from "./campaign";
import type { Character } from "./character";

/** How many rolls the party's board carries, and how many of the GM's are kept. */
export const ROLLS_SHOWN = 40;
export const GM_ROLLS_KEPT = 60;

const newest = (rolls: SharedRoll[], n: number) => [...rolls].sort((a, b) => b.at.localeCompare(a.at)).slice(0, n);

const rollsOf = (c: Character): SharedRoll[] =>
  c.log.flatMap((e) => (e.kind === "roll" && e.amount !== undefined ? [{ id: e.id, by: c.id, at: e.at, label: e.name ?? "", total: e.amount, detail: e.detail ?? "", secret: false }] : []));

export const partyRolls = (party: Character[]): SharedRoll[] => newest(party.flatMap(rollsOf), ROLLS_SHOWN);

/** Every roll this device may show, newest first. `mine`: the player's own characters, current on this device. */
export function rollFeed(c: Campaign, mine: Character[] = []): SharedRoll[] {
  const own = new Set(mine.map((m) => m.id));
  const party = c.role === "dm" ? partyRolls(c.party) : [...partyRolls(mine), ...c.board.rolls.filter((r) => !r.by || !own.has(r.by))];
  return newest([...party, ...c.rolls], ROLLS_SHOWN);
}

export const addGmRoll = (c: Campaign, r: Omit<SharedRoll, "id" | "at" | "by">, now = new Date().toISOString()): Campaign => ({
  ...c,
  rolls: newest([{ ...r, id: crypto.randomUUID(), at: now }, ...c.rolls], GM_ROLLS_KEPT),
  updatedAt: now,
});
