/**
 * Pictures to share outside Weaver: a portrait or a creature on one whole colour, a name, and what there is to tell. Drawn here, on this
 * device; where they go is up to whoever made them.
 */
import { frameOf, type PortraitLook } from "../Portrait";
import type { Band } from "../../core/tapestry";
import { CREATURES, type CreatureName, WORDS } from "../charts";
import { tapestryChart } from "./tapestryChart";

export interface Poster {
  creature: CreatureName;
  title: string;
  /** Under the title: a class and a species, a date… */
  line?: string;
  /** Longer words (a recap, what a campaign is about), as many as fit. */
  text?: string;
  /** Their framed portrait, in the creature's place. */
  portrait?: PortraitLook;
  /** Their tapestry, in the creature's place (core/tapestry.ts). */
  tapestry?: Band[];
  abilities?: { short: string; modifier: number; score: number }[];
  /** Hit points, armor… side by side. */
  numbers?: string[];
  /** A word and what goes with it: skills, weapons, spells. Each takes a line. */
  facts?: [string, string][];
}
/** The frame's drawing over the portrait, as SVG (React draws it; see SharePicture). */
export type FrameDrawing = string;
export interface Colours {
  cloth: string;
  thread: string;
}
/** The two sizes social apps show whole: a post, and a story or a phone's whole screen. */
export const SIZES = { post: [1080, 1350], story: [1080, 1920] } as const;
export type Size = keyof typeof SIZES;

const DISPLAY = '"Texturina", "Alegreya", Georgia, serif';
const SANS = '"Alegreya Sans", system-ui, sans-serif';
const EDGE = 84;
/** How much of its box a frame may be drawn outside of, on each side. */
export const SPILL = 0.15;
/** Where someone who sees the picture finds Weaver. */
const SITE = "weavercom.github.io";

/** Sews a chart into a box, as large as fits, standing on its bottom edge (or `floating` in its middle); `words` start at its left, with even stitches. */
export function sew(g: CanvasRenderingContext2D, chart: string, x: number, y: number, w: number, h: number, words = false, floating = false) {
  const rows = chart.trim().split("\n");
  const [n, m] = [rows[0].length, rows.length];
  const pitch = Math.min(w / n, h / m);
  const left = words ? x : x + (w - n * pitch) / 2;
  const top = y + (h - m * pitch) / (floating ? 2 : 1);
  g.lineCap = "square";
  rows.forEach((row, j) => {
    for (let i = 0; i < n; i++) {
      if (row[i] !== "#") continue;
      const size = words ? 1 : 0.78 + 0.22 * Math.sin(i * 0.085 + j * 0.05 + 0.9);
      stitch(g, left + (i + 0.5) * pitch, top + (j + 0.5) * pitch, pitch * size);
    }
  });
}

function stitch(g: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const r = size * 0.36;
  g.lineWidth = size * 0.42 + 0.3;
  g.beginPath();
  g.moveTo(x - r, y - r);
  g.lineTo(x + r, y + r);
  g.moveTo(x + r, y - r);
  g.lineTo(x - r, y + r);
  g.stroke();
}

/** The words of a text in lines no wider than `width`; a word wider than that is broken. `measure` is the font's. */
export function wrap(text: string, width: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (let word of paragraph.trim().split(/\s+/)) {
      if (!word) continue;
      if (line && measure(`${line} ${word}`) <= width) {
        line += ` ${word}`;
        continue;
      }
      if (line) out.push(line);
      while (measure(word) > width && [...word].length > 1) {
        let fits = [...word].length - 1;
        while (fits > 1 && measure([...word].slice(0, fits).join("")) > width) fits--;
        out.push([...word].slice(0, fits).join(""));
        word = [...word].slice(fits).join("");
      }
      line = word;
    }
    if (line) out.push(line);
  }
  return out;
}

/** At most `most` lines; the last one ends in "…" when words are left out. */
export function cut(lines: string[], most: number): string[] {
  return lines.length <= most ? lines : [...lines.slice(0, most - 1), `${lines[most - 1].replace(/[\s.,;:!?…]+$/, "")}…`];
}

export async function drawPoster(canvas: HTMLCanvasElement, p: Poster, size: Size, { cloth, thread }: Colours, frame?: FrameDrawing) {
  const [w, h] = SIZES[size];
  // The fonts load when first used; a canvas doesn't wait for them by itself.
  await Promise.all([document.fonts.load(`700 80px ${DISPLAY}`), document.fonts.load(`500 40px ${SANS}`)]).catch(() => undefined);
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (!g) return;
  g.fillStyle = cloth;
  g.fillRect(0, 0, w, h);
  g.fillStyle = thread;
  g.strokeStyle = thread;
  g.textBaseline = "alphabetic";
  const wide = w - 2 * EDGE;
  // A story's top and bottom lie under the app's own buttons.
  const [top, bottom] = size === "story" ? [230, h - 270] : [EDGE, h - EDGE];
  const fit = (font: string) => {
    g.font = font;
    return (s: string) => g.measureText(s).width;
  };

  // From the bottom up: Weaver's name, the text, the line, the title; the creature gets what's left.
  sew(g, WORDS.coarse, EDGE, bottom - 42, 230, 42, true);
  g.font = `500 34px ${SANS}`;
  g.textAlign = "right";
  g.fillText(SITE, w - EDGE, bottom - 2);
  g.textAlign = "left";
  let y = bottom - 42 - 64;

  if (p.text?.trim()) {
    const font = `500 41px ${SANS}`;
    const lines = cut(wrap(p.text, wide, fit(font)), size === "story" ? 11 : 7);
    for (const line of [...lines].reverse()) {
      g.fillText(line, EDGE, y);
      y -= 54;
    }
    y -= 28;
  }
  for (const [word, rest] of [...(p.facts ?? [])].reverse()) {
    const bold = `800 36px ${SANS}`;
    const measure = fit(bold);
    const indent = measure(`${word}  `);
    const lines = cut(wrap(rest, wide - indent, fit(`500 36px ${SANS}`)), size === "story" ? 2 : 1);
    for (const [i, line] of [...lines.entries()].reverse()) {
      g.font = `500 36px ${SANS}`;
      g.fillText(line, EDGE + indent, y);
      if (i === 0) {
        g.font = bold;
        g.fillText(word, EDGE, y);
      }
      y -= 48;
    }
  }
  if (p.facts?.length) y -= 14;
  if (p.numbers?.length) {
    g.font = `800 40px ${SANS}`;
    p.numbers.forEach((words, i) => g.fillText(words, EDGE + (i * wide) / 3, y));
    y -= 62;
  }
  if (p.abilities?.length) {
    const column = wide / p.abilities.length;
    // A line above and below, and the modifiers large between them.
    g.fillRect(EDGE, y, wide, 3);
    p.abilities.forEach((a, i) => {
      const x = EDGE + i * column;
      g.font = `700 74px ${DISPLAY}`;
      g.fillText(`${a.modifier < 0 ? "−" : "+"}${Math.abs(a.modifier)}`, x - 3, y - 26);
      g.font = `500 30px ${SANS}`;
      g.fillText(`${a.short} ${a.score}`, x, y - 100);
    });
    g.fillRect(EDGE, y - 146, wide, 3);
    y -= 146 + 40;
  }
  if (p.line) {
    const font = `500 46px ${SANS}`;
    for (const line of cut(wrap(p.line, wide, fit(font)), 2).reverse()) {
      g.fillText(line, EDGE, y);
      y -= 58;
    }
    y -= 16;
  }
  // The largest title that takes two lines at most, or three small ones.
  let font = "";
  let lines: string[] = [];
  let px = p.abilities ? 126 : 150;
  for (; px >= 72; px -= 6) {
    font = `700 ${px}px ${DISPLAY}`;
    const measure = fit(font);
    lines = wrap(p.title, wide, measure);
    if (lines.length <= (px > 90 ? 2 : 3) && p.title.split(/\s+/).every((word) => measure(word) <= wide)) break;
  }
  px = Math.max(px, 72);
  lines = cut(lines, 3);
  g.font = font;
  for (const line of [...lines].reverse()) {
    g.fillText(line, EDGE - px * 0.03, y);
    y -= px * 1.04;
  }
  const room = Math.max(120, y + px * 0.1 - top);
  if (p.tapestry) return sew(g, tapestryChart(p.tapestry, room / wide), EDGE, top, wide, room, true, true);
  if (p.portrait) {
    const [bw, bh] = frameOf(p.portrait.frame).box ?? [100, 100];
    const [from, tall] = [top - 34, room + 34];
    // Room is left at its sides for who holds it, however tall the picture is.
    const broad = Math.min(wide, 560);
    const side = (w - Math.min(broad, (tall * bw) / bh)) / 2 - EDGE / 2 - 12;
    if (await paint(g, p.portrait, frame, (w - broad) / 2, from, broad, tall)) {
      // Two of their creature hold the portrait, as on a coat of arms, both turned to it.
      if (side < 110) return;
      const chart = CREATURES[p.creature];
      const height = tall * 0.92;
      // The griffin's chart looks to the right, the others to the left or straight ahead.
      const right = p.creature === "griffin";
      for (const mirrored of [false, true]) {
        g.save();
        if (mirrored) {
          g.translate(w, 0);
          g.scale(-1, 1);
        }
        sew(g, chart, right ? EDGE / 2 : w - EDGE / 2 - side, from + tall * 0.04, side, height, false, true);
        g.restore();
      }
      return;
    }
  }
  sew(g, CREATURES[p.creature], EDGE, top, wide, room);
}

const picture = (src: string) =>
  new Promise<HTMLImageElement>((done, fail) => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = fail;
    img.src = src;
  });

/** Paints a framed portrait into a box, as large as fits: the same cut and frame as in the app. */
async function paint(g: CanvasRenderingContext2D, look: PortraitLook, frame: FrameDrawing | undefined, x: number, y: number, w: number, h: number) {
  if (!look.portrait) return false;
  try {
    const [img, drawing] = await Promise.all([picture(look.portrait), frame && picture(`data:image/svg+xml,${encodeURIComponent(frame)}`)]);
    const f = frameOf(look.frame);
    const [bw, bh] = f.box ?? [100, 100];
    // Ornaments may stand a little outside the frame's box.
    const k = Math.min(w / bw, h / bh) * 0.92;
    g.save();
    g.translate(x + (w - bw * k) / 2, y + (h - bh * k) / 2);
    g.scale(k, k);
    g.save();
    const [cx, cy, cw, ch] = "path" in f.clip ? f.clip.rect : [(f.clip.inset * bw) / 100, (f.clip.inset * bh) / 100, bw * (1 - f.clip.inset / 50), bh * (1 - f.clip.inset / 50)];
    if ("path" in f.clip) g.clip(new Path2D(f.clip.path));
    else {
      g.beginPath();
      g.ellipse(bw / 2, bh / 2, cw / 2, ch / 2, 0, 0, Math.PI * 2);
      g.clip();
    }
    const crop = look.crop ?? { x: 50, y: 50, zoom: 1 };
    const cover = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
    const [iw, ih] = [img.naturalWidth * cover, img.naturalHeight * cover];
    const [fx, fy] = [crop.x / 100, crop.y / 100];
    // The chosen point stays where it is while the rest grows around it.
    g.translate(cx + cw * fx, cy + ch * fy);
    g.scale(crop.zoom, crop.zoom);
    g.drawImage(img, -iw * fx, -ih * fy, iw, ih);
    g.restore();
    if (drawing) g.drawImage(drawing, -bw * SPILL, -bh * SPILL, bw * (1 + 2 * SPILL), bh * (1 + 2 * SPILL));
    g.restore();
    return true;
  } catch {
    return false;
  }
}
