/**
 * Drawing helpers shared by the portrait frames (ui/portrait/*.tsx): colours, points around the middle,
 * rings, wavy outlines and holes. Frames are drawn in a 100 × 100 box (or their own `box`), with the
 * middle at 50, 50.
 */
import type { ReactNode } from "react";

export type Genre = "classic" | "fantasy" | "scifi" | "horror" | "mythic" | "divine" | "steampunk" | "western" | "pop" | "funny" | "nature";

/** A frame's colours: the main one (recolourable), its shades, and an accent that stays (eyes, gems, flames). */
export interface Palette {
  main: string;
  dark: string;
  light: string;
  accent: string;
}

const mix = (hex: string, to: number, f: number) => {
  const n = Number.parseInt(hex.slice(1), 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (to - v) * f));
  return `#${ch.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
};
export const shade = (hex: string, f: number) => mix(hex, 0, f);
export const tint = (hex: string, f: number) => mix(hex, 255, f);
export const pal = (main: string, accent: string, dark = shade(main, 0.5), light = tint(main, 0.6)): Palette => ({ main, dark, light, accent });

/** A point at a distance from the middle, at an angle in degrees (0 = top, clockwise). */
export const at = (r: number, deg: number, cx = 50, cy = 50): [number, number] => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
};
export const around = (n: number, f: (deg: number, i: number) => ReactNode, start = 0) => Array.from({ length: n }, (_, i) => f(start + (i * 360) / n, i));
export const ring = (r: number, w: number, color: string, extra: Record<string, string | number> = {}) => <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth={w} {...extra} />;
/** A closed outline whose distance from the middle follows `r(deg)`. */
export const wavy = (r: (deg: number) => number, steps = 180, cx = 50, cy = 50) =>
  `${Array.from({ length: steps }, (_, i) => {
    const deg = (i * 360) / steps;
    const [x, y] = at(r(deg), deg, cx, cy);
    return `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`;
  }).join(" ")} Z`;
/** A round hole to add to a filled outline (with fillRule="evenodd"), so the picture shows through. */
export const hole = (r: number, cx = 50, cy = 50) => ` ${wavy(() => r, 90, cx, cy)}`;
export const rot = (deg: number, x = 50, y = 50) => `rotate(${deg} ${x} ${y})`;
/** A small deterministic wobble (-1…1), so flames and drips look hand-made but never change between renders. */
export const wobble = (i: number) => (Math.sin(i * 12.9898) * 43758.5453) % 1;

/** The heraldic shield, 88 × 104. */
export const SHIELD = "M8 6 H80 V44 C80 72 62 88 44 98 C26 88 8 72 8 44 Z";
export const HEX = "M50 3 L91 26.5 L91 73.5 L50 97 L9 73.5 L9 26.5 Z";
export const HEX_IN = "M50 10 L85 30 L85 70 L50 90 L15 70 L15 30 Z";

export interface Frame {
  id: string;
  label: string;
  genre: Genre;
  colors: Palette;
  /** The drawing's size. Default 100 × 100. */
  box?: [number, number];
  /**
   * Where the picture shows: a circle this far in from the edge (% of the size), or a path in the box
   * with the rectangle around it (x, y, width, height), which the picture fills.
   */
  clip: { inset: number } | { path: string; rect: [number, number, number, number] };
  draw: (p: Palette, uid: string) => ReactNode;
}

export const GOLD = pal("#e0ae3a", "#a6303b", "#8a6210", "#fff4d0");

/** A rectangle as a path, for `clip` and for holes in filled shapes. */
export const rectPath = (x: number, y: number, w: number, h: number) => `M${x} ${y} H${x + w} V${y + h} H${x} Z`;
