/**
 * Every text the interface translates has an entry in each language, with the same {placeholders}.
 * Keys are read from the source: t("..."), tr("..."), msg("..."), and the plural of tn()/msgn().
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { decodeLiteral, englishSource, interfaceKeys, sortedByKey } from "../../scripts/i18n-keys";
import { untranslated } from "../../scripts/untranslated";
import { CATALOGS, fromI18next, loadLocale, LOCALES, type Catalog } from "./index";

const SRC = join(__dirname, "..");
const usedKeys = () => new Set(interfaceKeys(SRC).keys());

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const forms = (v: Catalog[string]) => (typeof v === "string" ? [v] : Object.values(v).filter((x): x is string => typeof x === "string"));

describe("translations", () => {
  const keys = usedKeys();
  beforeAll(() => Promise.all(LOCALES.map((l) => loadLocale(l.id))));
  it("finds the interface text", () => {
    expect(keys.size).toBeGreaterThan(500);
  });
  it("no interface text is written without t()", () => {
    expect(untranslated(SRC)).toEqual([]);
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
  it("the English source file translators use is up to date (run `npm run i18n`)", () => {
    const saved = JSON.parse(readFileSync(join(SRC, "i18n/locales/en.json"), "utf8"));
    expect(saved).toEqual(englishSource(SRC));
  });
  it("translations are sorted by key, so pull requests don't all add at the end (run `npm run i18n`)", () => {
    for (const file of ["pt.json", "es.json"]) {
      const keys = Object.keys(JSON.parse(readFileSync(join(SRC, "i18n/locales", file), "utf8")));
      expect(keys, file).toEqual(Object.keys(sortedByKey(Object.fromEntries(keys.map((k) => [k, 0])))));
    }
  });
  it("reads i18next plural forms and skips untranslated entries", () => {
    expect(fromI18next({ a: "A", "{n} cats_one": "{n} gato", "{n} cats_other": "{n} gatos", empty: "" })).toEqual({ a: "A", "{n} cats": { one: "{n} gato", other: "{n} gatos" } });
  });
  it("decodes string literals in either quote style", () => {
    expect(decodeLiteral(String.raw`That doesn\'t say \"hi\"`)).toBe(`That doesn't say "hi"`);
    expect(decodeLiteral(String.raw`a\\b \u00e9\u{1F600} \x41\nz`)).toBe("a\\b \u00e9\u{1F600} A\nz");
  });
});
