/**
 * Arranging what's on screen. Every screen is a list of parts (vitals, tabs, stat tiles, widgets of a
 * game system…). The player can reorder them, hide them and make them compact, per screen, whatever pack
 * or system the character uses. The choice is saved on the character, so it travels with it. A part a
 * pack adds later simply shows up at the end; a part that no longer exists is ignored.
 */
import type { Character } from "./character";

export type Prefs = Character["layout"][string];
export const EMPTY_PREFS: Prefs = { order: [], hidden: [], compact: [], labels: {} };

export interface Part {
  id: string;
  label: string;
}

export const prefsOf = (c: Pick<Character, "layout">, screen: string): Prefs => c.layout[screen] ?? EMPTY_PREFS;

/**
 * The parts in the player's order (unknown ids dropped, new ones last), each with whether it's shown and compact.
 * `label` is the player's name for the part when they gave one; `defaultLabel` is always the original.
 */
export function arranged<T extends Part>(parts: T[], prefs: Prefs): (T & { shown: boolean; compact: boolean; defaultLabel: string })[] {
  const rank = (id: string) => {
    const i = prefs.order.indexOf(id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return parts
    .map((p, i) => ({ p, i }))
    .sort((a, b) => rank(a.p.id) - rank(b.p.id) || a.i - b.i)
    .map(({ p }) => ({ ...p, label: prefs.labels?.[p.id] || p.label, defaultLabel: p.label, shown: !prefs.hidden.includes(p.id), compact: prefs.compact.includes(p.id) }));
}

/** Only what's shown, in order. */
export const visibleParts = <T extends Part>(parts: T[], prefs: Prefs) => arranged(parts, prefs).filter((p) => p.shown);

const save = (c: Character, screen: string, prefs: Prefs): Character => ({
  ...c,
  layout: { ...c.layout, [screen]: prefs },
  updatedAt: new Date().toISOString(),
});

/** Moves one part up (-1) or down (+1) among all the screen's parts. */
export function movePart(c: Character, screen: string, parts: Part[], id: string, delta: -1 | 1): Character {
  const ids = arranged(parts, prefsOf(c, screen)).map((p) => p.id);
  const i = ids.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= ids.length) return c;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  return save(c, screen, { ...prefsOf(c, screen), order: ids });
}

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

export const toggleHidden = (c: Character, screen: string, id: string): Character => save(c, screen, { ...prefsOf(c, screen), hidden: toggle(prefsOf(c, screen).hidden, id) });
export const toggleCompact = (c: Character, screen: string, id: string): Character => save(c, screen, { ...prefsOf(c, screen), compact: toggle(prefsOf(c, screen).compact, id) });

/** Gives a part the player's own name; an empty name goes back to the original. */
export function renamePart(c: Character, screen: string, id: string, label: string): Character {
  const prefs = prefsOf(c, screen);
  const { [id]: _old, ...labels } = prefs.labels ?? {};
  void _old;
  const name = label.trim().slice(0, 60);
  return save(c, screen, { ...prefs, labels: name ? { ...labels, [id]: name } : labels });
}

/** Back to the pack's or Weaver's own arrangement. */
export function resetScreen(c: Character, screen: string): Character {
  const { [screen]: _gone, ...rest } = c.layout;
  void _gone;
  return { ...c, layout: rest, updatedAt: new Date().toISOString() };
}

export const isArranged = (c: Pick<Character, "layout">, screen: string) => {
  const p = c.layout[screen];
  return !!p && (p.order.length > 0 || p.hidden.length > 0 || p.compact.length > 0 || Object.keys(p.labels ?? {}).length > 0);
};

/** The accent colours a character can have: [id, name]. "" is the look's own. */
export const ACCENTS: [string, string][] = [
  ["", "Default"],
  ["sea", "Sea"],
  ["moss", "Moss"],
  ["plum", "Plum"],
  ["ember", "Ember"],
  ["gold", "Gold"],
];

/** A colour the player picked themselves: "#rrggbb". */
export const isCustomAccent = (accent: string) => /^#[0-9a-f]{6}$/i.test(accent);

export const setAccent = (c: Character, accent: string): Character => ({
  ...c,
  accent: ACCENTS.some(([id]) => id === accent) ? accent : isCustomAccent(accent) ? accent.toLowerCase() : "",
  updatedAt: new Date().toISOString(),
});

/** Text colour that reads on a background colour: black or white, by relative luminance (WCAG). */
export function inkOn(hex: string): "#000000" | "#ffffff" {
  const lum = luminance(hex);
  // Contrast with white is 1.05/(L+0.05), with black (L+0.05)/0.05: pick the larger.
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.05 ? "#ffffff" : "#000000";
}

const mix = (hex: string, to: number, share: number) =>
  `#${[1, 3, 5]
    .map((i) =>
      Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - share) + to * share)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** The colour, made darker or lighter until words in it read on light or on dark pages. */
export function readable(hex: string, on: "light" | "dark"): string {
  for (let share = 0; share < 1; share += 0.05) {
    const c = mix(hex, on === "light" ? 0 : 255, share);
    // A little more than 4.5 on white, as pages aren't quite white; on the night's blue, enough for all its shades.
    if (on === "light" ? 1.05 / (luminance(c) + 0.05) >= 5 : (luminance(c) + 0.05) / 0.05 >= 9) return c;
  }
  return on === "light" ? "#000000" : "#ffffff";
}

/** Bright yellow, the colour of what matters most on a screen: such a thing needs another colour to stand on it. */
export function isYellow(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const spread = max - Math.min(r, g, b);
  // Between orange and lime, red and green lead and blue is far behind.
  if (max < 0.65 || spread < 0.25 * max || b >= Math.min(r, g)) return false;
  const hue = max === r ? (60 * (g - b)) / spread : 120 + (60 * (b - r)) / spread;
  return hue >= 32 && hue <= 72;
}

/**
 * Attributes for an element showing a character's screens in its accent: a named accent is a data attribute
 * index.css colours; a custom colour also carries its colours as CSS variables
 * (as picked for areas, and in shades that read as words on light and dark pages).
 */
export function accentProps(accent: string): { "data-accent"?: string; "data-yellow"?: string; style?: Record<string, string> } {
  if (!accent) return {};
  if (!isCustomAccent(accent)) return { "data-accent": accent };
  return {
    "data-accent": "custom",
    ...(isYellow(accent) && { "data-yellow": "" }),
    style: { "--picked": accent, "--on-picked": inkOn(accent), "--picked-light": readable(accent, "light"), "--picked-dark": readable(accent, "dark") },
  };
}

/** Pins (or unpins) something at the top of Play. */
export const togglePin = (c: Character, key: string): Character => ({
  ...c,
  pins: c.pins.includes(key) ? c.pins.filter((k) => k !== key) : [...c.pins, key].slice(-40),
  updatedAt: new Date().toISOString(),
});

/** Makes every part of the given screens compact in one go (or back to full size). */
export function setAllCompact(c: Character, screens: { screen: string; parts: Part[] }[], compact: boolean): Character {
  const layout = { ...c.layout };
  for (const { screen, parts } of screens) {
    const prefs = prefsOf(c, screen);
    layout[screen] = { ...prefs, compact: compact ? parts.map((p) => p.id) : [] };
  }
  return { ...c, layout, updatedAt: new Date().toISOString() };
}
