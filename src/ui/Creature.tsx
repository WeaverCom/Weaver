/**
 * Counted-thread embroidery that is alive: a slow wave passes through the stitches and they swell under the pointer.
 * The creatures and the word "Weaver" are charts (charts.ts), drawn in the text colour of whatever holds them. Decoration
 * only: hidden from screen readers and print, still when motion is off, and at rest once nobody is there.
 */
import { useEffect, useRef } from "react";
import type { Character } from "../core/character";
import { CREATURES, WORDS, type CreatureName } from "./charts";
import { cx } from "./kit";
import { hash } from "./Sigil";
import { useTheme } from "./theme";

const NAMES = Object.keys(CREATURES) as CreatureName[];
/** Each character gets a creature of their own, always the same one. */
export const creatureOf = (c: Pick<Character, "id">): CreatureName => NAMES[(hash(c.id) >>> 5) % NAMES.length];

/** Seconds the stitches keep moving after the last touch, key or pointer move. */
const AWAKE = 20;
/** Stitch sizes are rounded to this many steps, so that all of one size are drawn in one go. */
const STEPS = 14;

function Stitches({
  chart,
  name,
  className,
  phase = 0.9,
  foot,
  dye,
}: {
  chart: string;
  name: string;
  className?: string;
  phase?: number;
  /** Stand on the bottom of the space instead of floating in its middle. */
  foot?: boolean;
  /** Names the colour around it when that can change: also a still picture is then sewn anew. */
  dye?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { appearance } = useTheme();
  const off = appearance.motion === "reduce";
  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;
    const rows = chart.trim().split("\n");
    const [n, m] = [rows[0].length, rows.length];
    const stitches = rows.flatMap((row, y) => [...row].flatMap((s, x) => (s === "#" ? [[x, y] as const] : [])));
    // Solid cloth under the stitches, row by row, small gaps between them included.
    const cloth = rows.flatMap((row, y) => [...row.matchAll(/#+(?:\.{1,4}#+)*/g)].map((run) => [run.index, y, run[0].length] as const));
    // So that colours read back are today's, not those of a transition's start.
    canvas.style.setProperty("transition", "none", "important");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const small = window.matchMedia("(max-width: 48rem)");
    let [w, h, pitch, left, top] = [0, 0, 0, 0, 0];
    let [px, py, near] = [0, 0, 0];
    /** Time the wave has moved for, and how much of the picture is sewn. */
    let [time, sewn] = [0, off || still.matches ? 1 : 0];
    let last = 0;
    let frame = 0;
    let visible = true;
    let touched = performance.now();

    /** The colour of the last drawing. */
    let thread = "";
    const draw = () => {
      if (!pitch) return;
      const ratio = canvas.width / w;
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, w, h);
      const { color, caretColor } = getComputedStyle(canvas);
      // A festival's scene passes behind the picture, not through it.
      if (document.documentElement.dataset.festival) {
        g.fillStyle = caretColor;
        for (const [i, j, length] of cloth) g.fillRect(left + (i - 0.5) * pitch, top + (j - 0.5) * pitch, (length + 1) * pitch, 2 * pitch);
      }
      g.strokeStyle = thread = color;
      g.lineCap = "square";
      const sizes: Path2D[] = [];
      for (const [i, j] of stitches) {
        const x = left + (i + 0.5) * pitch;
        const y = top + (j + 0.5) * pitch;
        let size = 0.75 + 0.25 * Math.sin(i * 0.085 + j * 0.05 - time * 0.9 + phase);
        if (near > 0.01) size = Math.min(1.12, size + 0.8 * near * Math.exp(-((x - px) ** 2 + (y - py) ** 2) / (pitch * pitch * 50)));
        // Sewn from the lower left to the upper right.
        size *= Math.max(0, Math.min(1, sewn * 2.2 - ((i / n) * 0.6 + (1 - j / m) * 0.6)));
        const step = Math.round(size * STEPS);
        if (!step) continue;
        const r = (pitch * 0.36 * step) / STEPS;
        sizes[step] ??= new Path2D();
        sizes[step].moveTo(x - r, y - r);
        sizes[step].lineTo(x + r, y + r);
        sizes[step].moveTo(x + r, y - r);
        sizes[step].lineTo(x - r, y + r);
      }
      sizes.forEach((path, step) => {
        g.lineWidth = (pitch * 0.42 * step) / STEPS + 0.3;
        g.stroke(path);
      });
    };
    const moving = () => !off && !still.matches && visible && !document.hidden && (sewn < 1 || performance.now() - touched < AWAKE * 1000);
    const tick = (now: number) => {
      if (!moving()) {
        frame = 0;
        return;
      }
      frame = requestAnimationFrame(tick);
      if (now - last < (small.matches ? 48 : 30)) return;
      // After a rest, go on from where it was.
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      time += dt;
      sewn = Math.min(1, sewn + dt / 1.1);
      near += ((pointed ? 1 : 0) - near) * Math.min(1, dt * 9);
      draw();
    };
    let look = 0;
    const wake = () => {
      touched = performance.now();
      if (!frame && moving()) frame = requestAnimationFrame(tick);
      if (frame) return;
      // Holding still: Safari can tell the old colour until the colour picker has closed, so it's asked again, twice.
      const again = () => {
        if (getComputedStyle(canvas).color !== thread) draw();
      };
      window.clearTimeout(look);
      look = window.setTimeout(() => {
        again();
        look = window.setTimeout(again, 1000);
      }, 300);
    };
    let pointed = false;
    const point = (e: PointerEvent) => {
      const b = canvas.getBoundingClientRect();
      pointed = e.clientX > b.left && e.clientX < b.right && e.clientY > b.top && e.clientY < b.bottom;
      if (pointed) [px, py] = [e.clientX - b.left, e.clientY - b.top];
      wake();
    };
    const lifted = () => {
      pointed = false;
    };
    const fit = () => {
      [w, h] = [canvas.clientWidth, canvas.clientHeight];
      const ratio = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      // A little room around, for stitches that swell past their square.
      pitch = Math.min(w / (n + 0.6), h / (m + 0.6));
      left = (w - n * pitch) / 2;
      top = foot ? h - (m + 0.3) * pitch : (h - m * pitch) / 2;
      draw();
    };
    const size = new ResizeObserver(fit);
    size.observe(canvas);
    const seen = new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      wake();
    });
    seen.observe(canvas);
    // Another palette or accent: the same stitches in the new thread.
    const palette = new MutationObserver(draw);
    palette.observe(document.documentElement, { attributes: true });
    // The colour around it takes a moment to change.
    let dyed = 0;
    const redye = new MutationObserver(() => {
      window.clearTimeout(dyed);
      dyed = window.setTimeout(draw, 250);
      draw();
    });
    redye.observe(canvas, { attributeFilter: ["data-dye"] });
    const calm = () => {
      if (still.matches) sewn = 1;
      draw();
      wake();
    };
    still.addEventListener("change", calm);
    const options = { passive: true } as const;
    window.addEventListener("pointermove", point, options);
    window.addEventListener("pointerdown", point, options);
    window.addEventListener("pointercancel", lifted, options);
    window.addEventListener("keydown", wake, options);
    document.addEventListener("visibilitychange", wake);
    wake();
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      seen.disconnect();
      palette.disconnect();
      redye.disconnect();
      window.clearTimeout(dyed);
      window.clearTimeout(look);
      still.removeEventListener("change", calm);
      window.removeEventListener("pointermove", point);
      window.removeEventListener("pointerdown", point);
      window.removeEventListener("pointercancel", lifted);
      window.removeEventListener("keydown", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [chart, phase, foot, off]);
  return <canvas ref={ref} aria-hidden data-stitched={name} data-dye={dye} className={cx("no-print pointer-events-none block caret-(--behind)", className)} />;
}

/** A creature, as large as `className` makes its space. Settings > Decoration can leave them out. */
export function Creature({ name, className, foot, dye }: { name: CreatureName; className?: string; foot?: boolean; dye?: string }) {
  const { appearance } = useTheme();
  if (appearance.embroidery === "off") return null;
  return <Stitches chart={CREATURES[name]} name={name} className={className} foot={foot} dye={dye} />;
}

/** "Weaver", sewn. The heading it stands for is written beside it for screen readers. */
export function SewnTitle({ coarse, className, dye }: { coarse?: boolean; className?: string; dye?: string }) {
  return <Stitches chart={coarse ? WORDS.coarse : WORDS.fine} name="title" className={className} phase={2.2} dye={dye} />;
}
