/**
 * Secrets and the clues that lead to them, so a mystery never hangs on one thing the players may miss. A clue is
 * waiting, found, or lost (the letter burned, the witness died).
 */
import type { Campaign, Handout } from "./campaign";
import type { Secret } from "./gmRecords";

export type SecretState = "solved" | "stuck" | "thin" | "fine";

/** "stuck": nothing left to find. "thin": one clue left, and if they miss it, it's stuck. */
export function secretState(s: Pick<Secret, "solved" | "clues">): SecretState {
  if (s.solved) return "solved";
  const left = s.clues.filter((x) => x.state === "hidden").length;
  return left === 0 ? "stuck" : left === 1 ? "thin" : "fine";
}
export const secretsInDanger = (c: Pick<Campaign, "secrets">): Secret[] => c.secrets.filter((s) => ["stuck", "thin"].includes(secretState(s)));

/** A clue as a handout, hidden until the GM shows it. */
export function clueToHandout(c: Campaign, text: string, title: string, now = new Date().toISOString()): Campaign {
  const h: Handout = { id: crypto.randomUUID(), kind: "handout", title, body: text, to: [], status: "open", hidden: true, updatedAt: now };
  return { ...c, handouts: [...c.handouts, h] };
}
