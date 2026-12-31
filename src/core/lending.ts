/**
 * Whether a player's character may go along when the GM shares the campaign with others (core/adventure.ts).
 *
 * The GM asks (Campaign.shareAsk); each player reads exactly what would be shared of theirs and answers on their own
 * character (Character.lent), which reaches the GM's device like any answer. A yes holds for what was read: it carries
 * a mark of the player's words and pictures, and the terms they'd be shared under. When either changes, it's asked
 * again. A no, or no answer, leaves out that character only.
 */
import type { Campaign } from "./campaign";
import type { Character } from "./character";

/** What a player wrote or drew: the part of a character that is theirs, piece by piece, as it would be shared. */
export interface Personal {
  /** What it is: a place in the character ("backstory", "appearance"), or "own" with the player's own title. */
  kind: "name" | "backstory" | "personality" | "goals" | "own" | "alignment" | "from" | "appearance" | "companion" | "feature";
  title?: string;
  text: string;
}

/** Every word of the player's that goes along with a character, in reading order. Empty ones aren't there. */
export function personalWords(ch: Character): Personal[] {
  const { story, appearance: look } = ch;
  const all: Personal[] = [
    { kind: "name", text: ch.name },
    { kind: "backstory", text: story.backstory },
    { kind: "personality", text: story.personality },
    { kind: "goals", text: story.goals },
    ...story.sections.map((s) => ({ kind: "own" as const, title: s.title, text: s.text })),
    { kind: "alignment", text: story.alignment },
    { kind: "from", text: story.backgroundPlace?.name ?? "" },
    { kind: "appearance", text: look.description },
    ...look.fields.map((f) => ({ kind: "own" as const, title: f.label, text: f.value })),
    // A game system's own questions (core/system.ts), answered in the player's words.
    ...Object.entries(ch.sys.values).flatMap(([title, v]) => (typeof v === "string" ? [{ kind: "own" as const, title, text: v }] : [])),
    ...ch.companions.map((x) => ({ kind: "companion" as const, title: x.name, text: x.notes })),
    ...ch.custom.features.map((x) => ({ kind: "feature" as const, title: x.name, text: x.description })),
  ];
  return all.filter((x) => x.text.trim() || ((x.kind === "companion" || x.kind === "feature") && x.title));
}

/** A short mark of a text (FNV-1a), to tell whether it changed. */
export function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36) + text.length.toString(36);
}

/** Changes when the player's words or picture do; not with a level, a wound or a new sword. */
export const personalMark = (ch: Character): string => fingerprint(JSON.stringify([ch.appearance.portrait ?? "", ...personalWords(ch).map((x) => [x.kind, x.title ?? "", x.text])]));

export type Permission =
  /** The GM's own character. */
  | "mine"
  /** Came with the adventure this campaign was started from, and nobody has made it theirs. */
  | "ready"
  | "yes"
  | "no"
  | "waiting"
  /** They said yes to something else: their words, their picture or the terms have changed. */
  | "changed"
  | "unasked";

const asked = (c: Pick<Campaign, "shareAsk">, ch: Character) => !!c.shareAsk?.to.includes(ch.id) && ch.lent?.ask !== c.shareAsk.id;

/** Where a character of the party stands. `own`: the characters on the GM's device. `license`: the terms chosen. */
export function permissionOf(c: Pick<Campaign, "id" | "shareAsk" | "readyHeroes">, ch: Character, own: ReadonlySet<string>, license: string): Permission {
  if (own.has(ch.id)) return "mine";
  const mark = personalMark(ch);
  if (c.readyHeroes[ch.id] === mark) return "ready";
  const said = ch.lent?.campaignId === c.id ? ch.lent : undefined;
  if (said?.yes && said.of === mark && said.license === license) return "yes";
  // Asked again under other terms: it's the newest question that waits.
  if (asked(c, ch)) return "waiting";
  if (!said) return "unasked";
  return said.yes ? "changed" : "no";
}

export const mayGo = (p: Permission) => p === "mine" || p === "ready" || p === "yes";

/** The campaign with these players asked. Those still waiting from before stay asked, now under these terms. */
export function askToShare(c: Campaign, ids: readonly string[], license: string, now = new Date().toISOString()): Campaign {
  const waiting = c.party.filter((p) => asked(c, p)).map((p) => p.id);
  return { ...c, shareAsk: { id: crypto.randomUUID(), at: now, to: [...new Set([...waiting, ...ids])], license } };
}

/** Player: the GM's question still waits for this character's answer. */
export const mustAnswer = (c: Pick<Campaign, "role" | "shareAsk">, ch: Character) => c.role !== "dm" && asked(c, ch);

/** Player: there's something to read or change about sharing this character. */
export const wasAsked = (c: Pick<Campaign, "id" | "role" | "shareAsk">, ch: Character) => c.role !== "dm" && (!!c.shareAsk?.to.includes(ch.id) || ch.lent?.campaignId === c.id);

/** The terms the player is asked about, or was. */
export const termsFor = (c: Pick<Campaign, "shareAsk">, ch: Character) => (c.shareAsk?.to.includes(ch.id) ? c.shareAsk.license : ch.lent?.license) ?? "";

/** The character with its player's answer. They can change it as often as they like. */
export function answerShare(c: Pick<Campaign, "id" | "shareAsk">, ch: Character, yes: boolean, now = new Date().toISOString()): Character {
  const ask = c.shareAsk?.to.includes(ch.id) ? c.shareAsk.id : (ch.lent?.ask ?? "");
  return { ...ch, lent: { campaignId: c.id, ask, yes, of: personalMark(ch), license: termsFor(c, ch), at: now }, updatedAt: now };
}
