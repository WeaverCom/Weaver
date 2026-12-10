/** Familiars, mounts, summons and wild-shape forms: track their hit points next to the character's. */
import type { Character, Companion } from "./character";
import type { ContentRegistry } from "./registry";

const stamp = (c: Character, companions: Companion[]): Character => ({ ...c, companions, updatedAt: new Date().toISOString() });

/** Adds a companion, from a pack stat block when `creatureRef` resolves, else blank for the player to fill in. */
export function addCompanion(c: Character, input: { name: string; creatureRef?: string }, reg: ContentRegistry): Character {
  const def = input.creatureRef ? reg.getKind(input.creatureRef, "creature") : undefined;
  const hp = def?.hp?.average ?? 1;
  const ac = def?.ac;
  const companion: Companion = {
    id: crypto.randomUUID(),
    name: input.name.trim() || def?.name || "Companion",
    ...(def ? { creatureRef: def.ref } : {}),
    hpMax: hp,
    hpCurrent: hp,
    ...(typeof ac === "number" ? { ac } : {}),
    ...(def?.speed
      ? {
          speed: Object.entries(def.speed)
            .map(([k, v]) => `${k} ${v}`)
            .join(", "),
        }
      : {}),
    notes: "",
  };
  return stamp(c, [...c.companions, companion]);
}

export const updateCompanion = (c: Character, id: string, patch: Partial<Companion>): Character =>
  stamp(
    c,
    c.companions.map((x) => (x.id === id ? { ...x, ...patch, hpCurrent: Math.max(0, Math.min(patch.hpMax ?? x.hpMax, patch.hpCurrent ?? x.hpCurrent)) } : x)),
  );

/** Damage (negative heals) a companion, never below 0 or above its maximum. */
export const hurtCompanion = (c: Character, id: string, amount: number): Character =>
  stamp(
    c,
    c.companions.map((x) => (x.id === id ? { ...x, hpCurrent: Math.max(0, Math.min(x.hpMax, x.hpCurrent - amount)) } : x)),
  );

export const removeCompanion = (c: Character, id: string): Character =>
  stamp(
    c,
    c.companions.filter((x) => x.id !== id),
  );
