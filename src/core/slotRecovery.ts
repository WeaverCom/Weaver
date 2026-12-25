/**
 * Features that give spell slots back without a long rest (Arcane Recovery, Natural Recovery, Magical Cunning),
 * read from their rules text: how many slots, up to which level, and the use they spend. The player picks the slots.
 */
import type { Character } from "./character";
import { resources, togglePactSlot, toggleSlot, useResource } from "./play";
import type { ContentRegistry } from "./registry";
import { spellSlots } from "./spellcasting";

export interface SlotRecovery {
  /** `<source ref>:<feature name>`. */
  id: string;
  name: string;
  /** "slots": levels of shared slots to choose; "pact": a number of pact slots. */
  kind: "slots" | "pact";
  /** Levels of slots, or pact slots, it gives back at most. */
  amount: number;
  /** Highest slot level it can give back. */
  maxLevel: number;
  /** Happens during a short rest. */
  onShortRest: boolean;
  /** The counter it spends, and whether a use is left (always, when nothing counts it). */
  resourceId?: string;
  ready: boolean;
}

const LEVELS = /\bcombined level (?:that is )?(?:equal to|no more than|equal to or less than|equal to no more than) half your [^.]{0,40}?level \(round(?:ed)? up\)/i;
const TOO_HIGH = /\bnone of (?:the slots|the spell slots|them) can be (?:level )?(\d)(?:st|nd|rd|th)?(?:[- ]level)?(?:\+| or higher)/i;
const HALF_PACT = /\bregain expended pact magic spell slots but no more than a number equal to half your maximum/i;
const ALL_PACT = /\bregain all your expended (?:pact magic spell slots|spell slots from your pact magic feature)/i;
/** "When you use your Magical Cunning feature, you regain all…": it makes another feature better. */
const BETTER = /\bwhen you use your ([\p{L}' ]+?) feature, you regain all your expended pact magic spell slots/iu;

export function slotRecoveries(c: Character, reg: ContentRegistry): SlotRecovery[] {
  const out: SlotRecovery[] = [];
  const better = new Set<string>();
  const counters = resources(c, reg);
  const pact = spellSlots(c, reg).pact?.count ?? 0;
  for (const cl of c.classes) {
    for (const src of [reg.getKind(cl.classRef, "class"), cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined]) {
      for (const f of src?.features ?? []) {
        if (f.level > cl.level) continue;
        const text = f.description.replace(/\s+/g, " ").replace(/’/g, "'");
        const improves = BETTER.exec(text);
        if (improves) {
          better.add(improves[1].toLowerCase());
          continue;
        }
        const levels = LEVELS.test(text);
        const some = HALF_PACT.test(text);
        if (!levels && !some && !ALL_PACT.test(text)) continue;
        const counter = f.resource ? counters.find((r) => r.id === `${src!.ref}#${f.resource!.name}`) : undefined;
        out.push({
          id: `${src!.ref}:${f.name}`,
          name: f.name,
          kind: levels ? "slots" : "pact",
          amount: levels ? Math.ceil(cl.level / 2) : some ? Math.ceil(pact / 2) : pact,
          maxLevel: levels ? Number(TOO_HIGH.exec(text)?.[1] ?? 10) - 1 : 9,
          onShortRest: /\b(?:finish|during) a short rest\b/i.test(text),
          ...(counter ? { resourceId: counter.id } : {}),
          ready: !counter || counter.used < counter.max,
        });
      }
    }
  }
  return out.filter((r) => r.amount > 0).map((r) => (r.kind === "pact" && better.has(r.name.toLowerCase()) ? { ...r, amount: pact } : r));
}

/** Expended slots a recovery could give back: how many of each level, level 1 first. */
export function recoverable(c: Character, r: SlotRecovery, reg: ContentRegistry): number[] {
  return spellSlots(c, reg).slots.map((max, i) => (i < Math.min(r.maxLevel, r.amount) ? Math.min(max, c.play.slotsUsed[i] ?? 0) : 0));
}

/** Gives back the slots chosen (their levels) and spends the feature's use. Unchanged when they're more than it gives. */
export function recoverSlots(c: Character, r: SlotRecovery, levels: number[], reg: ContentRegistry): Character {
  if (!r.ready || r.kind !== "slots" || !levels.length || levels.reduce((n, l) => n + l, 0) > r.amount) return c;
  const free = recoverable(c, r, reg);
  if (levels.some((l) => levels.filter((x) => x === l).length > (free[l - 1] ?? 0))) return c;
  const next = levels.reduce((x, l) => toggleSlot(x, l, false, reg), c);
  return r.resourceId ? useResource(next, r.resourceId, 1, reg) : next;
}

/** Gives back the pact slots it can and spends the feature's use. */
export function recoverPact(c: Character, r: SlotRecovery, reg: ContentRegistry): Character {
  const count = Math.min(r.amount, c.play.pactSlotsUsed);
  if (!r.ready || r.kind !== "pact" || count <= 0) return c;
  let next = c;
  for (let i = 0; i < count; i++) next = togglePactSlot(next, false, reg);
  return r.resourceId ? useResource(next, r.resourceId, 1, reg) : next;
}
