/**
 * Finds every interface text in the source: t("..."), tr("..."), msg("..."), and the singular/plural
 * pairs of tn() and msgn(). Used by `npm run i18n` (writes src/i18n/locales/en.json, the source file
 * translators work from) and by the translation tests.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** A string literal in double or single quotes (the formatter picks whichever needs fewer escapes). */
const STR = String.raw`(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')`;
const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v", "0": "\0" };

/** The text of a string literal's body: decodes its escapes (\n, \u00e9, \', \" ...) whichever quotes it used. */
export function decodeLiteral(body: string): string {
  return body.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[\s\S])/g, (_, e: string) => {
    if (e[0] === "u" && e.length > 1) return String.fromCodePoint(parseInt(e[1] === "{" ? e.slice(2, -1) : e.slice(1), 16));
    if (e[0] === "x" && e.length > 1) return String.fromCharCode(parseInt(e.slice(1), 16));
    return ESCAPES[e] ?? e;
  });
}

/** The text of a matched literal: from its double-quoted or its single-quoted group. */
const text = (dq: string | undefined, sq: string | undefined): string => decodeLiteral(dq ?? sq ?? "");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "components" ? [] : name === "i18n" ? [join(path, "terms.ts")] : sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** Interface text by key (the English text; for plurals, the plural form) with its singular when it has one. */
export function interfaceKeys(src: string): Map<string, { one?: string }> {
  const keys = new Map<string, { one?: string }>();
  for (const file of sourceFiles(src)) {
    const s = readFileSync(file, "utf8");
    for (const m of s.matchAll(new RegExp(String.raw`(?<![\w.])(?:t|tr|msg)\(\s*` + STR, "g"))) {
      const k = text(m[1], m[2]);
      if (!keys.has(k)) keys.set(k, {});
    }
    for (const m of s.matchAll(new RegExp(String.raw`(?<![\w.])tn\((?:[^,()]|\([^()]*\))+,\s*` + STR + String.raw`,\s*` + STR, "g"))) keys.set(text(m[3], m[4]), { one: text(m[1], m[2]) });
    for (const m of s.matchAll(new RegExp(String.raw`(?<![\w.])msgn\(\s*` + STR + String.raw`,\s*` + STR, "g"))) keys.set(text(m[3], m[4]), { one: text(m[1], m[2]) });
  }
  return keys;
}

/** The English source file in i18next v4 JSON: plain text as "key": "key", plurals as "key_one" and "key_other". */
export function englishSource(src: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, { one }] of [...interfaceKeys(src)].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (one === undefined) out[key] = key;
    else {
      out[`${key}_one`] = one;
      out[`${key}_other`] = key;
    }
  }
  return out;
}

/** The same object with its keys in the order en.json uses (plain code-unit order). */
export function sortedByKey<T>(data: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(data).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}
