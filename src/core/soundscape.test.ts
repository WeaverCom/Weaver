import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AMOUNTS,
  CREDITS,
  GROUPS,
  LICENSES,
  newSoundBox,
  nextEvent,
  PRESETS,
  SOUNDS,
  SoundBox,
  scenesToKeep,
  sceneFrom,
  setAllBack,
  setBack,
  soundOf,
  TRACKS,
  voiceGain,
  voices,
  withoutFile,
} from "./soundscape";

const assets = join(import.meta.dirname, "../assets");

describe("the sounds Weaver comes with", () => {
  const used = [...Object.values(SOUNDS).flatMap((s) => s.files.map((f) => ["sounds", f])), ...Object.keys(TRACKS).map((f) => ["music", f])];
  it("have their files, and no file is left over", () => {
    for (const [dir, f] of used) expect(existsSync(join(assets, dir, `${f}.mp3`)), f).toBe(true);
    expect([...readdirSync(join(assets, "sounds")), ...readdirSync(join(assets, "music"))].sort()).toEqual(used.map(([, f]) => `${f}.mp3`).sort());
  });
  it("credit who made every one, in the app and in the notices", () => {
    expect(CREDITS.flatMap((c) => c.used).sort()).toEqual(used.map(([, f]) => f).sort());
    const notices = readFileSync(join(import.meta.dirname, "../../THIRD_PARTY_NOTICES.md"), "utf8");
    for (const c of CREDITS) for (const text of [c.title, c.by, c.url, LICENSES[c.license] ?? c.license]) expect(notices).toContain(text);
  });
  it("make up the scenes to start with", () => {
    for (const p of PRESETS) {
      for (const l of p.layers) expect(SOUNDS[l.sound], l.sound).toBeDefined();
      for (const m of p.music ?? []) expect(TRACKS[m], m).toBeDefined();
    }
    // Every sound is in a kind that can be chosen, and a scene can hold them all.
    for (const d of Object.values(SOUNDS)) expect(GROUPS.map(([g]) => g)).toContain(d.group);
    const box = newSoundBox();
    box.scenes[0].layers = Object.keys(SOUNDS).map((sound) => ({ sound, amount: 2, volume: 60 }));
    expect(SoundBox.parse(JSON.parse(JSON.stringify(box)))).toEqual(box);
  });
});

describe("amounts", () => {
  it("bring more, and louder, but not many times louder", () => {
    for (const a of AMOUNTS.slice(1)) {
      const less = AMOUNTS[AMOUNTS.indexOf(a) - 1];
      expect(voices(a)).toBeGreaterThan(voices(less));
      // Takes that differ add up by their power.
      expect(voiceGain(a) * Math.sqrt(voices(a))).toBeGreaterThan(voiceGain(less) * Math.sqrt(voices(less)));
    }
    for (const s of Object.values(SOUNDS)) if (s.kind === "event") expect([...s.every!].sort((a, b) => b - a)).toEqual(s.every);
  });
  it("space events at random around their average", () => {
    const n = 1000;
    const all = Array.from({ length: n }, (_, i) => nextEvent(10, (i + 0.5) / n));
    expect(all.reduce((a, b) => a + b) / n).toBeCloseTo(10, 0);
    expect(Math.min(...all)).toBeGreaterThan(3);
    expect(nextEvent(10, 1)).toBeLessThan(40);
  });
});

describe("the person's own files", () => {
  const files = [
    { id: "a", name: "Bell", use: "sound" as const, seconds: 2 },
    { id: "b", name: "Harbour", use: "sound" as const, seconds: 40 },
  ];
  it("come now and then when short, and go on when long", () => {
    expect(soundOf("file:a", files)?.kind).toBe("event");
    expect(soundOf("file:b", files)?.kind).toBe("bed");
    expect(soundOf("file:gone", files)).toBeUndefined();
    expect(soundOf("constructor", files)).toBeUndefined();
  });
  it("leave the scenes when deleted, and stay out of backups", () => {
    const box = newSoundBox();
    const mixed = { ...box, files, scenes: [{ ...box.scenes[0], layers: [{ sound: "file:a", amount: 2 as const, volume: 50 }, ...box.scenes[0].layers], music: ["file:b", "inn"] }] };
    expect(withoutFile(mixed, "a").scenes[0]).toEqual({ ...mixed.scenes[0], layers: box.scenes[0].layers });
    expect(JSON.stringify(scenesToKeep(mixed))).not.toContain("file:");
  });
});

describe("setting scenes back", () => {
  const box = newSoundBox();
  const [tavern, market] = box.scenes;
  const quiet = { ...tavern, layers: [], music: [], musicVolume: 5 };
  it("restores one scene and keeps the name it was given", () => {
    expect(setBack(quiet)).toEqual(tavern);
    expect(setBack({ ...quiet, name: "The Red Fox" })).toEqual({ ...tavern, name: "The Red Fox" });
    const own = { ...sceneFrom(undefined, "own"), layers: tavern.layers };
    expect(setBack(own)).toBe(own);
  });
  it("restores all of Weaver's, deleted ones too, and leaves the person's own alone", () => {
    const own = { ...sceneFrom(undefined, "own"), layers: market.layers };
    const named = { ...quiet, name: "The Red Fox" };
    const village = sceneFrom("village", "v");
    const after = setAllBack({ ...box, volume: 30, scenes: [own, named, { ...village, layers: [] }, { ...box.scenes[2], layers: [] }] });
    expect(after.scenes.map((s) => s.preset)).toEqual([...box.scenes.map((s) => s.preset), "", "tavern", "village"]);
    expect(after.scenes.slice(1, 7)).toEqual(box.scenes.slice(1));
    expect(after.scenes[0].layers).toEqual(tavern.layers);
    expect(after.scenes.slice(7)).toEqual([own, named, village]);
    expect(new Set(after.scenes.map((s) => s.id)).size).toBe(after.scenes.length);
    expect(after.volume).toBe(30);
    expect(setAllBack(box)).toEqual(box);
  });
});
