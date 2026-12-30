import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Character, CHARACTER_RECORD } from "./character";
import { Campaign, CAMPAIGN_RECORD } from "./campaign";
import { BACKUP_FILE, parseBackup } from "./backup";
import { CHARACTER_FILE, parseCharacterFile } from "./exchange";
import { CAMPAIGN_FILE, parseCampaignFile } from "./campaign";
import { acceptTransfer, TRANSFER_FILE } from "./handover";
import { parsePackJson } from "./importPack";
import { Pack, PACK_FORMAT } from "./schema";
import { memoryStore, syncWith } from "./sync";
import { defineFormat, isNewer, readAhead, upgrade, versionOf } from "./versions";

/**
 * Sample files from each released Weaver (written by that release's own code: `npm run format-sample`) and in
 * the current formats ("latest-*"). Every one must open in this version with nothing lost.
 */
const DIR = join(import.meta.dirname, "fixtures/formats");
const KINDS = ["backup", "characters", "campaign", "transfer", "pack"] as const;
const sets = [...new Set(readdirSync(DIR).flatMap((f) => f.match(/^(.+)-backup\.json$/)?.[1] ?? []))];
const read = (f: string) => readFileSync(join(DIR, f), "utf8");
const sample = (set: string, kind: (typeof KINDS)[number]) => read(`${set}-${kind}.json`);

/** Everything in `saved` is still in `loaded` (loaded may have more: defaults for fields added since). */
function lost(saved: unknown, loaded: unknown, path = ""): string[] {
  if (saved === null || typeof saved !== "object") return Object.is(saved, loaded) ? [] : [`${path}: ${JSON.stringify(saved)} became ${JSON.stringify(loaded)}`];
  if (loaded === null || typeof loaded !== "object") return [`${path}: missing`];
  if (Array.isArray(saved)) {
    if (!Array.isArray(loaded) || loaded.length !== saved.length) return [`${path}: list changed`];
    return saved.flatMap((x, i) => lost(x, loaded[i], `${path}[${i}]`));
  }
  return Object.entries(saved).flatMap(([k, v]) => {
    const now = (loaded as Record<string, unknown>)[k];
    // A format number the upgrade raised (records inside records, like a campaign's party) is no loss.
    if ((k === "v" || k === "schemaVersion") && typeof v === "number" && typeof now === "number" && now >= v) return [];
    return lost(v, now, `${path}.${k}`);
  });
}
/** A saved record without its format number (which the upgrade sets) and the fields a reader resets on purpose. */
const without = (x: Record<string, unknown>, ...keys: string[]) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== "v" && !keys.includes(k)));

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
  it("says the oldest format that can read a record, and reads a newer one only up to there", () => {
    const shared = defineFormat({
      kind: "shared",
      field: "v",
      oldest: "readableFrom",
      current: 4,
      steps: [
        { to: 2, what: "renamed", up: (r) => r },
        { to: 3, what: "a new list", older: true, up: (r) => r },
        { to: 4, what: "a new field", older: true, up: (r) => r },
      ],
    });
    expect(upgrade(shared, { a: 1 })).toEqual({ a: 1, v: 4, readableFrom: 2 });
    expect(readAhead(shared, { v: 6, readableFrom: 4, b: 1 })).toEqual({ v: 4, readableFrom: 4, b: 1 });
    expect(readAhead(shared, { v: 6, readableFrom: 5 })).toBeUndefined();
    expect(readAhead(shared, { v: 6 })).toBeUndefined();
    expect(readAhead(shared, { v: 4, readableFrom: 2 })).toBeUndefined();
    expect(readAhead(f, { v: 9, readableFrom: 1 })).toBeUndefined();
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
  it("every sample set has every kind of file", () => {
    expect(sets).toContain("latest");
    for (const set of sets) for (const kind of KINDS) expect(() => sample(set, kind), `${set}-${kind}.json`).not.toThrow();
  });

  describe.each(sets)("%s", (set) => {
    it("backup", () => {
      const raw = JSON.parse(sample(set, "backup"));
      const parsed = parseBackup(sample(set, "backup"));
      expect(parsed.skipped).toEqual([]);
      expect(parsed.newer).toEqual([]);
      expect(parsed.characters).toHaveLength(raw.characters.length);
      expect(parsed.campaigns).toHaveLength(raw.campaigns.length);
      parsed.characters.forEach((c, i) => {
        expect(c.v).toBe(CHARACTER_RECORD.current);
        expect(lost(without(raw.characters[i]), c)).toEqual([]);
      });
      parsed.campaigns.forEach((c, i) => {
        expect(c.v).toBe(CAMPAIGN_RECORD.current);
        expect(lost(without(raw.campaigns[i]), c)).toEqual([]);
      });
    });
    it("character file", () => {
      const raw = JSON.parse(sample(set, "characters"));
      const parsed = parseCharacterFile(sample(set, "characters"), []);
      expect(parsed.skipped).toEqual([]);
      expect(parsed.newer).toEqual([]);
      parsed.characters.forEach((c, i) => expect(lost(without(raw.characters[i]), c)).toEqual([]));
    });
    it("campaign file", () => {
      const raw = JSON.parse(sample(set, "campaign"));
      expect(lost(without(raw.campaign), parseCampaignFile(sample(set, "campaign")))).toEqual([]);
    });
    it("transfer file", () => {
      const raw = JSON.parse(sample(set, "transfer"));
      const { campaign } = acceptTransfer(sample(set, "transfer"));
      expect(lost(without(raw.campaign, "role"), campaign)).toEqual([]);
      expect(campaign.party).toHaveLength(raw.campaign.party.length);
    });
    it("pack", () => {
      const raw = JSON.parse(sample(set, "pack"));
      const { pack } = parsePackJson(new TextEncoder().encode(sample(set, "pack")));
      expect(lost(raw, pack)).toEqual([]);
    });
  });

  it("characters saved before format numbers: armor, shield and bonuses move to their current places", () => {
    const c = Character.parse(JSON.parse(read("character-legacy-shapes.json")));
    expect(c.inventory.filter((e) => e.equipped).map((e) => e.ref)).toEqual(expect.arrayContaining(["srd-5-2:item-leather-armor", "srd-5-2:item-shield"]));
    expect(c.custom.modifiers).toEqual(expect.arrayContaining([{ target: "ac", value: 1, note: "Custom bonus" }]));
    expect("bonuses" in c.custom).toBe(false);
  });

  it("a record saved and read again by this version is the same", () => {
    const current = parseBackup(sample("latest", "backup"));
    for (const c of current.characters) expect(Character.parse(JSON.parse(JSON.stringify(c)))).toEqual(c);
    for (const c of current.campaigns) expect(Campaign.parse(JSON.parse(JSON.stringify(c)))).toEqual(c);
    const { pack } = parsePackJson(new TextEncoder().encode(sample("latest", "pack")));
    expect(Pack.parse(JSON.parse(JSON.stringify(pack)))).toEqual(pack);
  });

  it("the latest samples are in the current formats (run `npm run format-sample -- src/core/fixtures/formats/latest`)", () => {
    const backup = JSON.parse(sample("latest", "backup"));
    expect(backup.version).toBe(BACKUP_FILE.current);
    for (const c of backup.characters) expect(c.v).toBe(CHARACTER_RECORD.current);
    for (const c of backup.campaigns) expect(c.v).toBe(CAMPAIGN_RECORD.current);
    expect(JSON.parse(sample("latest", "characters")).version).toBe(CHARACTER_FILE.current);
    const campaign = JSON.parse(sample("latest", "campaign"));
    expect([campaign.version, campaign.campaign.v]).toEqual([CAMPAIGN_FILE.current, CAMPAIGN_RECORD.current]);
    const transfer = JSON.parse(sample("latest", "transfer"));
    expect([transfer.version, transfer.campaign.v]).toEqual([TRANSFER_FILE.current, CAMPAIGN_RECORD.current]);
    expect(JSON.parse(sample("latest", "pack")).manifest.schemaVersion).toBe(PACK_FORMAT.current);
  });
});

describe("records from a newer Weaver", () => {
  const backup = JSON.parse(sample("latest", "backup"));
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
    expect(r.newer).toEqual([{ kind: "character", id: future.id, name: future.name }]);
    expect(r.sent).toBe(0);
    expect(JSON.parse(folder.files[path]).somethingNew).toEqual({ kept: true });
  });

  it("files and packs from a newer Weaver are refused with a clear message", () => {
    const newer = (text: string, set: (x: Record<string, unknown>) => void) => {
      const x = JSON.parse(text);
      set(x);
      return JSON.stringify(x);
    };
    expect(() => parseBackup(newer(sample("latest", "backup"), (x) => (x.version = BACKUP_FILE.current + 1)))).toThrow(/newer version/);
    expect(() =>
      parseCharacterFile(
        newer(sample("latest", "characters"), (x) => (x.version = CHARACTER_FILE.current + 1)),
        [],
      ),
    ).toThrow(/newer version/);
    expect(() => parseCampaignFile(newer(sample("latest", "campaign"), (x) => (x.version = CAMPAIGN_FILE.current + 1)))).toThrow(/newer Weaver/);
    expect(() => parseCampaignFile(newer(sample("latest", "campaign"), (x) => ((x.campaign as { v: number }).v = CAMPAIGN_RECORD.current + 1)))).toThrow(/newer Weaver/);
    expect(() => acceptTransfer(newer(sample("latest", "transfer"), (x) => (x.version = TRANSFER_FILE.current + 1)))).toThrow(/newer Weaver/);
    const pack = newer(sample("latest", "pack"), (x) => ((x.manifest as { schemaVersion: number }).schemaVersion = PACK_FORMAT.current + 1));
    expect(() => parsePackJson(new TextEncoder().encode(pack))).toThrow(/newer version/);
  });
});

describe("packs from before effects could say these numbers (step 4)", () => {
  it("get them from their words, and keep what they already said", () => {
    const pack = Pack.parse({
      manifest: { schemaVersion: 3, id: "embers", name: "Embers", version: "1.0.0", license: "CC0-1.0", ruleset: "5e-2024" },
      content: [
        { kind: "item", id: "ember-band", name: "Ember Band", description: "While wearing this band, your Intelligence is 19 while you wear this band.", itemType: "ring" },
        {
          kind: "subclass",
          id: "ember-blade",
          name: "Ember Blade",
          classRef: "srd-5-2:fighter",
          features: [{ level: 3, name: "Keen", description: "Your weapon attacks score a critical hit on a roll of 19 or 20." }],
        },
      ],
    });
    expect(pack.manifest.schemaVersion).toBe(PACK_FORMAT.current);
    const [item, sub] = pack.content;
    expect(item.kind === "item" && item.modifiers).toEqual([{ target: "score", ability: "int", value: 19, op: "minimum" }]);
    expect(sub.kind === "subclass" && sub.features[0].modifiers).toEqual([{ target: "critical", value: 1 }]);
  });
});
