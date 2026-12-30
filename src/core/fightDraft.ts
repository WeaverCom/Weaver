/**
 * A fight made up on the spot, by the packs' own numbers for how hard a fight is (core/difficulty.ts): one or two
 * kinds of foe that come to about what the party can take. For tables without a GM, and GMs in a hurry.
 */
import type { EncounterMember } from "./campaign";
import type { Roller } from "./dice";
import { fightGuide } from "./difficulty";
import type { ContentRegistry, IndexedEntity } from "./registry";

type Creature = IndexedEntity<"creature">;
const MOST_FOES = 8;

/** How hard fights can be here, easiest first; empty when no rule in the packs says. */
export const fightLevels = (reg: ContentRegistry): string[] => fightGuide(reg)?.levels.map((l) => l.name) ?? [];

/** Kinds of creature there are to fight ("Undead"), without their subtypes. */
export const foeKinds = (reg: ContentRegistry): string[] => [...new Set(reg.all("creature").map((m) => kindOf(m)))].filter(Boolean).sort();
export const kindOf = (m: Pick<Creature, "creatureType">) =>
  m.creatureType
    .replace(/\(.*$/, "")
    .replace(/^.*\bswarm of \w+ /i, "")
    .trim();

export function draftFight(reg: ContentRegistry, levels: number[], level: number, roll: Roller, kind?: string): Omit<EncounterMember, "id">[] | undefined {
  const guide = fightGuide(reg);
  const hard = guide?.levels[level];
  const party = levels.filter((l) => l > 0);
  if (!guide || !hard || !party.length) return undefined;
  const budget = party.reduce((n, l) => n + (hard.perCharacter[Math.min(l, hard.perCharacter.length) - 1] ?? 0), 0);
  const top = Math.max(...party);
  // Alone, one strong foe is less fun and deadlier than its number says: no foe is worth more than half a big party's budget.
  const most = party.length > 2 ? budget : budget * 0.8;
  const worthy = (max: number, min: number) =>
    reg.all("creature").flatMap((m) => {
      const worth = guide.worth[m.cr] ?? 0;
      return worth > 0 && worth <= max && worth >= min && Number(m.cr.includes("/") ? 0 : m.cr) <= top && (!kind || kindOf(m) === kind) ? [{ m, worth }] : [];
    });
  const from = worthy(most, budget / MOST_FOES);
  const pool = from.length ? from : worthy(most, 1);
  if (!pool.length) return undefined;
  const pick = <T>(list: T[]): T => list[Math.min(list.length, Math.max(1, roll(list.length))) - 1];
  const first = pick(pool);
  const member = ({ m }: (typeof pool)[number], count: number): Omit<EncounterMember, "id"> => ({ name: m.name, creatureRef: m.ref, count, hpMax: m.hp.average, ac: m.ac, notes: "" });
  // Never many more than the party: numbers win fights.
  const crowd = Math.min(MOST_FOES, party.length * 2);
  const count = Math.max(1, Math.min(crowd, Math.floor(budget / first.worth)));
  const left = budget - count * first.worth;
  const friends = pool.filter((p) => p.m.ref !== first.m.ref && p.worth <= left && kindOf(p.m) === kindOf(first.m));
  if (count < crowd && friends.length) {
    const second = pick(friends);
    return [member(first, count), member(second, Math.max(1, Math.min(crowd - count, Math.floor(left / second.worth))))];
  }
  return [member(first, count)];
}
