/**
 * How Weaver looks: light or dark (or follow the system), which look to use by day and by night,
 * and the font. Saved per device (localStorage). The look in effect is written as data attributes on
 * <html> (data-theme light|dark, data-look, data-font, data-size, data-spacing, data-contrast, data-app-accent,
 * data-radius, data-motion), which index.css reads. public/theme-init.js
 * applies the saved choice before the first paint, so the app never flashes the wrong colors; keep
 * the two in sync.
 */
import { useSyncExternalStore } from "react";

export type ThemeChoice = "system" | "light" | "dark";
export type Theme = "light" | "dark";
export type DayLook = "weaver" | "latte";
export type NightLook = "weaver" | "frappe" | "macchiato" | "mocha";
export type Font = "storybook" | "jetbrains" | "maple" | "hyperlegible";
export type TextSize = "small" | "normal" | "large" | "xlarge";
export type Spacing = "normal" | "relaxed";
export type Contrast = "standard" | "high";
/** App-wide accent: "" keeps the look's own. Same ids as a character's accent (core/layout.ts ACCENTS). */
export type AppAccent = "" | "sea" | "moss" | "plum" | "ember" | "gold";
export type Radius = "sharp" | "normal" | "round";
export type Motion = "system" | "reduce";

export interface Appearance {
  mode: ThemeChoice;
  /** Look used when Weaver is light. */
  day: DayLook;
  /** Look used when Weaver is dark. */
  night: NightLook;
  font: Font;
  /** Everything scales with this (text, buttons, spacing in rem). */
  size: TextSize;
  /** Looser lines and letters, easier on tired eyes and for dyslexia. */
  spacing: Spacing;
  /** Stronger text and borders. */
  contrast: Contrast;
  /** Colour of buttons, links and highlights everywhere (a character's own accent still wins on its screens). */
  accent: AppAccent;
  /** How round corners are. */
  radius: Radius;
  /** Follow the system's reduced-motion setting, or always turn animations off. */
  motion: Motion;
}

const KEY = "weaver.appearance";
/** Older versions saved only the mode under this key. */
const OLD_KEY = "weaver.theme";
export const DEFAULT_APPEARANCE: Appearance = {
  mode: "system",
  day: "weaver",
  night: "weaver",
  font: "storybook",
  size: "normal",
  spacing: "normal",
  contrast: "standard",
  accent: "",
  radius: "normal",
  motion: "system",
};
export const DAY_LOOKS: DayLook[] = ["weaver", "latte"];
export const NIGHT_LOOKS: NightLook[] = ["weaver", "frappe", "macchiato", "mocha"];
export const FONTS: Font[] = ["storybook", "hyperlegible", "jetbrains", "maple"];
export const SIZES: TextSize[] = ["small", "normal", "large", "xlarge"];
export const SPACINGS: Spacing[] = ["normal", "relaxed"];
export const CONTRASTS: Contrast[] = ["standard", "high"];
export const APP_ACCENTS: AppAccent[] = ["", "sea", "moss", "plum", "ember", "gold"];
export const RADII: Radius[] = ["sharp", "normal", "round"];
export const MOTIONS: Motion[] = ["system", "reduce"];

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);

/** Reads a saved appearance, ignoring anything unknown (a hand-edited or newer value). */
export function parseAppearance(raw: string | null, oldMode: string | null = null): Appearance {
  let saved: Record<string, unknown> = {};
  try {
    saved = raw ? (JSON.parse(raw) ?? {}) : {};
  } catch {
    saved = {};
  }
  const d = DEFAULT_APPEARANCE;
  // The previous version had one palette (weaver or catppuccin) plus a Catppuccin dark flavor.
  const catppuccin = saved.palette === "catppuccin";
  return {
    mode: pick(saved.mode ?? oldMode, ["system", "light", "dark"] as const, d.mode),
    day: pick(saved.day ?? (catppuccin ? "latte" : undefined), DAY_LOOKS, d.day),
    night: pick(saved.night ?? (catppuccin ? (saved.flavor ?? "mocha") : undefined), NIGHT_LOOKS, d.night),
    font: pick(saved.font, FONTS, d.font),
    size: pick(saved.size, SIZES, d.size),
    spacing: pick(saved.spacing, SPACINGS, d.spacing),
    contrast: pick(saved.contrast, CONTRASTS, d.contrast),
    accent: pick(saved.accent, APP_ACCENTS, d.accent),
    radius: pick(saved.radius, RADII, d.radius),
    motion: pick(saved.motion, MOTIONS, d.motion),
  };
}

function read(): Appearance {
  try {
    return parseAppearance(localStorage.getItem(KEY), localStorage.getItem(OLD_KEY));
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

const query = () => window.matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set<() => void>();
let current: Appearance = typeof window === "undefined" ? DEFAULT_APPEARANCE : read();
const resolve = (mode: ThemeChoice): Theme => (mode === "system" ? (query().matches ? "dark" : "light") : mode);

function apply() {
  const el = document.documentElement.dataset;
  const theme = resolve(current.mode);
  el.theme = theme;
  el.look = theme === "dark" ? current.night : current.day;
  el.font = current.font;
  el.size = current.size;
  el.spacing = current.spacing;
  el.contrast = current.contrast;
  if (current.accent) el.appAccent = current.accent;
  else delete el.appAccent;
  el.radius = current.radius;
  el.motion = current.motion;
  listeners.forEach((l) => l());
}

export function setAppearance(patch: Partial<Appearance>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
    localStorage.removeItem(OLD_KEY);
  } catch {
    // Storage blocked: the choice still applies until the app closes.
  }
  apply();
}

if (typeof window !== "undefined") {
  apply();
  query().addEventListener("change", () => current.mode === "system" && apply());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The saved appearance and the light/dark theme in effect. */
export function useTheme(): { appearance: Appearance; theme: Theme; set: (patch: Partial<Appearance>) => void } {
  const appearance = useSyncExternalStore(subscribe, () => current);
  const theme = useSyncExternalStore(subscribe, () => resolve(current.mode));
  return { appearance, theme, set: setAppearance };
}
