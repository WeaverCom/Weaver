import { describe, expect, it } from "vitest";
import type { Block, GuideText } from "../ui/guide/types";
import guideEn from "../ui/guide/en";
import guideEs from "../ui/guide/es";
import guidePt from "../ui/guide/pt";
import en from "./locales/en.json";
import es from "./locales/es.json";
import pt from "./locales/pt.json";

/** Letters in a paragraph, from docs/READING.md. Portuguese and Spanish say the same in more. */
const LONGEST = { en: 240, pt: 290, es: 290 };

const textsOf = (blocks: Block[]): string[] =>
  blocks.flatMap((b) => {
    if ("fold" in b) return [b.fold, ...textsOf(b.body)];
    if ("table" in b) return b.table.rows.flat();
    if ("services" in b) return Object.values(b.services).flat();
    if ("action" in b) return [];
    return Object.values(b).flat();
  });
const guideTexts = (g: GuideText) => [...g.folder, ...g.firebase, ...g.personal, ...g.help].flatMap((s) => [s.title, ...textsOf(s.body)]);

/** The texts the interface still has; translations of older ones may stay behind. Plurals: every form. */
const inUse = (strings: Record<string, unknown>) =>
  Object.keys(en).flatMap((k) => Object.values([strings[k] ?? ""].flatMap((v) => (typeof v === "string" ? [v] : Object.values(v as object).filter((x) => typeof x === "string")))));

const tooLong = (texts: string[], longest: number) => texts.flatMap((s) => s.split("\n\n")).filter((p) => p.length > longest);

describe("texts are short enough to read at a glance (docs/READING.md)", () => {
  it.each([
    ["en", en, guideEn],
    ["pt", pt, guidePt],
    ["es", es, guideEs],
  ] as const)("in the interface and the guides (%s)", (locale, strings, guide) => {
    expect(tooLong([...inUse(strings), ...guideTexts(guide)], LONGEST[locale])).toEqual([]);
  });
});
