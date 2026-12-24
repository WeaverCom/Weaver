import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { newCharacter } from "./character";
import { newCampaign } from "./campaign";
import { makeBackup, parseBackup, restorePlan } from "./backup";
import { sceneFrom } from "./soundscape";
import { newManifest, template } from "./authoring";
import { Pack } from "./schema";

const core = Pack.parse(srd);
const mine = Pack.parse({ manifest: { ...newManifest("my-pack", "Mine"), description: "x" }, content: [{ ...template("feat", "brave"), description: "Be brave." }] });

describe("backups", () => {
  it("round-trips characters, campaigns and the player's own packs, never the bundled ones", () => {
    const c = newCharacter("Tess", "5e-2024");
    const k = newCampaign("Ashes", "5e-2024");
    const b = makeBackup(
      [c],
      [k],
      [
        { pack: core, enabled: true, source: "bundled" },
        { pack: mine, enabled: false, source: "authored" },
      ],
    );
    expect(b.packs.map((p) => p.pack.manifest.id)).toEqual(["my-pack"]);
    const r = parseBackup(JSON.stringify(b));
    expect(r.characters[0].name).toBe("Tess");
    expect(r.campaigns[0].name).toBe("Ashes");
    expect(r.packs[0]).toMatchObject({ enabled: false, source: "authored" });
    expect(r.skipped).toEqual([]);
  });
  it("carries sound scenes, and leaves out one it can't read", () => {
    const tavern = sceneFrom("tavern", "tavern");
    const b = makeBackup([], [], [], [tavern]);
    expect(parseBackup(JSON.stringify(b)).scenes).toEqual([tavern]);
    const r = parseBackup(JSON.stringify({ ...b, scenes: [tavern, { name: "Broken" }] }));
    expect([r.scenes.length, r.skipped]).toEqual([1, ["Broken"]]);
    expect(parseBackup(JSON.stringify(makeBackup([], [], []))).scenes).toEqual([]);
  });
  it("refuses other files and unsafe content", () => {
    expect(() => parseBackup("{}")).toThrow(/isn't a Weaver backup/);
    expect(() => parseBackup("nope")).toThrow(/valid JSON/);
    const c = { ...newCharacter("X", "5e-2024") };
    c.story.backstory = "<script>alert(1)</script>";
    expect(() => parseBackup(JSON.stringify(makeBackup([c], [], [])))).toThrow(/unsafe/);
    const bad = makeBackup([], [], []);
    expect(() => parseBackup(JSON.stringify({ ...bad, version: 99 }))).toThrow(/newer version/);
  });
  it("skips a damaged part instead of failing the whole restore", () => {
    const b = makeBackup([newCharacter("Ok", "5e-2024")], [], []);
    const r = parseBackup(JSON.stringify({ ...b, characters: [...b.characters, { name: "Broken" }] }));
    expect(r.characters).toHaveLength(1);
    expect(r.skipped).toEqual(["Broken"]);
  });
  it("only replaces things with an older copy on this device", () => {
    const old = { id: "a", updatedAt: "2026-01-01" };
    const fresh = { id: "a", updatedAt: "2026-02-01" };
    expect(restorePlan([fresh], [old])).toEqual([fresh]);
    expect(restorePlan([old], [fresh])).toEqual([]);
    expect(restorePlan([{ id: "b", updatedAt: "x" }], [old])).toHaveLength(1);
  });
});
