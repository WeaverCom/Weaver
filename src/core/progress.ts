/**
 * Advancing: experience points, status (active, retired, dead) and the GM's say over level-ups.
 */
import { totalLevel, type Character } from "./character";
import type { Campaign } from "./campaign";
import { mixStatus } from "./mixing";

/** XP needed to reach level 2..20 (SRD). */
export const XP_FOR_LEVEL = [0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000];

/** The level these XP are worth (1..20). */
export function levelForXp(xp: number): number {
  let level = 1;
  XP_FOR_LEVEL.forEach((need, i) => {
    if (xp >= need) level = i + 1;
  });
  return level;
}

/** XP still missing for the next level, or undefined at level 20. */
export const xpToNext = (c: Character): number | undefined => {
  const level = totalLevel(c);
  return level >= 20 ? undefined : Math.max(0, XP_FOR_LEVEL[level] - c.xp);
};

/** Does the character's XP already cover a higher level than they have? */
export const readyToLevel = (c: Character): boolean => totalLevel(c) > 0 && totalLevel(c) < 20 && levelForXp(c.xp) > totalLevel(c);

export const addXp = (c: Character, amount: number): Character => ({ ...c, xp: Math.max(0, c.xp + Math.round(amount)), updatedAt: new Date().toISOString() });

/** Retire or kill a character (frozen but kept), or bring them back. */
export const setStatus = (c: Character, status: Character["status"]): Character => ({ ...c, status, updatedAt: new Date().toISOString() });
export const isFrozen = (c: Pick<Character, "status">) => c.status !== "active";

/** Key of the GM's decision on one level-up, in Campaign.mixes. */
export const levelKey = (level: number) => `level:${level}`;

/**
 * May the character take their next level? Always, unless the campaign has the GM approve level-ups,
 * in which case the GM must have approved that level.
 */
export function levelUpAllowed(campaign: Pick<Campaign, "rules" | "mixes"> | undefined, c: Character): boolean {
  if (!campaign?.rules.approveLevelUps) return true;
  return mixStatus(campaign.mixes, c.id, levelKey(totalLevel(c) + 1)) === "approved";
}

/** The player asks their GM for the next level (travels with the character). */
export const requestLevelUp = (c: Character): Character => (totalLevel(c) >= 20 ? c : { ...c, levelRequest: totalLevel(c) + 1, updatedAt: new Date().toISOString() });

/** Characters in the party with a level-up waiting for the GM. */
export const levelRequests = (campaign: Campaign): { character: Character; level: number }[] =>
  campaign.party.flatMap((m) =>
    m.levelRequest && m.levelRequest > totalLevel(m) && mixStatus(campaign.mixes, m.id, levelKey(m.levelRequest)) === "pending" ? [{ character: m, level: m.levelRequest }] : [],
  );
