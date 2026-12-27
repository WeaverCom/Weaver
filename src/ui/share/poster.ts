/**
 * Pictures to share outside Weaver: a creature sewn on one whole colour, a name, and a few words. Drawn here, on this
 * device; where they go is up to whoever made them.
 */
import { CREATURES, type CreatureName, WORDS } from "../charts";

export interface Poster {
  creature: CreatureName;
  title: string;
  /** Under the title: a class and a species, a date… */
  line?: string;
  /** Longer words (a recap, what a campaign is about), as many as fit. */
  text?: string;
  /** A row of this many stitches (hit points), when there's a sensible number of them. */
  stitches?: number;
}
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
/** Where someone who sees the picture finds Weaver. */
const SITE = "weavercom.github.io";

/** Sews a chart into a box, as large as fits, standing on its bottom edge; `words` start at its left, with even stitches. */
export function sew(g: CanvasRenderingContext2D, chart: string, x: number, y: number, w: number, h: number, words = false) {
  const rows = chart.trim().split("\n");
  const [n, m] = [rows[0].length, rows.length];
  const pitch = Math.min(w / n, h / m);
  const left = words ? x : x + (w - n * pitch) / 2;
  const top = y + h - m * pitch;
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

export async function drawPoster(canvas: HTMLCanvasElement, p: Poster, size: Size, { cloth, thread }: Colours) {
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
  if (p.stitches && p.stitches <= 40) {
    const pitch = Math.min(44, wide / p.stitches);
    for (let i = 0; i < p.stitches; i++) stitch(g, EDGE + (i + 0.36) * pitch, y - pitch / 2 + 8, pitch * 0.74);
    y -= pitch + 24;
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
  let px = 150;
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
  sew(g, CREATURES[p.creature], EDGE, top, wide, Math.max(120, y + px * 0.1 - top));
}
