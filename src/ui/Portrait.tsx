/**
 * A character's portrait in a frame: the player's picture, cut the way they chose in Appearance, inside a
 * decorated border. Used wherever the character shows (sidebar, banner, map tokens…).
 *
 * Frames come in genres (fantasy, sci-fi, horror, steampunk, western, funny, nature…) and differ in shape
 * and ornament. Each has its own colours, which stay the same in every theme like the sigil's, and the
 * player can recolour any of them: the chosen colour becomes the frame's main one, with darker and lighter
 * shades worked out from it.
 */
import { type CSSProperties, type ReactNode, useId } from "react";
import type { Character } from "../core/character";
import { msg, t } from "@/i18n";
import { cx } from "./kit";
import { CLASSIC } from "./portrait/classic";
import { DIVINE } from "./portrait/divine";
import { type Frame, type Genre, type Palette, shade, tint } from "./portrait/draw";
import { FANTASY } from "./portrait/fantasy";
import { FUNNY } from "./portrait/funny";
import { HORROR } from "./portrait/horror";
import { MYTHIC } from "./portrait/mythic";
import { NATURE } from "./portrait/nature";
import { POP } from "./portrait/pop";
import { SCIFI } from "./portrait/scifi";
import { STEAMPUNK } from "./portrait/steampunk";
import { WESTERN } from "./portrait/western";

export type PortraitLook = Pick<Character["appearance"], "portrait" | "crop" | "frame"> & { frameColor?: string };

/** A party member as maps show them: a name, and their framed portrait when they have one. */
export interface PartyFace {
  id: string;
  name: string;
  look?: PortraitLook;
}
export const partyFace = (c: Character): PartyFace => ({ id: c.id, name: c.name, ...(c.appearance.portrait ? { look: c.appearance } : {}) });

/** The genres, in the order the picker shows them. */
export const GENRES: [Genre, string][] = [
  ["classic", msg("Classic")],
  ["fantasy", msg("Fantasy")],
  ["mythic", msg("Myth & legend")],
  ["divine", msg("Holy & infernal")],
  ["scifi", msg("Sci-fi")],
  ["horror", msg("Horror")],
  ["steampunk", msg("Steampunk")],
  ["western", msg("Western & pirate")],
  ["pop", msg("Retro & pop")],
  ["funny", msg("Funny")],
  ["nature", msg("Nature")],
];

/** The frames a player can choose. The first is the default. */
export const FRAMES: Frame[] = [...CLASSIC, ...FANTASY, ...MYTHIC, ...DIVINE, ...SCIFI, ...HORROR, ...STEAMPUNK, ...WESTERN, ...POP, ...FUNNY, ...NATURE];

export const frameOf = (id: string | undefined) => FRAMES.find((f) => f.id === (id ?? "")) ?? FRAMES[0];

/** A frame's colours, with the player's colour in place of its main one. */
export function paletteOf(f: Frame, color?: string): Palette {
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return f.colors;
  return { ...f.colors, main: color, dark: shade(color, 0.5), light: tint(color, 0.6) };
}

/** Colours offered for frames, besides any colour: metals first, then gems. */
export const FRAME_COLORS: [string, string][] = [
  ["#e0ae3a", msg("Gold")],
  ["#c0c6cf", msg("Silver")],
  ["#b06a3a", msg("Bronze")],
  ["#2b2d3a", msg("Black")],
  ["#a6303b", msg("Ruby")],
  ["#2f7a4b", msg("Emerald")],
  ["#2f4f9e", msg("Sapphire")],
  ["#6b3f8f", msg("Amethyst")],
  ["#ff5aa5", msg("Pink")],
  ["#2fd3e0", msg("Cyan")],
];

/** Sizes in the app's scale: sm (command palette), md (sidebar, banner), lg (card), xl (Appearance), token (map pins), fill (as wide as its box: combat tokens). */
/** In rem, for the longest side, so tall frames (cards, posters) take no more room than round ones. */
const SIZE = { sm: 1.75, md: 2.75, lg: 4.5, token: 2.25, xl: 10, fill: 0 };

/** The picture, cut: the chosen point stays in view, zoomed in around it (always covering its area). */
export function PortraitPicture({ look, className, style }: { look: PortraitLook; className?: string; style?: CSSProperties }) {
  const { x, y, zoom } = look.crop ?? { x: 50, y: 50, zoom: 1 };
  return (
    <img
      src={look.portrait}
      alt=""
      draggable={false}
      className={cx("absolute inset-0 size-full object-cover select-none", className)}
      style={{ objectPosition: `${x}% ${y}%`, transform: `scale(${zoom})`, transformOrigin: `${x}% ${y}%`, ...style }}
    />
  );
}

/** The path as a mask over the rectangle it sits in (so the picture fills just that rectangle). */
const maskOf = (path: string, [x, y, w, h]: [number, number, number, number]) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='${x} ${y} ${w} ${h}' preserveAspectRatio='none'><path d='${path}'/></svg>`)}")`;

export function Portrait({
  look,
  size = "md",
  frame,
  frameColor,
  className,
  alt,
  children,
}: {
  look: PortraitLook;
  size?: keyof typeof SIZE;
  /** Show this frame instead of the chosen one (the frame picker). */
  frame?: string;
  /** Show this colour instead of the chosen one (the colour picker); "" = the frame's own. */
  frameColor?: string;
  className?: string;
  /** Read out for screen readers; without it (and without children) the portrait is decoration. */
  alt?: string;
  /** Laid over the picture, inside the frame (the cut editor's drag area). */
  children?: ReactNode;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const f = frameOf(frame ?? look.frame);
  const box = f.box ?? [100, 100];
  const p = paletteOf(f, frameColor ?? look.frameColor);
  const shaped = "path" in f.clip ? f.clip : undefined;
  const mask = shaped && maskOf(shaped.path, shaped.rect);
  const pct = (n: number, of: number) => `${(n / of) * 100}%`;
  return (
    <span
      // A picture with a name, or decoration; with a control inside (the cut editor) it's neither.
      {...(alt ? { role: "img", "aria-label": alt } : children ? {} : { "aria-hidden": true })}
      className={cx("relative inline-block shrink-0 drop-shadow-sm", className)}
      style={{
        aspectRatio: `${box[0]} / ${box[1]}`,
        // "fill": as wide as its box (combat tokens); otherwise the longest side is the size.
        width: size === "fill" ? "100%" : `${(SIZE[size] * Math.min(1, box[0] / box[1])).toFixed(3)}rem`,
      }}
    >
      <span
        className={cx("absolute overflow-hidden bg-sunken", !mask && "rounded-full")}
        style={
          shaped && mask
            ? {
                left: pct(shaped.rect[0], box[0]),
                top: pct(shaped.rect[1], box[1]),
                width: pct(shaped.rect[2], box[0]),
                height: pct(shaped.rect[3], box[1]),
                maskImage: mask,
                WebkitMaskImage: mask,
                maskSize: "100% 100%",
                WebkitMaskSize: "100% 100%",
              }
            : { inset: `${"inset" in f.clip ? f.clip.inset : 0}%` }
        }
      >
        <PortraitPicture look={look} />
        {children}
      </span>
      <svg viewBox={`0 0 ${box[0]} ${box[1]}`} className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden>
        {f.draw(p, uid)}
      </svg>
    </span>
  );
}

/** The frame's name, in the player's language. */
export const frameLabel = (f: Frame) => t(f.label);
