/**
 * Makes the sounds that are Weaver's own: pure arithmetic, no recording by anyone. Run it to get them again:
 *   npx tsx scripts/make-sounds.ts <folder>
 * It writes WAV files; src/assets/sounds has them as MP3 (ffmpeg -i x.wav -c:a libmp3lame -b:a 48k x.mp3).
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const RATE = 32000;
/** The same numbers every time (mulberry32), so the same sound comes out. */
function dice(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Echoes of a stone room: delays that feed back on themselves, duller each time round. */
function echoes(dry: Float64Array, back: number, wet: number): Float64Array {
  const out = Float64Array.from(dry);
  for (const ms of [71, 89, 113, 137, 167, 199]) {
    const line = new Float64Array(Math.round((ms / 1000) * RATE));
    let dull = 0;
    for (let i = 0, at = 0; i < dry.length; i++, at = (at + 1) % line.length) {
      dull += 0.45 * (line[at] - dull);
      out[i] += (line[at] * wet) / 6;
      line[at] = dry[i] + dull * back;
    }
  }
  return out;
}

/** Drops falling into still water: each is a small bubble ringing, its note rising as it closes. */
function drips(seconds: number): Float64Array {
  const random = dice(7);
  const out = new Float64Array(seconds * RATE);
  for (let at = 0.2; at < seconds - 0.5; at += 0.25 + 1.5 * random() ** 2) {
    const note = 700 + 1500 * random();
    const loud = 0.25 + 0.75 * random() ** 2;
    const fall = 25 + 35 * random();
    let phase = 0;
    for (let i = 0, n = Math.round(at * RATE); i < 0.3 * RATE && n + i < out.length; i++) {
      const t = i / RATE;
      phase += (2 * Math.PI * note * (1 + 2.2 * t)) / RATE;
      out[n + i] += loud * Math.min(1, t / 0.0015) * Math.exp(-fall * t) * Math.sin(phase);
    }
  }
  return echoes(out, 0.8, 0.9);
}

/** The hollow air of deep passages: noise through slow, low resonances that swell and sink. */
function deep(seconds: number): Float64Array {
  const random = dice(23);
  const out = new Float64Array(seconds * RATE);
  for (const [note, loud, sway] of [
    [48, 1, 0.07],
    [73, 0.8, 0.11],
    [110, 0.45, 0.05],
    [196, 0.2, 0.13],
    [311, 0.08, 0.09],
  ]) {
    const r = 0.9993;
    let a = 0;
    let b = 0;
    const shift = random() * 7;
    for (let i = 0; i < out.length; i++) {
      const t = i / RATE;
      const w = (2 * Math.PI * note * (1 + 0.03 * Math.sin(2 * Math.PI * sway * 0.7 * t + shift))) / RATE;
      const now = random() * 2 - 1 + 2 * r * Math.cos(w) * a - r * r * b;
      b = a;
      a = now;
      out[i] += now * Math.sin(w) * loud * (0.6 + 0.4 * Math.sin(2 * Math.PI * sway * t + shift));
    }
  }
  return echoes(out, 0.7, 0.6);
}

/** A doorway to elsewhere: a low chord whose voices drift against each other, with a swirl of air. */
function portal(seconds: number): Float64Array {
  const random = dice(41);
  const out = new Float64Array(seconds * RATE);
  let low = 0;
  let high = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    let x = 0;
    for (const [note, loud] of [
      [55, 1],
      [82.4, 0.8],
      [110.3, 0.7],
      [164.8, 0.45],
      [220.7, 0.3],
      [330.2, 0.15],
    ])
      x += loud * Math.sin(2 * Math.PI * note * t + 2.5 * Math.sin(2 * Math.PI * (0.11 + note / 2000) * t)) * (0.65 + 0.35 * Math.sin(2 * Math.PI * (0.5 + note / 300) * t));
    const swirl = 0.5 + 0.5 * Math.sin(2 * Math.PI * 0.4 * t);
    low += (0.03 + 0.12 * swirl) * (random() * 2 - 1 - low);
    high += 0.02 * (low - high);
    out[i] = 0.22 * x + (low - high) * (0.4 + 0.8 * swirl);
  }
  return echoes(out, 0.7, 0.5);
}

/** Sparks of magic: tiny bells, high and at random, in a scale without wrong notes. */
function sparkles(seconds: number): Float64Array {
  const random = dice(5);
  const out = new Float64Array(seconds * RATE);
  const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  for (let at = 0.1; at < seconds - 1; at += 0.06 + 0.5 * random() ** 2) {
    const note = 1046.5 * 2 ** (scale[Math.floor(random() * scale.length)] / 12);
    const loud = 0.15 + 0.85 * random() ** 2;
    for (let i = 0, n = Math.round(at * RATE); i < 1.2 * RATE && n + i < out.length; i++) {
      const t = i / RATE;
      out[n + i] += loud * Math.min(1, t / 0.002) * (Math.exp(-5 * t) * Math.sin(2 * Math.PI * note * t) + 0.35 * Math.exp(-11 * t) * Math.sin(2 * Math.PI * note * 2.76 * t));
    }
  }
  return echoes(out, 0.75, 0.8);
}

/** A heart, twelve beats that repeat exactly: two soft thuds each. */
function heart(): Float64Array {
  const beat = 0.9;
  const out = new Float64Array(Math.round(12 * beat * RATE));
  for (let k = 0; k < 12; k++)
    for (const [late, loud, note] of [
      [0.05, 1, 62],
      [0.33, 0.7, 78],
    ])
      for (let i = 0, n = Math.round((k * beat + late) * RATE); i < 0.25 * RATE && n + i < out.length; i++) {
        const t = i / RATE;
        out[n + i] += loud * Math.min(1, t / 0.006) * Math.exp(-22 * t) * Math.sin(2 * Math.PI * note * t * (1 - 0.6 * t) + 0.8 * Math.sin(2 * Math.PI * note * 2 * t));
      }
  return out;
}

function wav(x: Float64Array): Buffer {
  const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const b = Buffer.alloc(44 + x.length * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + x.length * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => b.writeInt16LE(Math.round((v / peak) * 0.7 * 32767), 44 + i * 2));
  return b;
}

const folder = process.argv[2];
if (!folder) throw new Error("Where to? npx tsx scripts/make-sounds.ts <folder>");
writeFileSync(join(folder, "drip.wav"), wav(drips(24)));
writeFileSync(join(folder, "dungeon.wav"), wav(deep(30)));
writeFileSync(join(folder, "portal.wav"), wav(portal(28)));
writeFileSync(join(folder, "sparkles.wav"), wav(sparkles(24)));
writeFileSync(join(folder, "heart.wav"), wav(heart()));
