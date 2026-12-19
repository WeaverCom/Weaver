/**
 * References inside any text: `@[Name]` points at something in the world (an entry, a character, an NPC),
 * `#[Name]` at rules content (a spell, an item, a condition, a creature, a feat). They're stored as that
 * plain text, so a text box stays readable while it's edited, and read views turn them into links.
 */

export type Trigger = "@" | "#";
export type MentionPart = string | { trigger: Trigger; name: string };

const TOKEN = /([@#])\[([^\]\n]{1,120})\]/g;

/** Text split into plain runs and references, in order. */
export function splitMentions(text: string): MentionPart[] {
  const out: MentionPart[] = [];
  let at = 0;
  for (const m of text.matchAll(TOKEN)) {
    const i = m.index ?? 0;
    // `email@[x]` or `a#[b]` is plain text: a reference starts a word.
    if (i > 0 && /\w/.test(text[i - 1])) continue;
    if (i > at) out.push(text.slice(at, i));
    out.push({ trigger: m[1] as Trigger, name: m[2].trim() });
    at = i + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

/**
 * The reference being typed at the caret: the trigger, what follows it (the search), and where it starts.
 * Undefined when the caret isn't right after `@` or `#` plus a few letters on the same line.
 */
export function typingMention(text: string, caret: number): { trigger: Trigger; query: string; start: number } | undefined {
  const before = text.slice(0, caret);
  const m = /(^|[^\w@#[\]])([@#])([^\n@#[\]]{0,40})$/.exec(before);
  if (!m) return undefined;
  const query = m[3];
  // A finished word followed by more words is ordinary text, not a search ("#1 priority is...").
  if (/\s{2,}/.test(query) || /^\s/.test(query)) return undefined;
  return { trigger: m[2] as Trigger, query, start: caret - query.length - 1 };
}

/** The text with the reference being typed replaced by a finished one, and where the caret goes after it. */
export function insertMention(text: string, start: number, caret: number, trigger: Trigger, name: string): { text: string; caret: number } {
  const token = `${trigger}[${name.replace(/[[\]\n]/g, "")}] `;
  return { text: text.slice(0, start) + token + text.slice(caret), caret: start + token.length };
}

/** Text without the reference markup ("Owes @[Harbourmaster] 20 gp" -> "Owes Harbourmaster 20 gp"), for short previews. */
export const plainMentions = (text: string) =>
  splitMentions(text)
    .map((p) => (typeof p === "string" ? p : p.name))
    .join("");
