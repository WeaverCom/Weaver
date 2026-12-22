import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FRAMES, GENRES } from "../Portrait";

/**
 * Some frames nod to well-known shows and films. They may only use generic genre tropes (red alerts,
 * laser blades, sandworms…), never a work's names, logos or insignia. This list catches the obvious ones.
 */
const THIRD_PARTY =
  /star ?trek|starfleet|enterprise|vulcan|klingon|borg|lcars|tricorder|star ?wars|jedi|sith|lightsaber|tardis|doctor who|dalek|hogwarts|gryffindor|slytherin|horcrux|tolkien|mordor|sauron|hobbit|dune|arrakis|shai-?hulud|matrix|stranger things|upside down|game of thrones|westeros|lannister|walking dead|ghostbusters|marvel|batman|pokemon|pokéball|zelda|triforce|mandalorian|disney|paramount|lucasfilm/i;

describe("portrait frames", () => {
  it("have unique ids, a known genre, and a picture area", () => {
    const ids = FRAMES.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).toBe("");
    const genres = new Set(GENRES.map(([g]) => g));
    for (const f of FRAMES) {
      expect(genres.has(f.genre), f.id).toBe(true);
      if ("path" in f.clip) expect(f.clip.rect[2] * f.clip.rect[3], f.id).toBeGreaterThan(0);
    }
  });
  it("name no shows, films or their makers", () => {
    const dir = join(import.meta.dirname);
    const hits = readdirSync(dir)
      .filter((f) => f.endsWith(".tsx"))
      .flatMap((f) => {
        const text = readFileSync(join(dir, f), "utf8");
        const m = text.match(THIRD_PARTY);
        return m ? [`${f}: ${m[0]}`] : [];
      });
    expect(hits).toEqual([]);
  });
});
