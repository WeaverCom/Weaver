/**
 * Every text the interface translates has an entry in each language, with the same {placeholders}.
 * Keys are read from the source: t("..."), tr("..."), msg("..."), and the plural of tn()/msgn().
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOGS, LOCALES, type Catalog } from "./index";

const SRC = join(__dirname, "..");
const STR = String.raw`"((?:[^"\\]|\\.)*)"`;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "components" || name === "i18n" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

function usedKeys(): Set<string> {
  const keys = new Set<string>();
  for (const file of sourceFiles(SRC)) {
    const s = readFileSync(file, "utf8");
    for (const m of s.matchAll(new RegExp(String.raw`(?<![\w.])(?:t|tr|msg)\(\s*` + STR, "g"))) keys.add(JSON.parse(`"${m[1]}"`));
    for (const m of s.matchAll(new RegExp(String.raw`(?<![\w.])tn\([^,]+,\s*` + STR + String.raw`,\s*` + STR, "g"))) keys.add(JSON.parse(`"${m[2]}"`));
    for (const m of s.matchAll(new RegExp(String.raw`(?<![\w.])msgn\(\s*` + STR + String.raw`,\s*` + STR, "g"))) keys.add(JSON.parse(`"${m[2]}"`));
  }
  return keys;
}

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const forms = (v: Catalog[string]) => (typeof v === "string" ? [v] : Object.values(v).filter((x): x is string => typeof x === "string"));

describe("translations", () => {
  const keys = usedKeys();
  it("finds the interface text", () => {
    expect(keys.size).toBeGreaterThan(500);
  });
  for (const { id, name } of LOCALES.filter((l) => l.id !== "en")) {
    it(`${name} has every text`, () => {
      const missing = [...keys].filter((k) => !(k in CATALOGS[id]));
      expect(missing).toEqual([]);
    });
    it(`${name} keeps every {placeholder}`, () => {
      const wrong = Object.entries(CATALOGS[id]).filter(([k, v]) => {
        const want = new Set(placeholders(k));
        // A plural's singular form may say "one" instead of {n}.
        return forms(v).some((f) => placeholders(f).some((p) => !want.has(p)) || [...want].some((p) => p !== "n" && !f.includes(`{${p}}`)));
      });
      expect(wrong.map(([k]) => k)).toEqual([]);
    });
  }
});
