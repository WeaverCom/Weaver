/**
 * Fights that change as they go: at its round, each event is announced and each wave of reinforcements joins.
 * Only the GM knows what's coming; players see the newcomers once they're in the fight.
 */
import type { Combat, Combatant } from "./campaign";
import type { FightEvent } from "./gmRecords";

const happens = (e: FightEvent, round: number) => e.round === round || (!!e.every && round > e.round && (round - e.round) % e.every === 0);
export const eventsAt = (combat: Pick<Combat, "events">, round: number): FightEvent[] => (combat.events ?? []).filter((e) => happens(e, round));

/** The next round after this one when something happens, by event or by wave. */
export function comingUp(combat: Pick<Combat, "events" | "waves" | "round">): { round: number; events: FightEvent[]; foes: string[] } | undefined {
  const rounds = [
    ...(combat.events ?? []).flatMap((e) => {
      if (e.round > combat.round) return [e.round];
      return e.every ? [e.round + (Math.floor((combat.round - e.round) / e.every) + 1) * e.every] : [];
    }),
    ...(combat.waves ?? []).filter((w) => w.round > combat.round).map((w) => w.round),
  ];
  if (!rounds.length) return undefined;
  const round = Math.min(...rounds);
  return { round, events: eventsAt(combat, round), foes: (combat.waves ?? []).filter((w) => w.round === round).flatMap((w) => w.foes.map((f) => f.name)) };
}

/** A name nobody in the fight has: "Wolf 2" becomes "Wolf 5" when there are four. */
function freeName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name;
  const plain = name.replace(/\s+\d+$/, "");
  let n = 2;
  while (taken.has(`${plain} ${n}`)) n++;
  return `${plain} ${n}`;
}

/** Brings in the waves due by now. They have no initiative yet: nobody rolls until the GM says so. */
export function joinWaves(combat: Combat): Combat {
  const due = (combat.waves ?? []).filter((w) => w.round <= combat.round);
  if (!due.length) return combat;
  const taken = new Set(combat.combatants.map((x) => x.name));
  const joined = due
    .flatMap((w) => w.foes)
    .map((x): Combatant => {
      const name = freeName(x.name, taken);
      taken.add(name);
      return { ...x, name, joined: combat.round };
    });
  return { ...combat, combatants: [...combat.combatants, ...joined], waves: combat.waves?.filter((w) => w.round > combat.round) };
}
