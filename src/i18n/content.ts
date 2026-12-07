/**
 * Translations of pack content (species, classes, spells...). Packs are written in one language
 * (English for everything Weaver ships); these translations are a display layer on top:
 *
 * - Built in: names and short descriptions of the core character options (content-builtin.ts).
 * - Made by the player's own assistant (src/agent/translate.ts) and saved on this device.
 *
 * They are unofficial and may contain mistakes, so the interface marks translated text and can
 * always show the original. Game logic never sees translated text: tx() returns a copy for display,
 * while the registry, rule lookups and saved characters keep the pack's own words.
 */
import { useSyncExternalStore } from "react";
import type { IndexedEntity } from "../core/registry";
import { BUILTIN_NAMES, BUILTIN_SUMMARIES } from "./content-builtin";
import { getLocale, type Locale } from "./index";

type Part = { name?: string; description?: string };

/** One entry's translation, as saved by the assistant. */
export interface EntryTranslation {
  /** Hash of the English text it was made from; when the pack changes the entry, it is stale. */
  source: string;
  name?: string;
  summary?: string;
  description?: string;
  higherLevel?: string;
  /** Traits, features and lineages, by their original name. */
  parts?: Record<string, Part>;
}

/** The text of an entry that can be translated. */
export interface SourceText {
  name: string;
  summary?: string;
  description?: string;
  higherLevel?: string;
  parts: { name: string; description: string }[];
}

type AnyEntity = IndexedEntity & Record<string, unknown>;
type Named = { name: string; description: string };

/** Traits, features and lineages of an entry, flattened. */
function partsOf(e: AnyEntity): Named[] {
  const out: Named[] = [];
  const add = (list: unknown) => Array.isArray(list) && list.forEach((p: Named) => out.push({ name: p.name, description: p.description ?? "" }));
  add(e.traits);
  add(e.features);
  if (Array.isArray(e.variants))
    for (const v of e.variants as { name: string; traits: Named[] }[]) {
      out.push({ name: v.name, description: "" });
      add(v.traits);
    }
  return out;
}

export function sourceOf(e: IndexedEntity): SourceText {
  const a = e as AnyEntity;
  return {
    name: e.name,
    ...(e.summary ? { summary: e.summary } : {}),
    ...(e.description ? { description: e.description } : {}),
    ...(typeof a.higherLevel === "string" && a.higherLevel ? { higherLevel: a.higherLevel } : {}),
    parts: partsOf(a),
  };
}

export function sourceHash(s: SourceText): string {
  const text = JSON.stringify(s);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36) + text.length.toString(36);
}

const hashes = new WeakMap<object, string>();
/** sourceHash of an entry, remembered (entries don't change once loaded). */
export function entryHash(e: IndexedEntity): string {
  let h = hashes.get(e);
  if (!h) hashes.set(e, (h = sourceHash(sourceOf(e))));
  return h;
}

// ---------- store ----------

let saved = new Map<string, EntryTranslation>();
/** Translated traits and features by their English name, for text shown outside its entry. */
let byName = new Map<string, Part>();
let version = 0;
const listeners = new Set<() => void>();
const ENABLED_KEY = "weaver.translateContent";
let enabled = (() => {
  try {
    return typeof localStorage === "undefined" || localStorage.getItem(ENABLED_KEY) !== "off";
  } catch {
    return true;
  }
})();

function changed() {
  version++;
  listeners.forEach((l) => l());
}

function reindex() {
  byName = new Map();
  for (const t of saved.values()) for (const [name, p] of Object.entries(t.parts ?? {})) if (p.description && !byName.has(name)) byName.set(name, p);
}

/** Replaces the saved translations for the current language (loaded from storage by the app). */
export function setContentTranslations(rows: Iterable<[string, EntryTranslation]>) {
  saved = new Map(rows);
  reindex();
  changed();
}

/** Adds translations as they arrive. */
export function addContentTranslations(rows: [string, EntryTranslation][]) {
  for (const [ref, t] of rows) saved.set(ref, t);
  reindex();
  changed();
}

export function savedTranslation(ref: string): EntryTranslation | undefined {
  return saved.get(ref);
}

export function setTranslateContent(on: boolean) {
  enabled = on;
  try {
    localStorage.setItem(ENABLED_KEY, on ? "on" : "off");
  } catch {
    // The choice still applies until the app closes.
  }
  changed();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
/** Changes whenever translations or the on/off switch change, so the interface re-renders. */
export const useContentVersion = () => useSyncExternalStore(subscribe, () => version);
export const useTranslateContent = () => useSyncExternalStore(subscribe, () => enabled);

// ---------- applying ----------

const active = (locale: Locale = getLocale()) => enabled && locale !== "en";

/** The translation that applies to an entry now: saved (if it still matches the pack's text) plus built-in names and summaries. */
function translationOf(e: IndexedEntity): Omit<EntryTranslation, "source"> | undefined {
  if (!active()) return undefined;
  const locale = getLocale() as Exclude<Locale, "en">;
  const s = saved.get(e.ref);
  const fresh = s && s.source === entryHash(e) ? s : undefined;
  const name = BUILTIN_NAMES[locale]?.[e.name];
  const summary = e.summary ? BUILTIN_SUMMARIES[locale]?.[e.summary] : undefined;
  if (!fresh && !name && !summary) return undefined;
  return { ...fresh, ...(name ? { name } : {}), ...(summary ? { summary } : {}) };
}

export function isTranslated(e: IndexedEntity): boolean {
  return !!translationOf(e);
}

/** True when the entry's long text (not just its name) is translated. */
export function isFullyTranslated(e: IndexedEntity): boolean {
  return !!translationOf(e)?.description;
}

/** A copy of the entry with its text in the interface language, for display only. */
export function tx<E extends IndexedEntity>(e: E): E {
  const t = translationOf(e);
  if (!t) return e;
  const part = <P extends Named>(p: P): P => {
    const tp = t.parts?.[p.name];
    return tp ? { ...p, name: tp.name || BUILTIN_NAMES[getLocale() as Exclude<Locale, "en">]?.[p.name] || p.name, description: tp.description || p.description } : p;
  };
  const a = e as AnyEntity;
  const out: AnyEntity = {
    ...a,
    name: t.name || e.name,
    ...(t.summary ? { summary: t.summary } : {}),
    ...(t.description ? { description: t.description } : {}),
    ...(t.higherLevel && typeof a.higherLevel === "string" ? { higherLevel: t.higherLevel } : {}),
  };
  if (Array.isArray(a.traits)) out.traits = (a.traits as Named[]).map(part);
  if (Array.isArray(a.features)) out.features = (a.features as Named[]).map(part);
  if (Array.isArray(a.variants))
    out.variants = (a.variants as (Named & { traits: Named[] })[]).map((v) => ({
      ...v,
      name: t.parts?.[v.name]?.name || BUILTIN_NAMES[getLocale() as Exclude<Locale, "en">]?.[v.name] || v.name,
      traits: v.traits.map(part),
    }));
  return out as E;
}

/** A trait or feature shown on its own (Play, the sheet): its translation, found by its English name and text. */
export function txPart(name: string, description: string): { name: string; description: string } {
  if (!active()) return { name, description };
  const p = byName.get(name);
  if (p?.description && description) return { name: p.name || name, description: p.description };
  const builtin = BUILTIN_NAMES[getLocale() as Exclude<Locale, "en">]?.[name];
  return { name: builtin ?? name, description };
}

/** An entry's name in the interface language. */
export const txName = (e: IndexedEntity) => tx(e).name;
