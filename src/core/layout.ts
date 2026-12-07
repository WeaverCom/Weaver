/**
 * Arranging what's on screen. Every screen is a list of parts (vitals, tabs, stat tiles, widgets of a
 * game system…). The player can reorder them, hide them and make them compact, per screen, whatever pack
 * or system the character uses. The choice is saved on the character, so it travels with it. A part a
 * pack adds later simply shows up at the end; a part that no longer exists is ignored.
 */
import type { Character } from "./character";

export type Prefs = Character["layout"][string];
export const EMPTY_PREFS: Prefs = { order: [], hidden: [], compact: [] };

export interface Part {
  id: string;
  label: string;
}

export const prefsOf = (c: Pick<Character, "layout">, screen: string): Prefs => c.layout[screen] ?? EMPTY_PREFS;

/** The parts in the player's order (unknown ids dropped, new ones last), each with whether it's shown and compact. */
export function arranged<T extends Part>(parts: T[], prefs: Prefs): (T & { shown: boolean; compact: boolean })[] {
  const rank = (id: string) => {
    const i = prefs.order.indexOf(id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return parts
    .map((p, i) => ({ p, i }))
    .sort((a, b) => rank(a.p.id) - rank(b.p.id) || a.i - b.i)
    .map(({ p }) => ({ ...p, shown: !prefs.hidden.includes(p.id), compact: prefs.compact.includes(p.id) }));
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

/** Back to the pack's or Weaver's own arrangement. */
export function resetScreen(c: Character, screen: string): Character {
  const { [screen]: _gone, ...rest } = c.layout;
  void _gone;
  return { ...c, layout: rest, updatedAt: new Date().toISOString() };
}

export const isArranged = (c: Pick<Character, "layout">, screen: string) => {
  const p = c.layout[screen];
  return !!p && (p.order.length > 0 || p.hidden.length > 0 || p.compact.length > 0);
};

/** The accent colours a character can have: [id, name]. "" is the look's own. */
export const ACCENTS: [string, string][] = [["", "Default"], ["sea", "Sea"], ["moss", "Moss"], ["plum", "Plum"], ["ember", "Ember"], ["gold", "Gold"]];

export const setAccent = (c: Character, accent: string): Character => ({ ...c, accent: ACCENTS.some(([id]) => id === accent) ? accent : "", updatedAt: new Date().toISOString() });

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
