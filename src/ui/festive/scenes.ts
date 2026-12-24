/**
 * What each festival draws (FestiveScene.tsx runs it): things hanging from the top, a land along the bottom and
 * something in the air between them. Sizes are in CSS pixels; `s` is the scene's scale, smaller on small cloths.
 */
import type { Festival } from "../../core/festivals";

export interface Colours {
  /** Snow and other pale things. */
  pale: string;
  /** The land, from the farthest to the nearest. */
  far: string;
  mid: string;
  near: string;
  /** Dark shapes in the sky. */
  dark: string;
  b: string;
  g: string;
  r: string;
  m: string;
  o: string;
}
type Ctx = CanvasRenderingContext2D;
export interface Box {
  w: number;
  h: number;
  s: number;
}
type Random = () => number;

/** The same numbers every time, so a scene stays as it was when the window changes size. */
export function seeded(seed: number): Random {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

const TAU = Math.PI * 2;
function disc(c: Ctx, x: number, y: number, r: number) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}
function poly(c: Ctx, ...points: [number, number][]) {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fill();
}
/** A soft light around something that shines. */
function glow(c: Ctx, x: number, y: number, r: number, colour: string, strength = 0.18) {
  const before = c.globalAlpha;
  c.fillStyle = colour;
  for (const k of [1, 0.66, 0.36]) {
    c.globalAlpha = before * strength;
    disc(c, x, y, r * k);
  }
  c.globalAlpha = before;
}

// ---- The land --------------------------------------------------------------------------------------------------

/** Rolling ground: fills below a gentle wave, and says how high it is at any x. */
function hills(c: Ctx, { w, h, s }: Box, colour: string, height: number, swell: number, shift: number) {
  const top = (x: number) => h - height * s - Math.sin(x / (190 * s) + shift) * swell * s - Math.sin(x / (83 * s) + shift * 2.3) * swell * 0.35 * s;
  c.fillStyle = colour;
  c.beginPath();
  c.moveTo(0, h);
  for (let x = 0; x <= w + 8; x += 8) c.lineTo(x, top(x));
  c.lineTo(w, h);
  c.fill();
  return top;
}
/** Things standing on the land, at uneven steps. */
function along({ w, s }: Box, random: Random, step: number, put: (x: number, size: number) => void) {
  for (let x = step * s * random(); x < w; x += step * s * (0.55 + random() * 0.9)) put(x, s * (0.7 + random() * 0.6));
}
function pine(c: Ctx, x: number, y: number, k: number) {
  for (let i = 0; i < 3; i++) poly(c, [x, y - (52 - i * 13) * k], [x - (8 + i * 5) * k, y - (30 - i * 13) * k], [x + (8 + i * 5) * k, y - (30 - i * 13) * k]);
  c.fillRect(x - 2 * k, y - 5 * k, 4 * k, 8 * k);
}
function house(c: Ctx, x: number, y: number, k: number, wall: string, window: string, random: Random) {
  const [w, h] = [(26 + random() * 16) * k, (20 + random() * 18) * k];
  c.fillStyle = wall;
  c.fillRect(x, y - h, w, h + 14 * k);
  poly(c, [x - 4 * k, y - h], [x + w / 2, y - h - 16 * k], [x + w + 4 * k, y - h]);
  c.fillStyle = window;
  for (const at of [0.24, 0.62]) if (random() < 0.75) c.fillRect(x + w * at, y - h + 7 * k, 5 * k, 7 * k);
}
function pumpkin(c: Ctx, x: number, y: number, k: number, p: Colours) {
  c.fillStyle = p.m;
  c.fillRect(x - 1.5 * k, y - 21 * k, 3 * k, 6 * k);
  c.fillStyle = p.o;
  for (const dx of [-7, 7, 0]) {
    c.beginPath();
    c.ellipse(x + dx * k, y - 8 * k, 8 * k, 9 * k, 0, 0, TAU);
    c.fill();
  }
  glow(c, x, y - 8 * k, 22 * k, p.g, 0.08);
  c.fillStyle = p.g;
  poly(c, [x - 7 * k, y - 9 * k], [x - 4.5 * k, y - 13 * k], [x - 2 * k, y - 9 * k]);
  poly(c, [x + 7 * k, y - 9 * k], [x + 4.5 * k, y - 13 * k], [x + 2 * k, y - 9 * k]);
  poly(c, [x - 8 * k, y - 6 * k], [x - 4 * k, y - 4.5 * k], [x - 2 * k, y - 6 * k], [x, y - 4.5 * k], [x + 2 * k, y - 6 * k], [x + 4 * k, y - 4.5 * k], [x + 8 * k, y - 6 * k], [x, y - k]);
}
function bareTree(c: Ctx, x: number, y: number, k: number, random: Random) {
  const branch = (x0: number, y0: number, angle: number, length: number, width: number) => {
    const [x1, y1] = [x0 + Math.cos(angle) * length, y0 + Math.sin(angle) * length];
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
    c.stroke();
    if (length < 9 * k) return;
    branch(x1, y1, angle - 0.35 - random() * 0.35, length * 0.7, width * 0.65);
    branch(x1, y1, angle + 0.3 + random() * 0.4, length * 0.72, width * 0.65);
  };
  c.lineCap = "round";
  branch(x, y + 6 * k, -Math.PI / 2 + (random() - 0.5) * 0.3, 34 * k, 6 * k);
}

/** What stands still: drawn once, and again when the window changes size. */
export function land(festival: Festival, c: Ctx, box: Box, p: Colours) {
  const random = seeded(7);
  const { w, h, s } = box;
  if (festival === "christmas") {
    const back = hills(c, box, p.far, 74, 16, 1);
    c.fillStyle = p.mid;
    along(box, random, 46, (x, k) => pine(c, x, back(x) + 4 * k, k));
    const front = hills(c, box, p.near, 34, 11, 3.6);
    along(box, random, 330, (x, k) => house(c, x, front(x) + 6 * s, k, p.dark, p.g, random));
    c.fillStyle = p.m;
    along(box, random, 210, (x, k) => pine(c, x, front(x) + 5 * k, k * 1.15));
    hills(c, box, p.near, 16, 8, 5.2);
  } else if (festival === "newyear") {
    // A town under the fireworks.
    for (const [colour, height] of [
      [p.far, 78],
      [p.mid, 46],
    ] as const) {
      for (let x = -10; x < w; ) {
        const [bw, bh] = [(26 + random() * 34) * s, height * s * (0.55 + random() * 0.75)];
        c.fillStyle = colour;
        c.fillRect(x, h - bh, bw, bh);
        const roof = random();
        if (roof < 0.3) poly(c, [x, h - bh], [x + bw / 2, h - bh - 20 * s], [x + bw, h - bh]);
        else if (roof < 0.45) c.fillRect(x + bw / 2 - s, h - bh - 18 * s, 2 * s, 18 * s);
        c.fillStyle = p.g;
        for (let y = h - bh + 8 * s; y < h - 6 * s; y += 12 * s) for (let wx = x + 6 * s; wx < x + bw - 6 * s; wx += 10 * s) if (random() < 0.28) c.fillRect(wx, y, 3.5 * s, 5 * s);
        x += bw + 2 * s;
      }
    }
  } else if (festival === "carnival") {
    // Striped tents at a fair.
    hills(c, box, p.far, 30, 8, 2);
    along(box, random, 190, (x, k) => {
      const [tw, th, y] = [84 * k, 62 * k, h - 14 * s];
      const colours = random() < 0.5 ? [p.r, p.near] : [p.b, p.near];
      for (let i = 0; i < 6; i++) {
        c.fillStyle = colours[i % 2];
        poly(c, [x, y - th], [x - tw / 2 + (tw / 6) * i, y - th * 0.45], [x - tw / 2 + (tw / 6) * (i + 1), y - th * 0.45]);
        c.fillRect(x - tw * 0.44 + ((tw * 0.88) / 6) * i, y - th * 0.45, (tw * 0.88) / 6 + 0.5, th * 0.6);
      }
      c.fillStyle = p.g;
      poly(c, [x, y - th - 14 * k], [x + 12 * k, y - th - 10 * k], [x, y - th - 6 * k]);
      c.fillRect(x - 0.7, y - th - 14 * k, 1.4, 16 * k);
    });
    hills(c, box, p.mid, 14, 5, 4);
  } else if (festival === "lunar") {
    // Misty mountains and curling clouds.
    for (const [colour, height, step] of [
      [p.far, 120, 170],
      [p.mid, 74, 130],
    ] as const)
      along(box, random, step, (x, k) => {
        c.fillStyle = colour;
        c.beginPath();
        c.moveTo(x - 120 * k, h);
        c.quadraticCurveTo(x - 30 * k, h - height * k * 0.6, x, h - height * k);
        c.quadraticCurveTo(x + 34 * k, h - height * k * 0.55, x + 130 * k, h);
        c.fill();
      });
    c.lineWidth = 1.6 * s;
    along(box, random, 120, (x, k) => {
      const y = h - 2 * s - random() * 9 * s;
      c.fillStyle = p.near;
      for (const [dx, r] of [
        [-34, 11],
        [-16, 18],
        [6, 24],
        [28, 15],
        [44, 9],
      ])
        disc(c, x + dx * k, y, r * k);
      c.strokeStyle = p.r;
      c.beginPath();
      for (let a = 0; a < 10; a += 0.3) c.lineTo(x + Math.cos(a) * (10 - a) * k + 5 * k, y - 8 * k + Math.sin(a) * (10 - a) * k);
      c.stroke();
    });
  } else if (festival === "easter") {
    hills(c, box, p.far, 52, 14, 0.6);
    const front = hills(c, box, p.mid, 24, 8, 2.8);
    c.strokeStyle = p.m;
    c.lineCap = "round";
    along(box, random, 13, (x, k) => {
      c.lineWidth = 1.4 * k;
      for (const lean of [-5, 0, 5]) {
        c.beginPath();
        c.moveTo(x, front(x) + 2);
        c.quadraticCurveTo(x + lean * 0.3 * k, front(x) - 7 * k, x + lean * k, front(x) - 12 * k);
        c.stroke();
      }
    });
    along(box, random, 62, (x, k) => {
      const y = front(x);
      const colour = [p.r, p.g, p.b][Math.floor(random() * 3)];
      if (random() < 0.62) {
        c.lineWidth = 2 * k;
        c.beginPath();
        c.moveTo(x, y + 2);
        c.lineTo(x, y - 24 * k);
        c.stroke();
        c.fillStyle = colour;
        c.beginPath();
        c.moveTo(x - 7 * k, y - 36 * k);
        c.lineTo(x - 3 * k, y - 32 * k);
        c.lineTo(x, y - 38 * k);
        c.lineTo(x + 3 * k, y - 32 * k);
        c.lineTo(x + 7 * k, y - 36 * k);
        c.quadraticCurveTo(x + 8 * k, y - 23 * k, x, y - 22 * k);
        c.quadraticCurveTo(x - 8 * k, y - 23 * k, x - 7 * k, y - 36 * k);
        c.fill();
      } else {
        c.save();
        c.translate(x, y - 7 * k);
        c.rotate((random() - 0.5) * 0.7);
        c.beginPath();
        c.ellipse(0, 0, 8.5 * k, 11 * k, 0, 0, TAU);
        c.fillStyle = colour;
        c.fill();
        c.clip();
        c.fillStyle = p.near;
        c.fillRect(-10 * k, -4 * k, 20 * k, 2.5 * k);
        for (let i = -2; i <= 2; i++) disc(c, i * 4 * k, 3 * k, 1.5 * k);
        c.restore();
      }
    });
  } else if (festival === "midsummer") {
    // The old town in June.
    const back = hills(c, box, p.far, 46, 20, 1.4);
    along(box, random, 44, (x, k) => house(c, x, back(x) + 4 * s, k, p.far, p.g, random));
    const front = hills(c, box, p.mid, 14, 8, 3);
    along(box, random, 60, (x, k) => house(c, x, front(x) + 4 * s, k * 1.1, p.mid, p.g, random));
  } else {
    hills(c, box, p.far, 56, 14, 0.4);
    const front = hills(c, box, p.mid, 22, 9, 2.4);
    along(box, random, 300, (x, k) => {
      c.strokeStyle = p.dark;
      bareTree(c, x, front(x), k * 1.15, random);
    });
    along(box, random, 96, (x, k) => {
      const y = front(x) + 6 * s;
      if (random() < 0.55) {
        c.save();
        c.translate(x, y);
        c.rotate((random() - 0.5) * 0.22);
        c.fillStyle = p.near;
        c.beginPath();
        c.roundRect(-9 * k, -28 * k, 18 * k, 32 * k, [9 * k, 9 * k, 0, 0]);
        c.fill();
        c.fillStyle = p.mid;
        c.fillRect(-1 * k, -23 * k, 2 * k, 12 * k);
        c.fillRect(-4 * k, -20 * k, 8 * k, 2 * k);
        c.restore();
      } else pumpkin(c, x, y, k, p);
    });
  }
}

// ---- Hanging from the top --------------------------------------------------------------------------------------

/** A cord in swags along the top; `put` hangs something at each step of it. */
function garland(c: Ctx, { w, s }: Box, quiet: Quiet, colour: string, step: number, depth: number, put: (x: number, y: number, i: number) => void) {
  const span = 210 * s;
  const y = (x: number) => 3 + Math.sin(((x % span) / span) * Math.PI) * depth * s;
  c.strokeStyle = colour;
  c.lineWidth = 1.3;
  c.beginPath();
  for (let x = 0; x <= w + 6; x += 6) c.lineTo(x, y(x));
  c.stroke();
  let i = 0;
  for (let x = (step * s) / 2; x < w; x += step * s, i++) if (quiet(x, y(x) + 9 * s, 2 * s)) put(x, y(x), i);
}

function lantern(c: Ctx, x: number, length: number, k: number, sway: number, p: Colours) {
  c.save();
  c.translate(x, 0);
  c.rotate(sway);
  c.strokeStyle = p.g;
  c.lineWidth = 1.2;
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(0, length);
  c.stroke();
  const y = length + 13 * k;
  glow(c, 0, y, 30 * k, p.r, 0.1);
  c.fillStyle = p.r;
  c.beginPath();
  c.ellipse(0, y, 17 * k, 13 * k, 0, 0, TAU);
  c.fill();
  for (const rx of [11, 4.5]) {
    c.beginPath();
    c.ellipse(0, y, rx * k, 13 * k, 0, 0, TAU);
    c.stroke();
  }
  c.fillStyle = p.g;
  c.fillRect(-7 * k, y - 15 * k, 14 * k, 3.5 * k);
  c.fillRect(-7 * k, y + 11.5 * k, 14 * k, 3.5 * k);
  for (const dx of [-3, 0, 3]) {
    c.beginPath();
    c.moveTo(dx * k, y + 15 * k);
    c.lineTo(dx * k + sway * 20, y + 27 * k);
    c.stroke();
  }
  c.restore();
}

function cobweb(c: Ctx, x: number, y: number, size: number, flip: number) {
  const rays = 5;
  const at = (i: number, r: number): [number, number] => [x + flip * Math.cos((i / rays) * (Math.PI / 2)) * r, y + Math.sin((i / rays) * (Math.PI / 2)) * r];
  c.beginPath();
  for (let i = 0; i <= rays; i++) {
    c.moveTo(x, y);
    c.lineTo(...at(i, size * (i % 2 ? 0.92 : 1)));
  }
  for (const ring of [0.25, 0.45, 0.66, 0.86])
    for (let i = 0; i < rays; i++) {
      const [a, b, mid] = [at(i, size * ring), at(i + 1, size * ring), at(i + 0.5, size * ring * 0.84)];
      c.moveTo(...a);
      c.quadraticCurveTo(...mid, ...b);
    }
  c.stroke();
}

/** How clearly something may show at a place: 1, or less where there are words to read. */
export type Quiet = (x: number, y: number, reach: number) => number;

/** What hangs, moving a little with the time (in seconds). */
export function hanging(festival: Festival, c: Ctx, box: Box, p: Colours, time: number, quiet: Quiet) {
  const { w, h, s } = box;
  const alpha = c.globalAlpha;
  const lights = [p.r, p.g, p.m, p.b];
  if (festival === "christmas") {
    garland(c, box, quiet, p.m, 27, 15, (x, y, i) => {
      const lit = 0.55 + 0.45 * Math.sin(time * 1.6 + i * 2.1);
      const colour = lights[i % 4];
      glow(c, x, y + 8 * s, 12 * s, colour, 0.14 * lit);
      c.fillStyle = colour;
      c.globalAlpha *= 0.6 + 0.4 * lit;
      c.beginPath();
      c.ellipse(x, y + 7 * s, 3.2 * s, 5 * s, 0, 0, TAU);
      c.fill();
      c.globalAlpha /= 0.6 + 0.4 * lit;
    });
  } else if (festival === "carnival") {
    garland(c, box, quiet, p.dark, 25, 15, (x, y, i) => {
      const lean = Math.sin(time * 1.3 + i * 0.7) * 2.5 * s;
      c.fillStyle = [p.r, p.g, p.b, p.m, p.o][i % 5];
      poly(c, [x - 9 * s, y], [x + 9 * s, y], [x + lean, y + 19 * s]);
    });
  } else if (festival === "midsummer") {
    // Paper garlands over the street, a light between them.
    garland(c, box, quiet, p.dark, 21, 16, (x, y, i) => {
      if (i % 4 === 3) {
        glow(c, x, y + 6 * s, 13 * s, p.g, 0.14 + 0.05 * Math.sin(time * 2 + i));
        c.fillStyle = p.g;
        disc(c, x, y + 6 * s, 3.4 * s);
        return;
      }
      const lean = Math.sin(time * 1.4 + i * 0.6) * 1.6 * s;
      c.fillStyle = [p.r, p.m, p.g, p.b][(i % 5) % 4];
      const [l, r, b] = [x - 7.5 * s, x + 7.5 * s, y + 17 * s];
      poly(c, [l, y], [r, y], [r + lean, b], [x + 3.7 * s + lean, b - 5 * s], [x + lean, b], [x - 3.7 * s + lean, b - 5 * s], [l + lean, b]);
    });
  } else if (festival === "lunar") {
    const random = seeded(4);
    for (let x = 60 * s, i = 0; x < w; x += (105 + random() * 80) * s, i++) {
      const length = (6 + random() * 40) * s;
      c.globalAlpha = alpha * quiet(x, length + 14 * s, 20 * s);
      lantern(c, x, length, s * (0.75 + random() * 0.4), Math.sin(time * 0.8 + i * 1.7) * 0.06, p);
    }
    c.globalAlpha = alpha;
  } else if (festival === "halloween") {
    // The moon, on skies with room for one.
    if (w > 340 && h > 160) {
      const [mx, my, r] = [w - Math.min(w * 0.16, 130), Math.min(h * 0.24, 110 * s + 20), 34 * s];
      c.globalAlpha = alpha * 0.8 * quiet(mx, my, r);
      glow(c, mx, my, r * 2, p.g, 0.07);
      c.fillStyle = p.g;
      disc(c, mx, my, r);
      c.globalAlpha = alpha;
    }
    c.strokeStyle = p.pale;
    c.lineWidth = 1;
    const size = Math.min(130 * s, w * 0.3);
    cobweb(c, 0, 0, size, 1);
    // A spider goes up and down its thread.
    const [x, y] = [size * 0.72, size * 0.6 + (1 + Math.sin(time * 0.35)) * 34 * s];
    c.globalAlpha = alpha * quiet(x, y, 9 * s);
    c.beginPath();
    c.moveTo(x, size * 0.42);
    c.lineTo(x, y);
    c.stroke();
    c.strokeStyle = p.dark;
    c.lineWidth = 1.2;
    for (const side of [-1, 1])
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + side * 7 * s, y - 6 * s + i * 3 * s);
        c.lineTo(x + side * 9.5 * s, y - 1 * s + i * 3.6 * s);
        c.stroke();
      }
    c.fillStyle = p.dark;
    disc(c, x, y, 4.2 * s);
    c.globalAlpha = alpha;
  }
}

// ---- In the air ------------------------------------------------------------------------------------------------

export interface Thing {
  kind: "snow" | "petal" | "confetti" | "ember" | "balloon" | "bat" | "butterfly" | "rocket";
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  /** Its own place in the sway, flap or spin. */
  phase: number;
  colour: keyof Colours;
  /** Fireworks: seconds since it burst. */
  age: number;
  /** How clearly it shows: fades out near words. */
  clear: number;
}

/** How big a sky one of each needs: a small number is a full sky. */
const SKY: Record<Festival, [Thing["kind"], number, number][]> = {
  // [what, square pixels for one, at most]
  christmas: [["snow", 7000, 150]],
  newyear: [
    ["rocket", 160_000, 4],
    ["confetti", 40_000, 24],
  ],
  carnival: [["confetti", 11_000, 90]],
  lunar: [["petal", 20_000, 45]],
  easter: [
    ["petal", 26_000, 34],
    ["butterfly", 130_000, 6],
  ],
  midsummer: [
    ["ember", 16_000, 55],
    ["balloon", 170_000, 5],
  ],
  halloween: [["bat", 48_000, 14]],
};

function thing(kind: Thing["kind"], { w, h, s }: Box, random: Random): Thing {
  const t: Thing = { kind, x: random() * w, y: random() * h, vx: 0, vy: 0, size: s, phase: random() * TAU, colour: "pale", age: random() * 3, clear: 1 };
  const any = (...from: (keyof Colours)[]) => from[Math.floor(random() * from.length)];
  if (kind === "snow") return { ...t, size: 1.1 + random() ** 2 * 3.4, vy: 0, vx: 4 + random() * 8 };
  if (kind === "petal") return { ...t, size: (3.4 + random() * 3) * Math.max(0.8, s), vy: 16 + random() * 18, vx: 6 + random() * 12, colour: any("r", "r", "pale") };
  if (kind === "confetti") return { ...t, size: 2.6 + random() * 2.6, vy: 22 + random() * 26, vx: random() * 10 - 5, colour: any("r", "g", "b", "m", "o") };
  if (kind === "ember") return { ...t, size: 1 + random() * 1.6, vy: -8 - random() * 16, vx: random() * 8 - 4, colour: any("g", "g", "o") };
  if (kind === "balloon") return { ...t, size: s * (0.7 + random() * 0.5), vy: -7 - random() * 6, vx: 3 + random() * 4, colour: any("r", "o", "g") };
  if (kind === "bat") return { ...t, y: random() * h * 0.7, size: Math.max(0.6, s) * (0.45 + random() * 0.6), vx: (random() < 0.5 ? -1 : 1) * (26 + random() * 34), colour: "dark" };
  if (kind === "butterfly")
    return { ...t, y: h * (0.3 + random() * 0.6), size: Math.max(0.7, s) * (0.6 + random() * 0.4), vx: (random() < 0.5 ? -1 : 1) * (14 + random() * 14), colour: any("b", "o", "r") };
  return { ...t, y: h * (0.12 + random() * 0.4), size: Math.max(0.55, s) * (0.7 + random() * 0.6), colour: any("r", "g", "b", "m") };
}

/** Everything in a festival's sky. */
export function sky(festival: Festival, box: Box): Thing[] {
  const random = seeded(23);
  return SKY[festival].flatMap(([kind, area, most]) => Array.from({ length: Math.min(most, Math.ceil((box.w * box.h) / area)) }, () => thing(kind, box, random)));
}

/** A burst across the whole window, in front of everything: seconds later it's gone. */
export function gust(festival: Festival, box: Box, random: Random): Thing[] {
  const { w, h } = box;
  const kind: Thing["kind"] = SKY[festival][0][0];
  const count = Math.round(({ bat: 7, rocket: 3, ember: 26, snow: 60, petal: 26, confetti: 60 } as Partial<Record<Thing["kind"], number>>)[kind]! * Math.min(1, 0.25 + w / 1800));
  return Array.from({ length: count }, () => {
    const t = thing(kind, box, random);
    if (kind === "bat") return { ...t, x: -60 - random() * 260, y: h * (0.25 + random() * 0.45), vx: 230 + random() * 90, size: (0.8 + random() * 0.8) * Math.min(1, 0.45 + w / 1800) };
    if (kind === "rocket") return { ...t, x: w * (0.15 + random() * 0.7), y: h * (0.15 + random() * 0.35), size: 1.2, age: -random() * 1.6 };
    if (kind === "confetti") {
      const left = random() < 0.5;
      return { ...t, x: left ? 0 : w, y: h * 0.75, vx: (left ? 1 : -1) * (90 + random() * w * 0.45), vy: -260 - random() * h * 0.45 };
    }
    if (kind === "ember") return { ...t, y: h + random() * h * 0.3, vy: -110 - random() * 130, size: 1.4 + random() * 2 };
    return { ...t, x: -random() * w * 0.8 - 20, y: random() * h * 0.8 - h * 0.15, vx: 230 + random() * 190, vy: 40 + random() * 60 };
  });
}

const within = (v: number, min: number, max: number) => (v < min ? max : v > max ? min : v);

/** Roughly how far a thing reaches from its middle. */
export const reach = (t: Thing) => ({ snow: 1.6, petal: 1, confetti: 1, ember: 3, balloon: 20, bat: 24, butterfly: 14, rocket: 60 })[t.kind] * t.size;

/** Moves a thing on by some seconds. What leaves the sky comes back on the other side; a gust's things don't. */
export function move(t: Thing, { w, h }: Box, time: number, dt: number, loose = false) {
  if (t.kind === "rocket") {
    t.age += dt;
    if (!loose && t.age > 3.4) {
      // The next one, somewhere else.
      t.age = -Math.random() * 2;
      t.x = w * (0.08 + Math.random() * 0.84);
      t.y = h * (0.1 + Math.random() * 0.45);
    }
    return;
  }
  // A big flake falls faster than a small one, so near and far move apart.
  t.y += (t.vy || t.size * 13) * dt;
  t.x += (t.vx + Math.sin(time * 0.9 + t.phase) * (t.kind === "bat" ? 6 : 9)) * dt;
  if (t.kind === "bat" || t.kind === "butterfly") t.y += Math.sin(time * 1.7 + t.phase) * 20 * dt;
  if (loose) {
    if (t.kind === "confetti") {
      t.vy = Math.min(120, t.vy + 340 * dt);
      t.vx *= 1 - 0.9 * dt;
    }
    return;
  }
  const edge = 40;
  t.x = within(t.x, -edge, w + edge);
  t.y = within(t.y, -edge, h + edge);
}

export function draw(c: Ctx, t: Thing, p: Colours, time: number) {
  const alpha = c.globalAlpha;
  c.fillStyle = p[t.colour];
  c.strokeStyle = p[t.colour];
  c.save();
  c.translate(t.x, t.y);
  if (t.kind === "snow") {
    c.globalAlpha = alpha * Math.min(1, 0.45 + t.size / 7);
    if (t.size < 2.7) disc(c, 0, 0, t.size * 0.75);
    else {
      // The nearest flakes are stitched: three crossed threads.
      c.rotate(t.phase + time * 0.25);
      c.lineWidth = 1.2;
      c.lineCap = "round";
      c.beginPath();
      for (let i = 0; i < 3; i++) {
        const [x, y] = [Math.cos((i * Math.PI) / 3) * t.size * 1.5, Math.sin((i * Math.PI) / 3) * t.size * 1.5];
        c.moveTo(-x, -y);
        c.lineTo(x, y);
      }
      c.stroke();
    }
  } else if (t.kind === "petal") {
    c.rotate(t.phase + time * 0.7);
    c.scale(1, 0.45 + 0.4 * Math.abs(Math.sin(time + t.phase)));
    c.globalAlpha = alpha * 0.8;
    c.beginPath();
    c.moveTo(-t.size, 0);
    c.quadraticCurveTo(0, -t.size, t.size, -t.size * 0.2);
    c.lineTo(t.size * 0.7, 0);
    c.lineTo(t.size, t.size * 0.2);
    c.quadraticCurveTo(0, t.size, -t.size, 0);
    c.fill();
  } else if (t.kind === "confetti") {
    c.rotate(t.phase + time * 0.8);
    c.scale(1, Math.cos(time * 3 + t.phase));
    c.fillRect(-t.size, -t.size * 0.6, t.size * 2, t.size * 1.2);
  } else if (t.kind === "ember") {
    const lit = 0.5 + 0.5 * Math.sin(time * 2.2 + t.phase);
    c.globalAlpha = alpha * (0.35 + 0.65 * lit);
    glow(c, 0, 0, t.size * 4, p[t.colour], 0.14);
    disc(c, 0, 0, t.size);
  } else if (t.kind === "balloon") {
    // A paper balloon with a small fire under it.
    const k = t.size;
    c.rotate(Math.sin(time * 0.7 + t.phase) * 0.07);
    glow(c, 0, 0, 26 * k, p.g, 0.08);
    c.fillStyle = p[t.colour];
    poly(c, [0, -20 * k], [13 * k, -5 * k], [5 * k, 14 * k], [-5 * k, 14 * k], [-13 * k, -5 * k]);
    c.fillStyle = p.g;
    poly(c, [0, -20 * k], [4.5 * k, -5 * k], [1.8 * k, 14 * k], [-1.8 * k, 14 * k], [-4.5 * k, -5 * k]);
    disc(c, 0, 17 * k, (1.8 + 0.5 * Math.sin(time * 9 + t.phase)) * k);
  } else if (t.kind === "bat") {
    const f = Math.sin(time * 9 + t.phase * 3);
    c.scale(t.size, t.size);
    c.rotate(Math.sign(t.vx) * 0.08);
    c.beginPath();
    for (const side of [1, -1]) {
      c.moveTo(0, -5);
      c.lineTo(side * 3, -9);
      c.lineTo(side * 4, -4);
      c.quadraticCurveTo(side * 12, -8 - 6 * f, side * 27, -5 - 13 * f);
      c.quadraticCurveTo(side * 23, 1 - 6 * f, side * 22, 5 - 8 * f);
      c.quadraticCurveTo(side * 17, -1 - 4 * f, side * 13, 6 - 4 * f);
      c.quadraticCurveTo(side * 9, 1, side * 5, 7);
      c.lineTo(0, 11);
    }
    c.fill();
  } else if (t.kind === "butterfly") {
    const open = 0.3 + 0.7 * Math.abs(Math.sin(time * 5 + t.phase));
    c.rotate(Math.sign(t.vx) * 0.35);
    c.scale(t.size, t.size);
    for (const side of [1, -1]) {
      c.beginPath();
      c.ellipse(side * 7 * open, -4, 7 * open, 8, side * 0.5, 0, TAU);
      c.ellipse(side * 5 * open, 6, 5 * open, 6, side * -0.4, 0, TAU);
      c.fill();
    }
    c.fillStyle = p.dark;
    c.fillRect(-1, -7, 2, 16);
  } else if (t.age > 0 && t.age < 2.2) {
    // A firework: threads that run out from the middle, then fade.
    const r = 78 * t.size * (1 - (1 - Math.min(1, t.age / 0.9)) ** 3);
    c.globalAlpha = alpha * Math.max(0, 1 - Math.max(0, t.age - 0.6) / 1.6);
    c.translate(0, t.age * t.age * 5);
    c.lineWidth = 1.7;
    c.lineCap = "round";
    for (const [rays, reach, colour] of [
      [14, 1, p[t.colour]],
      [9, 0.55, p.g],
    ] as const) {
      c.strokeStyle = colour;
      c.fillStyle = colour;
      c.beginPath();
      for (let i = 0; i < rays; i++) {
        const a = (i / rays) * TAU + t.phase;
        c.moveTo(Math.cos(a) * r * reach * 0.55, Math.sin(a) * r * reach * 0.55);
        c.lineTo(Math.cos(a) * r * reach * 0.86, Math.sin(a) * r * reach * 0.86);
      }
      c.stroke();
      for (let i = 0; i < rays; i++) disc(c, Math.cos((i / rays) * TAU + t.phase) * r * reach, Math.sin((i / rays) * TAU + t.phase) * r * reach, 1.8);
    }
  }
  c.restore();
}
