/**
 * A festival's scene (scenes.ts), painted behind whatever holds it: the page, the menu, a character's panel. Panels
 * cover it, so nothing is ever in the way of reading. On the "front", now and then, something blows across the
 * whole window. Decoration only: no clicks, nothing for screen readers, not printed, still when motion is off.
 */
import { useEffect, useRef } from "react";
import { useMedia } from "@/hooks/use-media";
import { cx } from "../kit";
import { useFestival, useTheme } from "../theme";
import { draw, gust, hanging, land, move, reach, seeded, sky, type Box, type Colours, type Thing } from "./scenes";

/** Phones draw fewer pictures a second, to spare the battery. */
const small = window.matchMedia("(max-width: 48rem)");
/** One clock for every scene on screen, at about 25 pictures a second, stopped while the window is hidden. */
const painters = new Set<(time: number, dt: number) => void>();
let last = 0;
let frame = 0;
function tick(now: number) {
  frame = painters.size ? requestAnimationFrame(tick) : 0;
  if (now - last < (small.matches ? 48 : 38)) return;
  // After a pause, go on from where it was.
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  for (const paint of painters) paint(now / 1000, dt);
}
function everyFrame(paint: (time: number, dt: number) => void) {
  painters.add(paint);
  if (!frame) frame = requestAnimationFrame(tick);
  return () => {
    painters.delete(paint);
  };
}

/** How high the land reaches, at full scale. */
const LAND = 190;
/** Seconds from one gust to the next. */
const CALM = 90;
/** What people read or press: a scene keeps clear of it, unless a panel already covers the scene there. */
const PANELS = ".bg-surface, .bg-card, .bg-popover, .bg-sunken, .weave";
const WORDS = "h1, h2, h3, h4, p, label, button, input, textarea, a[href], legend, summary, dt, dd";

function colours(canvas: HTMLCanvasElement, cloth: boolean, dark: boolean): Colours {
  // The canvas can't read CSS variables; the browser works each colour out on the element itself.
  // Without this, reduced motion's near-zero transition would give back the colour before the one asked for.
  canvas.style.setProperty("transition", "none", "important");
  const read = (css: string) => {
    canvas.style.color = css;
    return getComputedStyle(canvas).color;
  };
  const tint = (base: string, by: string, amount: number) => read(`color-mix(in oklab, var(${base}), var(${by}) ${amount}%)`);
  const threads = { b: read("var(--thread-b)"), g: read("var(--thread-g)"), r: read("var(--thread-r)"), m: read("var(--thread-m)"), o: read("var(--thread-o)") };
  if (cloth)
    return {
      ...threads,
      pale: read("var(--rail-ink)"),
      far: tint("--rail", "--rail-ink", 7),
      mid: tint("--rail", "--rail-ink", 13),
      near: tint("--rail", "--rail-ink", 20),
      dark: tint("--rail", "--rail-soft", 45),
    };
  if (dark)
    return {
      ...threads,
      pale: read("var(--ink)"),
      far: tint("--ground", "--indigo", 10),
      mid: tint("--ground", "--indigo", 18),
      near: tint("--ground", "--ink", 26),
      dark: tint("--ground", "--ink-soft", 60),
    };
  return {
    ...threads,
    pale: tint("--ground", "--indigo", 38),
    far: tint("--ground", "--indigo", 11),
    mid: tint("--ground", "--indigo", 22),
    near: read("var(--surface)"),
    dark: tint("--ink", "--ground", 25),
  };
}

/**
 * What a canvas holds. A phone's page scrolls as a whole, so its scene comes in three: what hangs belongs to the
 * page's top and the land to its end, and both scroll with the words; only the sky stays with the screen.
 */
type Part = "page" | "cloth" | "front" | "top" | "land" | "sky";

/** The scene behind the page. `className` places it on computers. */
export function PageScene({ className }: { className?: string }) {
  if (useMedia("(min-width: 48rem)")) return <FestiveScene on="page" className={cx("fixed", className)} />;
  // As tall as the screen without the browser's address bar, so the bar coming and going changes nothing.
  return (
    <>
      <FestiveScene on="sky" className="fixed inset-x-0 top-0 -z-10 h-lvh" />
      <FestiveScene on="top" className="absolute inset-x-0 top-[3.25rem] -z-10 h-52" />
      <FestiveScene on="land" className="absolute inset-x-0 bottom-0 -z-10 h-44" />
    </>
  );
}

export function FestiveScene({ on, className }: { on: Part; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const festival = useFestival();
  const { theme, appearance } = useTheme();
  const moving = appearance.festiveMotion === "on" && appearance.motion !== "reduce";

  useEffect(() => {
    const canvas = ref.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !c || !festival) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const p = colours(canvas, on === "cloth", theme === "dark");
    // Behind words, softer; with stronger contrast asked for, softer still.
    const strength = (on === "cloth" ? 0.62 : 0.9) * (appearance.contrast === "high" ? 0.45 : 1);
    const backdrop = document.createElement("canvas");
    const scenery = document.createElement("canvas");
    let hasLand = false;
    let box: Box = { w: 0, h: 0, s: 1 };
    let things: Thing[] = [];
    let ratio = 1;
    let visible = true;
    let painted = 0;
    const holder = on === "cloth" ? canvas.parentElement?.parentElement : document.querySelector("main");
    const hangs = on === "page" || on === "cloth" || on === "top";
    const flies = on !== "top" && on !== "land";
    // The sky stays while the page scrolls under it: where the words went since they were looked up.
    let lookedAt = 0;
    let next = performance.now() / 1000 + 2.5;
    const random = seeded(Date.now());

    // Where the words are, looked up now and then rather than for every picture.
    let words: [number, number, number, number][] = [];
    const range = document.createRange();
    let looked = -Infinity;
    /** The words the land was last cleared for; nothing yet at first, which isn't the same as no words. */
    let known: string | null = null;
    const look = (time: number) => {
      looked = time;
      const from = canvas.getBoundingClientRect();
      lookedAt = window.scrollY;
      words = [];
      for (const e of holder?.querySelectorAll(WORDS) ?? []) {
        const panel = e.closest(PANELS);
        if (panel && panel !== holder && holder?.contains(panel)) continue;
        // A paragraph is as wide as its column; its words may not be.
        let b = e.getBoundingClientRect();
        if (e.matches("h1, h2, h3, h4, p, dt, dd")) {
          range.selectNodeContents(e);
          b = range.getBoundingClientRect();
        }
        if (b.width && b.bottom > from.top && b.top < from.bottom && b.right > from.left && b.left < from.right)
          words.push([b.left - from.left, b.top - from.top, b.right - from.left, b.bottom - from.top]);
      }
      const now = words.join();
      if (now !== known && hasLand) clearWords();
      known = now;
    };
    /** The land as it shows: wiped from behind words, with a soft edge. Painted again only when the words move. */
    const clearWords = () => {
      const l = scenery.getContext("2d");
      if (!l) return;
      l.setTransform(1, 0, 0, 1, 0, 0);
      l.clearRect(0, 0, scenery.width, scenery.height);
      l.globalCompositeOperation = "source-over";
      l.globalAlpha = on === "cloth" ? 0.45 : strength;
      l.shadowBlur = 0;
      l.drawImage(backdrop, 0, 0);
      l.setTransform(ratio, 0, 0, ratio, 0, 0);
      l.globalCompositeOperation = "destination-out";
      l.globalAlpha = 0.8;
      l.shadowColor = "#000";
      l.shadowBlur = 10 * ratio;
      for (const [left, top, right, bottom] of words) if (bottom > box.h - LAND * box.s) l.fillRect(left, top, right - left, bottom - top);
    };
    const quiet = (x: number, at: number, r: number) => {
      const y = on === "sky" ? at + window.scrollY - lookedAt : at;
      return words.some(([left, top, right, bottom]) => x > left - r && x < right + r && y > top - r && y < bottom + r) ? 0 : 1;
    };

    const paint = (time: number, dt: number) => {
      // The land never moves.
      const animate = moving && !still.matches && on !== "land";
      if (!box.w || !box.h || !visible) return;
      // Garlands only sway a little: a few pictures a second will do.
      if (on === "top" && dt && time - painted < 0.14) return;
      painted = time;
      if (!animate && dt) {
        // A still picture is painted again only when the words on the page have moved.
        if (on === "front" || time - looked < 1) return;
        const before = known;
        look(time);
        if (known === before) return;
        dt = 0;
      }
      if (on === "front") {
        if (time > next) {
          things = gust(festival, box, random);
          next = time + CALM;
        }
        if (!things.length) return;
      }
      if (on !== "front" && (time - looked > 1 || !dt)) look(time);
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, canvas.width, canvas.height);
      c.globalAlpha = 1;
      if (on !== "front" && hasLand) {
        const y = Math.max(0, Math.floor((box.h - LAND * box.s) * ratio));
        const height = canvas.height - y;
        if (height > 0) c.drawImage(scenery, 0, y, canvas.width, height, 0, y, canvas.width, height);
      }
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      c.globalAlpha = strength;
      if (hangs && box.h > 60) hanging(festival, c, box, p, time, quiet);
      for (const t of things) {
        move(t, box, time, dt, on === "front");
        if (on !== "front") {
          const clear = quiet(t.x, t.y, reach(t));
          t.clear = dt ? t.clear + (clear - t.clear) * Math.min(1, dt * 5) : clear;
        }
        c.globalAlpha = strength * t.clear;
        if (t.clear > 0.02) draw(c, t, p, time);
      }
      // A gust is over once everything has left.
      if (on === "front")
        things = things.filter((t) => (t.kind === "rocket" ? t.age < 2.2 : t.vx > 0 && t.kind !== "confetti" ? t.x < box.w + 60 && t.y > -80 && t.y < box.h + 400 : t.y > -80 && t.y < box.h + 40));
    };

    const fit = () => {
      const { clientWidth: w, clientHeight: h } = canvas;
      const wider = w !== box.w;
      // What flies past needn't be as sharp as what stands still.
      ratio = Math.min(on === "sky" || on === "front" ? 1.25 : 1.5, window.devicePixelRatio || 1);
      canvas.width = backdrop.width = scenery.width = Math.round(w * ratio);
      canvas.height = backdrop.height = scenery.height = Math.round(h * ratio);
      box = { w, h, s: Math.max(0.42, Math.min(1, on === "top" || on === "land" ? 1 : h / 420, 0.55 + w / 900)) };
      if (on === "front") return;
      const b = backdrop.getContext("2d");
      // A small cloth is mostly words: no land there, or only on its far side.
      hasLand = on === "land" || ((on === "page" || on === "cloth") && (h >= 120 || (h >= 60 && w >= 600)));
      if (b && w && hasLand) {
        b.setTransform(ratio, 0, 0, ratio, 0, 0);
        // Solid here, so nothing shows through what stands in front of it; made softer as a whole in clearWords.
        land(festival, b, box, p);
        if (h < 120) {
          const fade = b.createLinearGradient(w * 0.4, 0, w * 0.75, 0);
          fade.addColorStop(0, "transparent");
          fade.addColorStop(1, "#000");
          b.globalAlpha = 1;
          b.globalCompositeOperation = "destination-in";
          b.fillStyle = fade;
          b.fillRect(0, 0, w, h);
          b.globalCompositeOperation = "source-over";
        }
      }
      // Only a new width starts the sky again: a phone's address bar changes the height all the time.
      if (flies && (wider || !things.length)) things = sky(festival, box);
      known = null;
      paint(performance.now() / 1000, 0);
    };
    const size = new ResizeObserver(fit);
    size.observe(canvas);
    const seen = new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
    });
    seen.observe(canvas);
    // Another page, or one that grew: its words are elsewhere.
    const moved = new ResizeObserver(() => {
      looked = -Infinity;
    });
    if (on !== "front" && holder?.firstElementChild) moved.observe(holder.firstElementChild);
    const stop = everyFrame(paint);
    const redraw = () => paint(performance.now() / 1000, 0);
    still.addEventListener("change", redraw);
    return () => {
      size.disconnect();
      seen.disconnect();
      moved.disconnect();
      stop();
      still.removeEventListener("change", redraw);
    };
  }, [festival, on, theme, appearance, moving]);

  if (!festival || (on === "front" && !moving)) return null;
  return (
    <div aria-hidden data-scene={on} className={cx("no-print pointer-events-none", className)}>
      <canvas ref={ref} className="block size-full" />
    </div>
  );
}
