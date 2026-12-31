/**
 * What a rest leaves on a character: conditions, effects, switched-on features and concentration. The rules don't
 * end all of them (a poison may outlast the night), and Weaver can't know what the table decided, so the player is
 * asked. Each comes with a likely answer, for the player to change.
 */
import type { Character } from "./character";
import { durationRounds } from "./durations";
import { endConcentration, HOUR, setPlay, toggleFeatures } from "./play";
import { nameFromRef, type ContentRegistry } from "./registry";
import { txName } from "../i18n/content";

export interface StillActive {
  kind: "condition" | "effect" | "switch" | "concentration";
  id: string;
  name: string;
  /** Rounds it still has, when that's counted. */
  rounds?: number;
  /** The likely answer: does it go on after the rest? */
  keep: boolean;
}

/** What's still on a character who has just rested (`rested`: after shortRest, longRest or a game system's own rest). */
export function stillActive(rested: Character, reg: ContentRegistry): StillActive[] {
  const { conditions, effects, concentration } = rested.play;
  const nameOf = (ref: string) => {
    const def = reg.get(ref);
    return def ? txName(def) : nameFromRef(ref);
  };
  const out: StillActive[] = conditions.map((ref) => ({ kind: "condition", id: ref, name: nameOf(ref), keep: true }));
  if (concentration) {
    // With durations tracked, a spell that ran out has already ended. Without, its text says how long it can last.
    const rounds = effects.find((e) => e.spell === concentration)?.rounds;
    const longest = durationRounds(reg.getKind(concentration, "spell")?.duration);
    out.push({ kind: "concentration", id: concentration, name: nameOf(concentration), ...(rounds ? { rounds } : {}), keep: !!rounds || longest === undefined || longest > HOUR });
  }
  for (const e of effects) {
    if (concentration && e.spell === concentration) continue;
    out.push({ kind: "effect", id: e.id, name: e.name, ...(e.rounds ? { rounds: e.rounds } : {}), keep: true });
  }
  // A feature that's switched on (Rage) is a burst of effort: it's over by the end of a rest.
  for (const s of toggleFeatures(rested, reg)) if (s.on) out.push({ kind: "switch", id: s.id, name: s.name, keep: false });
  return out;
}

/** Ends what the player says is over. */
export function endActive(c: Character, over: Pick<StillActive, "kind" | "id">[]): Character {
  if (!over.length) return c;
  const ids = (kind: StillActive["kind"]) => new Set(over.filter((x) => x.kind === kind).map((x) => x.id));
  const [conditions, effects, switches] = [ids("condition"), ids("effect"), ids("switch")];
  const next = ids("concentration").size ? endConcentration(c) : c;
  return setPlay(next, {
    conditions: next.play.conditions.filter((x) => !conditions.has(x)),
    effects: next.play.effects.filter((e) => !effects.has(e.id)),
    toggles: Object.fromEntries(Object.entries(next.play.toggles).filter(([id]) => !switches.has(id))),
  });
}
