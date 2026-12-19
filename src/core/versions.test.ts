import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Character, CHARACTER_RECORD } from "./character";
import { Campaign, CAMPAIGN_RECORD } from "./campaign";
import { parseBackup } from "./backup";
import { parseCharacterFile } from "./exchange";
import { memoryStore, syncWith } from "./sync";
import { defineFormat, isNewer, upgrade, versionOf } from "./versions";

/**
 * Saved files from each released Weaver (made by that release's own code) and from the current format. Every
 * one must open in this version with nothing lost. When a format changes, keep the old samples and add one in
 * the new format: the last test asks for it.
 */
const DIR = join(import.meta.dirname, "fixtures/formats");
const samples = readdirSync(DIR).filter((f) => f.endsWith("-backup.json"));
const read = (f: string) => readFileSync(join(DIR, f), "utf8");

/** Everything in `saved` is still in `loaded` (loaded may have more: defaults for fields added since). */
function lost(saved: unknown, loaded: unknown, path = ""): string[] {
  if (saved === null || typeof saved !== "object") return Object.is(saved, loaded) ? [] : [`${path}: ${JSON.stringify(saved)} became ${JSON.stringify(loaded)}`];
  if (loaded === null || typeof loaded !== "object") return [`${path}: missing`];
  if (Array.isArray(saved)) {
    if (!Array.isArray(loaded) || loaded.length !== saved.length) return [`${path}: list changed`];
    return saved.flatMap((x, i) => lost(x, loaded[i], `${path}[${i}]`));
  }
  return Object.entries(saved).flatMap(([k, v]) => lost(v, (loaded as Record<string, unknown>)[k], `${path}.${k}`));
}

describe("format versions", () => {
  const f = defineFormat({
    kind: "thing",
    field: "v",
    current: 3,
    steps: [
      { to: 2, what: "a → b", up: (r) => ({ ...r, b: r.a, a: undefined }) },
      { to: 3, what: "b doubled", up: (r) => ({ ...r, b: Number(r.b) * 2 }) },
    ],
  });
  it("runs each missing step in order, and only those", () => {
    expect(upgrade(f, { a: 2 })).toMatchObject({ b: 4, v: 3 });
    expect(upgrade(f, { v: 2, b: 5 })).toMatchObject({ b: 10, v: 3 });
    expect(upgrade(f, { v: 3, b: 5 })).toEqual({ v: 3, b: 5 });
  });
  it("counts a record without a number as version 1, and leaves a newer one untouched", () => {
    expect(versionOf(f, {})).toBe(1);
    expect(isNewer(f, { v: 4 })).toBe(true);
    expect(upgrade(f, { v: 4, z: 1 })).toEqual({ v: 4, z: 1 });
  });
  it("refuses a format whose steps don't line up with its versions", () => {
    expect(() => defineFormat({ kind: "bad", field: "v", current: 2, steps: [] })).toThrow();
    expect(() => defineFormat({ kind: "bad", field: "v", current: 2, steps: [{ to: 3, what: "", up: (r) => r }] })).toThrow();
  });
});

describe("files saved by every version open in this one", () => {
  it.each(samples)("%s", (file) => {
    const raw = JSON.parse(read(file));
    const parsed = parseBackup(read(file));
    expect(parsed.skipped).toEqual([]);
    expect(parsed.newer).toEqual([]);
    expect(parsed.characters).toHaveLength(raw.characters.length);
    expect(parsed.campaigns).toHaveLength(raw.campaigns.length);
    parsed.characters.forEach((c, i) => {
      expect(c.v).toBe(CHARACTER_RECORD.current);
      const { v: _v, ...saved } = raw.characters[i];
      expect(lost(saved, c)).toEqual([]);
    });
    parsed.campaigns.forEach((c, i) => {
      expect(c.v).toBe(CAMPAIGN_RECORD.current);
      const { v: _v, ...saved } = raw.campaigns[i];
      expect(lost(saved, c)).toEqual([]);
    });
  });

  it("characters saved before format numbers: armor, shield and bonuses move to their current places", () => {
    const c = Character.parse(JSON.parse(read("character-legacy-shapes.json")));
    expect(c.inventory.filter((e) => e.equipped).map((e) => e.ref)).toEqual(expect.arrayContaining(["srd-5-2:item-leather-armor", "srd-5-2:item-shield"]));
    expect(c.custom.modifiers).toEqual(expect.arrayContaining([{ target: "ac", value: 1, note: "Custom bonus" }]));
    expect("bonuses" in c.custom).toBe(false);
  });

  it("a record saved and read again by this version is the same", () => {
    const current = parseBackup(read("character-v3-campaign-v1-backup.json"));
    for (const c of current.characters) expect(Character.parse(JSON.parse(JSON.stringify(c)))).toEqual(c);
    for (const c of current.campaigns) expect(Campaign.parse(JSON.parse(JSON.stringify(c)))).toEqual(c);
  });

  it("there's a sample in the current format of each kind of record", () => {
    const all = samples.map((f) => JSON.parse(read(f)));
    expect(
      all.some((b) => b.characters.some((c: { v?: number }) => c.v === CHARACTER_RECORD.current)),
      `add a backup with characters in format ${CHARACTER_RECORD.current}`,
    ).toBe(true);
    expect(
      all.some((b) => b.campaigns.some((c: { v?: number }) => c.v === CAMPAIGN_RECORD.current)),
      `add a backup with campaigns in format ${CAMPAIGN_RECORD.current}`,
    ).toBe(true);
  });
});

describe("records from a newer Weaver", () => {
  const backup = JSON.parse(read("character-v3-campaign-v1-backup.json"));
  const future = { ...backup.characters[0], v: CHARACTER_RECORD.current + 1, somethingNew: { kept: true } };

  it("aren't read as if they were current", () => {
    expect(Character.safeParse(future).success).toBe(false);
    expect(Campaign.safeParse({ ...backup.campaigns[0], v: CAMPAIGN_RECORD.current + 1 }).success).toBe(false);
  });

  it("are left out of a backup restore and a character file, by name", () => {
    const parsed = parseBackup(JSON.stringify({ ...backup, characters: [future, backup.characters[1]] }));
    expect(parsed.newer).toEqual([future.name]);
    expect(parsed.characters.map((c) => c.name)).toEqual([backup.characters[1].name]);
    expect(() => parseCharacterFile(JSON.stringify({ format: "weaver.characters", version: 1, characters: [future], packs: [] }), [])).toThrow(/newer version/);
  });

  it("are never overwritten in a sync folder, not even by an older copy of the same character", async () => {
    const path = `characters/${future.id}.json`;
    const folder = memoryStore({ [path]: JSON.stringify(future) });
    const older = Character.parse({ ...backup.characters[0], updatedAt: "2099-01-01T00:00:00.000Z" });
    const r = await syncWith(folder, { characters: [older], campaigns: [], tombstones: {} });
    expect(r.newer).toEqual([future.name]);
    expect(r.sent).toBe(0);
    expect(JSON.parse(folder.files[path]).somethingNew).toEqual({ kept: true });
  });
});
