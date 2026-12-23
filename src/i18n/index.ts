/**
 * Interface languages. Text is written in English in the code, wrapped in t() ("gettext" style); the
 * English text is the key into each language's catalog (locales/pt.json, locales/es.json...). Anything a catalog lacks
 * shows in English, so a missing line is never blank. Rules text from content packs stays in the
 * language the pack was written in.
 *
 *   t("Choose a background")                   plain text
 *   t("Level {n}", { n: 3 })                    with values
 *   tn(n, "{n} choice to make", "{n} choices to make")   singular/plural; the plural is the key
 *
 * For text with links or other elements inside, see tr() in ./rich.tsx.
 */
import { useSyncExternalStore } from "react";

export type Locale = "en" | "pt" | "es";
/** Plural forms by Intl.PluralRules category; "other" is required. */
export type Plural = { zero?: string; one?: string; two?: string; few?: string; many?: string; other: string };
export type Catalog = Record<string, string | Plural>;
export type Vars = Record<string, string | number>;

/** Languages, each named in itself. */
export const LOCALES: { id: Locale; name: string }[] = [
  { id: "en", name: "English" },
  { id: "pt", name: "Português" },
  { id: "es", name: "Español" },
];

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

/**
 * A catalog from an i18next v4 JSON file (the format translation tools like Weblate edit): plain text is
 * "key": "text", plural forms are "key_one", "key_other" and so on. Empty entries (not translated yet) are left out.
 */
export function fromI18next(json: Record<string, string>): Catalog {
  const out: Catalog = {};
  for (const [k, v] of Object.entries(json)) {
    if (!v) continue;
    const m = PLURAL_SUFFIX.exec(k);
    if (!m) {
      out[k] = v;
      continue;
    }
    const key = k.slice(0, m.index);
    const prev = out[key];
    const forms: Plural = typeof prev === "object" ? prev : { other: "" };
    out[key] = { ...forms, [m[1]]: v };
  }
  return out;
}

/** The catalogs loaded so far. Each is its own download: only the language in use is fetched (see loadLocale). */
export const CATALOGS: Record<Locale, Catalog> = { en: {}, pt: {}, es: {} };

const FILES: Record<Exclude<Locale, "en">, () => Promise<{ default: Record<string, string> }>> = {
  pt: () => import("./locales/pt.json"),
  es: () => import("./locales/es.json"),
};
const loaded = new Set<Locale>(["en"]);

/** Fetches a language's catalog, once. Weaver waits for it before the first render. */
export async function loadLocale(id: Locale): Promise<void> {
  if (id === "en" || loaded.has(id)) return;
  CATALOGS[id] = fromI18next((await FILES[id]()).default);
  loaded.add(id);
}

const KEY = "weaver.locale";
const isLocale = (v: unknown): v is Locale => LOCALES.some((l) => l.id === v);

function detect(): Locale {
  if (typeof window === "undefined") return "en";
  try {
    const saved = localStorage.getItem(KEY);
    if (isLocale(saved)) return saved;
  } catch {
    // Storage blocked: fall back to the system language.
  }
  for (const lang of navigator.languages ?? [navigator.language]) {
    const base = lang.toLowerCase().split("-")[0];
    if (isLocale(base)) return base;
  }
  return "en";
}

let locale: Locale = detect();
const listeners = new Set<() => void>();
if (typeof document !== "undefined") document.documentElement.lang = locale;

export const getLocale = () => locale;

let wanted: Locale = locale;

/** Switches the language once its catalog is here; the last one asked for wins. */
export async function setLocale(next: Locale): Promise<void> {
  wanted = next;
  await loadLocale(next);
  if (wanted !== next) return;
  locale = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // The choice still applies until the app closes.
  }
  document.documentElement.lang = next;
  listeners.forEach((l) => l());
}

const fill = (s: string, vars?: Vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s);

/** Marks English text for translation where it is defined, for a t(text) call later (lists, tables). */
export const msg = (s: string) => s;

/** Marks a singular/plural pair for a tn() call later; the plural is the key. */
export const msgn = (one: string, other: string): [string, string] => [one, other];

/** Translated text. */
export function t(key: string, vars?: Vars): string {
  const v = CATALOGS[locale][key];
  return fill(typeof v === "string" ? v : (v?.other ?? key), vars);
}

/** Translated text that depends on a count: `one` and `other` are the English forms; `other` is the key. {n} is the count. */
export function tn(n: number, one: string, other: string, vars?: Vars): string {
  const v = CATALOGS[locale][other];
  const all = { n, ...vars };
  if (v === undefined) return fill(n === 1 ? one : other, all);
  if (typeof v === "string") return fill(v, all);
  const form = new Intl.PluralRules(locale).select(n) as keyof Plural;
  return fill(v[form] ?? v.other, all);
}

/** A list joined the way the language does it ("A, B and C"). */
export function list(items: string[], type: "conjunction" | "disjunction" = "conjunction"): string {
  return new Intl.ListFormat(locale, { style: "long", type }).format(items);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The current language; components using it re-render when it changes. */
export function useLocale(): Locale {
  return useSyncExternalStore(subscribe, () => locale);
}
