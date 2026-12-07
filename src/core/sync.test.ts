import { describe, expect, it } from "vitest";
import { newCharacter, type Character } from "./character";
import { newCampaign } from "./campaign";
import { memoryStore, syncWith } from "./sync";

const at = (c: Character, updatedAt: string, name = c.name): Character => ({ ...c, name, updatedAt });

describe("folder sync", () => {
  it("sends local records to an empty folder, then a second device receives them", async () => {
    const store = memoryStore();
    const hero = at(newCharacter("Mira"), "2026-01-01T00:00:00.000Z");
    const camp = newCampaign("Tuesday group", "5e-2024");
    const first = await syncWith(store, { characters: [hero], campaigns: [camp], tombstones: {} });
    expect(first.sent).toBe(2);
    expect(Object.keys(store.files).sort()).toEqual([`campaigns/${camp.id}.json`, `characters/${hero.id}.json`]);

    const second = await syncWith(store, { characters: [], campaigns: [], tombstones: {} });
    expect(second.received).toBe(2);
    expect(second.save.characters[0].name).toBe("Mira");
    expect(second.save.campaigns[0].name).toBe("Tuesday group");
  });

  it("keeps the newest edit on both sides", async () => {
    const store = memoryStore();
    const base = newCharacter("Mira");
    await syncWith(store, { characters: [at(base, "2026-01-02T00:00:00.000Z", "Mira (phone)")], campaigns: [], tombstones: {} });
    const r = await syncWith(store, { characters: [at(base, "2026-01-01T00:00:00.000Z", "Mira (old laptop)")], campaigns: [], tombstones: {} });
    expect(r.save.characters.map((c) => c.name)).toEqual(["Mira (phone)"]);
    const back = await syncWith(store, { characters: [at(base, "2026-01-03T00:00:00.000Z", "Mira (laptop, newer)")], campaigns: [], tombstones: {} });
    expect(back.sent).toBe(1);
    expect(JSON.parse(store.files[`characters/${base.id}.json`]).name).toBe("Mira (laptop, newer)");
  });

  it("spreads deletions and doesn't bring deleted characters back", async () => {
    const store = memoryStore();
    const hero = at(newCharacter("Mira"), "2026-01-01T00:00:00.000Z");
    await syncWith(store, { characters: [hero], campaigns: [], tombstones: {} });
    // Deleted on device A.
    const a = await syncWith(store, { characters: [], campaigns: [], tombstones: { [hero.id]: "2026-01-05T00:00:00.000Z" } });
    expect(store.files[`characters/${hero.id}.json`]).toBeUndefined();
    expect(a.tombstones[hero.id]).toBeDefined();
    // Device B still has the old copy: it's removed there, not re-uploaded.
    const b = await syncWith(store, { characters: [hero], campaigns: [], tombstones: {} });
    expect(b.remove.characters).toEqual([hero.id]);
    expect(store.files[`characters/${hero.id}.json`]).toBeUndefined();
  });

  it("an edit made after the deletion wins", async () => {
    const store = memoryStore({ "deleted.json": JSON.stringify({ x: "2026-01-01T00:00:00.000Z" }) });
    const hero = { ...at(newCharacter("Mira"), "2026-02-01T00:00:00.000Z"), id: "x" };
    const r = await syncWith(store, { characters: [hero], campaigns: [], tombstones: {} });
    expect(r.remove.characters).toEqual([]);
    expect(r.sent).toBe(1);
  });

  it("skips damaged files instead of failing", async () => {
    const store = memoryStore({ "characters/bad.json": "{not json", "characters/odd.json": JSON.stringify({ hello: 1 }) });
    const r = await syncWith(store, { characters: [], campaigns: [], tombstones: {} });
    expect(r.skipped.sort()).toEqual(["characters/bad.json", "characters/odd.json"]);
    expect(store.files["characters/bad.json"]).toBe("{not json");
  });
});
