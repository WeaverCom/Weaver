/**
 * How Weaver looks: light or dark (or follow the system), which look to use by day and by night,
 * and the font. Saved per device (localStorage). The look in effect is written as data attributes on
 * <html> (data-theme light|dark, data-look, data-font, data-size, data-spacing, data-contrast, data-app-accent,
 * data-radius, data-motion, data-cloth, data-stitches, data-festival), which index.css reads. public/theme-init.js
 * applies the saved choice before the first paint, so the app never flashes the wrong colors; keep
 * the two in sync.
 */
import { useSyncExternalStore } from "react";
import { FESTIVALS, festivalOn, type Festival } from "../core/festivals";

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
/** The weave drawn on the page behind everything. */
export type Cloth = "linen" | "twill" | "herringbone" | "plain";
export type Toggle = "on" | "off";
/** Festive decorations: by the date, never, or one festival all year. */
export type Festive = "auto" | "off" | Festival;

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
  cloth: Cloth;
  /** The running stitch inside panels' edges. */
  stitches: Toggle;
  /** The stitched creatures on the first page, in the menu and on characters' panels. */
  embroidery: Toggle;
  festive: Festive;
  /** Whether festive scenes move (they never do with animations off). */
  festiveMotion: Toggle;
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
  cloth: "plain",
  stitches: "off",
  embroidery: "on",
  festive: "off",
  festiveMotion: "on",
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
export const CLOTHS: Cloth[] = ["linen", "twill", "herringbone", "plain"];
const TOGGLES: Toggle[] = ["on", "off"];

/**
 * Saved with every choice since the redesign. Before it, a saved appearance also held the old look's own cloth, stitched
 * edges and festivals, whether or not someone had picked them: those three start over, once.
 */
const REDESIGN = 2;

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
  const redesigned = Number(saved.version) >= REDESIGN;
  const old = (value: unknown, was: string) => (!redesigned && value === was ? undefined : value);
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
    cloth: pick(old(saved.cloth, "linen"), CLOTHS, d.cloth),
    stitches: pick(old(saved.stitches, "on"), TOGGLES, d.stitches),
    embroidery: pick(saved.embroidery, TOGGLES, d.embroidery),
    festive: pick(old(saved.festive, "auto"), ["auto", "off", ...FESTIVALS] as const, d.festive),
    festiveMotion: pick(saved.festiveMotion, TOGGLES, d.festiveMotion),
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

/** The festival showing now, by the setting and today's date. */
const showing = (): Festival | undefined => (current.festive === "off" ? undefined : current.festive === "auto" ? festivalOn(new Date()) : current.festive);
let festival = showing();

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
  el.cloth = current.cloth;
  el.stitches = current.stitches;
  festival = showing();
  if (festival) el.festival = festival;
  else delete el.festival;
  listeners.forEach((l) => l());
}

export function setAppearance(patch: Partial<Appearance>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...current, version: REDESIGN }));
    localStorage.removeItem(OLD_KEY);
  } catch {
    // Storage blocked: the choice still applies until the app closes.
  }
  apply();
}

if (typeof window !== "undefined") {
  apply();
  query().addEventListener("change", () => current.mode === "system" && apply());
  // Left open overnight: look at the date again when someone comes back to it.
  document.addEventListener("visibilitychange", () => !document.hidden && showing() !== festival && apply());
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

/** The festival whose decorations show now, if any. */
export const useFestival = (): Festival | undefined => useSyncExternalStore(subscribe, () => festival);
