/**
 * How long things last, in combat rounds (6 seconds each): reads a spell's duration text, and counts
 * timed effects down when the round advances. Optional per character (`play.trackDurations`).
 */
import type { Character, PlayEffect } from "./character";
import type { IndexedEntity } from "./registry";
import { setPlay } from "./play";

const UNITS: Record<string, number> = { round: 1, minute: 10, hour: 600, day: 14_400 };

/** "Concentration, up to 1 minute" / "10 minutes" / "Up to 8 hours" -> rounds. Instant, special and until-dispelled give undefined. */
export function durationRounds(text: string | undefined): number | undefined {
  const m = /(\d+)\s*(round|minute|hour|day)s?\b/i.exec(text ?? "");
  if (!m) return undefined;
  const rounds = Number(m[1]) * UNITS[m[2].toLowerCase()];
  return rounds > 0 ? rounds : undefined;
}

/** Seconds a number of rounds takes. */
export const roundsToSeconds = (rounds: number) => rounds * 6;

/** A short human length ("10 rounds · 1 minute"): minutes and hours once it's long enough. */
export function describeRounds(rounds: number): string {
  const secs = roundsToSeconds(rounds);
  const long = secs >= 3600 ? `${Math.round(secs / 360) / 10} h` : secs >= 60 ? `${Math.round(secs / 6) / 10} min` : "";
  return `${rounds} ${rounds === 1 ? "round" : "rounds"}${long ? ` · ${long}` : ""}`;
}

/** After casting: adds a timed effect for the spell when the player tracks durations and the spell lasts a while. */
export function trackSpell(c: Character, spell: IndexedEntity<"spell">): Character {
  if (!c.play.trackDurations) return c;
  const rounds = durationRounds(spell.duration);
  if (!rounds) return c;
  const effect: PlayEffect = { id: crypto.randomUUID(), name: spell.name, description: spell.duration ?? "", modifiers: [], rounds, spell: spell.ref };
  return setPlay(c, { effects: [...c.play.effects.filter((e) => e.spell !== spell.ref), effect] });
}

/** Advances the round: counts timed effects down and ends the ones that ran out (ending the concentration they held). */
export function nextRound(c: Character): { character: Character; ended: string[] } {
  const ended: string[] = [];
  const effects = c.play.effects.flatMap((e) => {
    if (e.rounds === undefined) return [e];
    if (e.rounds <= 1) {
      ended.push(e.name);
      return [];
    }
    return [{ ...e, rounds: e.rounds - 1 }];
  });
  const gone = c.play.effects.filter((e) => e.rounds !== undefined && e.rounds <= 1 && e.spell);
  const lostConcentration = !!c.play.concentration && gone.some((e) => e.spell === c.play.concentration);
  return {
    character: setPlay(c, { round: c.play.round + 1, effects, ...(lostConcentration ? { concentration: undefined } : {}) }),
    ended,
  };
}

export const startRounds = (c: Character): Character => setPlay(c, { round: 1 });
export const stopRounds = (c: Character): Character => setPlay(c, { round: 0 });
