/**
 * What a foe can only do so often: "(3/Day)", "(Recharge 5–6)" and legendary actions, read from its stat block's
 * names. What's spent is kept on the combatant (`used`), by the action's name.
 */
import type { Combatant } from "./campaign";
import type { IndexedEntity } from "./registry";

/** The key legendary actions are counted under, whichever is taken. */
export const LEGENDARY = "legendary";

export interface FoeUse {
  key: string;
  max: number;
  /** Comes back on this roll of a d6, or higher. */
  recharge?: number;
}

/** The limit in an action's name; undefined when it has none. */
export function useOf(name: string): FoeUse | undefined {
  const inside = /\(([^)]*)\)\s*$/.exec(name)?.[1] ?? "";
  const recharge = /\brecharge (\d)/i.exec(inside);
  if (recharge) return { key: name, max: 1, recharge: Number(recharge[1]) };
  if (/\brecharges? after\b/i.test(inside)) return { key: name, max: 1 };
  const day = /\b(\d+)\s*\/\s*day\b/i.exec(inside);
  return day ? { key: name, max: Number(day[1]) } : undefined;
}

/** Every limited use of a stat block. Three legendary actions a round, as the rules have it, unless a trait says otherwise. */
export function foeUses(def: IndexedEntity<"creature"> | undefined): FoeUse[] {
  if (!def) return [];
  const parts = [...def.traits, ...def.actions, ...def.bonusActions, ...def.reactions];
  const uses = parts.flatMap((p) => useOf(p.name) ?? []);
  if (def.legendaryActions.length) {
    const said = [...parts, ...def.legendaryActions].map((p) => /\b(\d) legendary actions?\b|legendary action uses: (\d)/i.exec(p.description)).find(Boolean);
    uses.push({ key: LEGENDARY, max: Number(said?.[1] ?? said?.[2] ?? 3) });
  }
  return uses;
}

export const usesLeft = (x: Pick<Combatant, "used">, u: FoeUse) => Math.max(0, u.max - (x.used?.[u.key] ?? 0));

/** Spends (+1) or gives back (-1) a use. */
export const spendUse = (x: Pick<Combatant, "used">, u: FoeUse, delta: 1 | -1): NonNullable<Combatant["used"]> => ({
  ...x.used,
  [u.key]: Math.max(0, Math.min(u.max, (x.used?.[u.key] ?? 0) + delta)),
});
