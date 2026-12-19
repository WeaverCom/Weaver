import { describe, expect, it } from "vitest";
import { memoryStore, syncWith } from "./sync";
import { readVault, sealedStore, sealFolder, writeVault } from "./sealedSync";
import { makeVault, newDataKey } from "./vault";
import { newCharacter } from "./character";

describe("a password protected sync folder", () => {
  it("seals what's there, keeps nothing readable, and syncs through the seal", async () => {
    const c = newCharacter("Aria");
    const folder = memoryStore({ [`characters/${c.id}.json`]: JSON.stringify(c), "deleted.json": "{}" });
    const key = await newDataKey();
    expect(await sealFolder(folder, key)).toBe(2);
    await writeVault(folder, await makeVault(key, "folder pass", { name: "argon2id", m: 8192, t: 1, p: 1 }));
    expect(Object.values(folder.files).join()).not.toContain("Aria");
    expect(await readVault(folder)).toMatchObject({ format: "weaver-vault" });

    const r = await syncWith(sealedStore(folder, key), { characters: [], campaigns: [], tombstones: {} });
    expect(r.save.characters.map((x) => x.name)).toEqual(["Aria"]);
  });

  it("ignores files dropped in unsealed, and files sealed with another key", async () => {
    const key = await newDataKey();
    const planted = newCharacter("Planted");
    const folder = memoryStore({ [`characters/${planted.id}.json`]: JSON.stringify(planted) });
    const other = newCharacter("Other key");
    await sealedStore(folder, await newDataKey()).write(`characters/${other.id}.json`, JSON.stringify(other));
    const r = await syncWith(sealedStore(folder, key), { characters: [], campaigns: [], tombstones: {} });
    expect(r.save.characters).toEqual([]);
  });

  it("a damaged vault is told apart from none", async () => {
    expect(await readVault(memoryStore())).toBeUndefined();
    expect(await readVault(memoryStore({ "vault.json": "{nope" }))).toBe("damaged");
  });
});
