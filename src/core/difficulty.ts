/**
 * How hard a prepared fight is for this party, by the numbers of whichever rule in the packs has them
 * (schema.ts FightGuide). Nothing here knows a ruleset: without such a rule there's no answer.
 */
import type { Character } from "./character";
import type { Encounter } from "./campaign";
import type { ContentRegistry } from "./registry";
import type { FightGuide } from "./schema";

export const fightGuide = (reg: ContentRegistry): FightGuide | undefined => {
  const found = reg.all("rule").flatMap((r) => (r.fightGuide ? [r.fightGuide] : []));
  return found.find((g) => g.levels.length) ?? found[0];
};

export interface Difficulty {
  unit: string;
  /** What the foes are worth together. */
  total: number;
  /** The party's budget for each level, easiest first. */
  budgets: { name: string; points: number }[];
  /** The hardest budget the foes reach: its place in `budgets`; -1 when below them all. Unset without budgets or a party. */
  reached?: number;
  /** Foes without a known worth (no stat block, or an unknown rating): not counted. */
  unknown: string[];
}

export function difficulty(enc: Pick<Encounter, "members">, levels: number[], reg: ContentRegistry): Difficulty | undefined {
  const guide = fightGuide(reg);
  if (!guide || !enc.members.length) return undefined;
  const unknown: string[] = [];
  let total = 0;
  for (const m of enc.members) {
    const cr = m.creatureRef ? reg.getKind(m.creatureRef, "creature")?.cr : undefined;
    const worth = cr === undefined ? undefined : guide.worth[cr];
    if (worth === undefined) unknown.push(m.name);
    else total += worth * m.count;
  }
  const party = levels.filter((l) => l > 0);
  const budgets = party.length ? guide.levels.map((g) => ({ name: g.name, points: party.reduce((n, l) => n + (g.perCharacter[Math.min(l, g.perCharacter.length) - 1] ?? 0), 0) })) : [];
  return { unit: guide.unit, total, budgets, ...(budgets.length ? { reached: budgets.reduce((r, b, i) => (total >= b.points ? i : r), -1) } : {}), unknown };
}

/** Characters who'd fight: active ones. */
export const fighting = (party: Character[]) => party.filter((p) => p.status === "active");
