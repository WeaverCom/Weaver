/**
 * Translating pack content with the player's own assistant (their API key, straight to their
 * provider). Entries go in batches as JSON; each reply is checked and saved as soon as it arrives,
 * so stopping keeps what's done. The result is an unofficial translation for display only.
 */
import { z } from "zod";
import { CATALOGS, LOCALES, type Locale } from "../i18n";
import { sourceHash, sourceOf, type EntryTranslation, type SourceText } from "../i18n/content";
import type { IndexedEntity } from "../core/registry";
import type { ProviderSettings } from "./types";

/** About how much English text goes in one request. */
const BATCH_CHARS = 9000;

const LANGUAGE_NAMES: Record<Exclude<Locale, "en">, string> = {
  pt: "European Portuguese (Portugal)",
  es: "Spanish (Spain)",
};

/** Game terms the interface already uses, so the translation says the same thing. */
const GLOSSARY = [
  "Strength",
  "Dexterity",
  "Constitution",
  "Intelligence",
  "Wisdom",
  "Charisma",
  "Armor Class",
  "Hit points",
  "Hit dice",
  "Initiative",
  "Speed",
  "Saving throws",
  "Proficiency bonus",
  "Advantage",
  "Disadvantage",
  "Action",
  "Bonus action",
  "Reaction",
  "Spell slots",
  "Cantrip",
  "Concentration",
  "short rest",
  "long rest",
  "Heroic Inspiration",
  "Expertise",
  "Skill",
  "Feat",
  "Species",
  "Background",
  "Class",
  "Subclass",
  "Acrobatics",
  "Animal Handling",
  "Arcana",
  "Athletics",
  "Deception",
  "History",
  "Insight",
  "Intimidation",
  "Investigation",
  "Medicine",
  "Nature",
  "Perception",
  "Performance",
  "Persuasion",
  "Religion",
  "Sleight of Hand",
  "Stealth",
  "Survival",
];

function systemPrompt(locale: Exclude<Locale, "en">): string {
  const catalog = CATALOGS[locale];
  const glossary = GLOSSARY.map((k) => [k, catalog[k]] as const)
    .filter((p): p is [string, string] => typeof p[1] === "string")
    .map(([k, v]) => `${k} = ${v}`)
    .join("; ");
  return [
    `You translate 5th edition fantasy game content from English into ${LANGUAGE_NAMES[locale]}.`,
    "Use the terms of the official books in that language where they exist, and these terms everywhere:",
    `${glossary}.`,
    "Keep every number, die expression (1d8, 2d6 + 3), distance and unit exactly as written.",
    'Keep the markup exactly: line breaks, **bold** spans, lines starting with "- ", and | table | rows.',
    "Translate names of species, classes, features and spells when the official books translate them; otherwise keep the English name.",
    "Reply with JSON only: the same array, with the same ids and keys, and every text value translated. No comments, no code fences.",
  ].join("\n");
}

const Item = z.object({
  id: z.string(),
  name: z.string(),
  summary: z.string().optional(),
  description: z.string().optional(),
  higherLevel: z.string().optional(),
  parts: z.array(z.object({ name: z.string(), description: z.string() })).default([]),
});
const Reply = z.array(Item);

/** One request: system prompt + user text in, reply text out. */
async function complete(settings: ProviderSettings, system: string, user: string, signal?: AbortSignal): Promise<string> {
  // Each SDK is loaded only when its provider is used.
  if (settings.provider === "anthropic") {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ apiKey: settings.apiKey, dangerouslyAllowBrowser: true });
    const res = await client.messages.create({ model: settings.model, max_tokens: 32000, system, messages: [{ role: "user", content: user }] }, { signal });
    return res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  }
  if (settings.provider === "gemini") {
    const { GoogleGenAI } = await import("@google/genai");
    const client = new GoogleGenAI({ apiKey: settings.apiKey });
    const res = await client.models.generateContent({ model: settings.model, contents: user, config: { systemInstruction: system, abortSignal: signal } });
    return res.text ?? "";
  }
  const { default: OpenAI } = await import("openai");
  const client = new OpenAI({ apiKey: settings.apiKey, dangerouslyAllowBrowser: true, ...(settings.baseURL ? { baseURL: settings.baseURL } : {}) });
  const res = await client.chat.completions.create(
    {
      model: settings.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    },
    { signal },
  );
  return res.choices[0]?.message?.content ?? "";
}

/** The JSON array in a reply, even if the model wrapped it in a code fence. */
export function parseReply(text: string): z.infer<typeof Reply> {
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start < 0 || end < start) throw new Error("The reply had no JSON list.");
  return Reply.parse(JSON.parse(text.slice(start, end + 1)));
}

/** Turns a reply item back into a saved translation, keeping only parts that match the source. */
export function toTranslation(src: SourceText, got: z.infer<typeof Item>): EntryTranslation {
  const parts: EntryTranslation["parts"] = {};
  src.parts.forEach((p, i) => {
    const g = got.parts[i];
    if (g) parts[p.name] = { name: g.name, ...(p.description ? { description: g.description } : {}) };
  });
  return {
    source: sourceHash(src),
    name: got.name,
    ...(src.summary && got.summary ? { summary: got.summary } : {}),
    ...(src.description && got.description ? { description: got.description } : {}),
    ...(src.higherLevel && got.higherLevel ? { higherLevel: got.higherLevel } : {}),
    parts,
  };
}

/** Groups entries into requests of about BATCH_CHARS of text (a long entry goes alone). */
export function batches(entries: IndexedEntity[]): IndexedEntity[][] {
  const out: IndexedEntity[][] = [];
  let cur: IndexedEntity[] = [];
  let size = 0;
  for (const e of entries) {
    const n = JSON.stringify(sourceOf(e)).length;
    if (cur.length && size + n > BATCH_CHARS) {
      out.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(e);
    size += n;
  }
  if (cur.length) out.push(cur);
  return out;
}

/** Characters of English text to send, for the cost estimate. */
export const textSize = (entries: IndexedEntity[]) => entries.reduce((n, e) => n + JSON.stringify(sourceOf(e)).length, 0);

/**
 * Translates entries batch by batch. `onBatch` receives each batch's translations as they arrive
 * (save them there). Failed batches are reported and skipped. Returns how many entries failed.
 */
export async function translateEntries(
  settings: ProviderSettings,
  locale: Exclude<Locale, "en">,
  entries: IndexedEntity[],
  onBatch: (rows: [string, EntryTranslation][], done: number) => Promise<void> | void,
  onError: (message: string) => void,
  signal?: AbortSignal,
): Promise<number> {
  const system = systemPrompt(locale);
  let done = 0;
  let failed = 0;
  for (const batch of batches(entries)) {
    if (signal?.aborted) break;
    const sources = batch.map((e) => sourceOf(e));
    const payload = batch.map((e, i) => ({ id: e.ref, ...sources[i] }));
    try {
      const reply = parseReply(await complete(settings, system, JSON.stringify(payload), signal));
      const rows: [string, EntryTranslation][] = [];
      batch.forEach((e, i) => {
        const got = reply.find((r) => r.id === e.ref);
        if (got) rows.push([e.ref, toTranslation(sources[i], got)]);
        else failed++;
      });
      done += batch.length;
      await onBatch(rows, done);
    } catch (e) {
      if (signal?.aborted) break;
      failed += batch.length;
      done += batch.length;
      onError(e instanceof Error ? e.message : String(e));
      await onBatch([], done);
    }
  }
  return failed;
}

export const languageName = (l: Locale) => LOCALES.find((x) => x.id === l)?.name ?? l;
