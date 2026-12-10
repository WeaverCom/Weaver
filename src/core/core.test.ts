import { describe, expect, it } from "vitest";
import { zipSync, strToU8 } from "fflate";
import srd from "../../packs/srd-5-2/pack.json";
import embers from "../../examples/packs/college-of-embers/pack.json";
import { Pack } from "./schema";
import { ContentRegistry, RegistryError } from "./registry";
import { chooseSubclass, levelUp, newCharacter, pendingChoices, proficiencyBonus } from "./character";
import { importPack, PackImportError } from "./importPack";
import { assistantTools } from "../agent/tools";

const srdPack = Pack.parse(srd);
const embersPack = Pack.parse(embers);

describe("packs", () => {
  it("bundled and example packs validate", () => {
    expect(srdPack.manifest.id).toBe("srd-5-2");
    expect(embersPack.manifest.dependencies).toEqual({ "srd-5-2": "0.1.0" });
  });

  it("rejects a pack whose dependency is missing", () => {
    expect(() => ContentRegistry.from([embersPack])).toThrow(RegistryError);
  });

  it("merges subclasses across packs", () => {
    const reg = ContentRegistry.from([embersPack, srdPack]);
    expect(
      reg
        .subclassesOf("srd-5-2:bard")
        .map((s) => s.ref)
        .sort(),
    ).toEqual(["college-of-embers:college-of-embers", "srd-5-2:college-of-lore"]);
  });
});

describe("character rules", () => {
  const reg = ContentRegistry.from([srdPack, embersPack]);

  it("asks for a subclass at the class's subclass level", () => {
    let c = newCharacter("Lyra");
    for (let i = 0; i < 3; i++) c = levelUp(c, "srd-5-2:bard");
    const sub = pendingChoices(c, reg).find((p) => p.type === "subclass");
    expect(sub && sub.type === "subclass" && sub.options.length).toBe(2);
    c = chooseSubclass(c, "srd-5-2:bard", "srd-5-2:college-of-lore", reg);
    expect(pendingChoices(c, reg).some((p) => p.type === "subclass")).toBe(false);
  });

  it("rejects a subclass from another class", () => {
    const c = levelUp(newCharacter("x"), "srd-5-2:fighter");
    expect(() => chooseSubclass(c, "srd-5-2:fighter", "srd-5-2:college-of-lore", reg)).toThrow();
  });

  it("proficiency bonus by level", () => {
    expect([1, 4, 5, 9, 13, 17, 20].map(proficiencyBonus)).toEqual([2, 2, 3, 4, 5, 6, 6]);
  });

  it("assistant tools return grounded JSON", () => {
    const c = levelUp(levelUp(levelUp(newCharacter("Lyra"), "srd-5-2:bard"), "srd-5-2:bard"), "srd-5-2:bard");
    const ctx = { getCharacter: () => c, registry: reg };
    const byName = Object.fromEntries(assistantTools.map((t) => [t.name, t]));
    const subs = JSON.parse(byName.list_subclasses.run({ classRef: "srd-5-2:bard" } as never, ctx));
    expect(subs).toHaveLength(2);
    expect(JSON.parse(byName.get_content.run({ ref: "nope:nope" } as never, ctx)).error).toBeTruthy();
  });
});

/** A 1x1 PNG. */
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
/** The core pack under another id: a downloaded pack may not take an official id. */
const community = { ...srd, manifest: { ...srd.manifest, id: "test-pack" } };

describe("safe import", () => {
  const json = strToU8(JSON.stringify(community));

  it("imports a json pack and hashes it", async () => {
    const r = await importPack(json, "srd.json");
    expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("imports a zip with pack.json and images", async () => {
    const zip = zipSync({ "pack.json": json, "art/bard.png": PNG });
    const r = await importPack(zip, "srd.zip");
    expect(Object.keys(r.assets)).toEqual(["art/bard.png"]);
  });

  it("rejects scripts and path traversal in zips", async () => {
    await expect(importPack(zipSync({ "pack.json": json, "evil.js": strToU8("x") }), "a.zip")).rejects.toThrow(PackImportError);
    await expect(importPack(zipSync({ "pack.json": json, "../x.png": new Uint8Array([1]) }), "a.zip")).rejects.toThrow(PackImportError);
  });

  it("rejects invalid schema", async () => {
    await expect(importPack(strToU8(JSON.stringify({ manifest: {}, content: [] })), "a.json")).rejects.toThrow(/schema/);
  });
});

describe("pluggable unzip", () => {
  it("uses the given unzip (desktop: Rust) and still validates the pack", async () => {
    const json = strToU8(JSON.stringify(community));
    const r = await importPack(new Uint8Array([1, 2, 3]), "x.zip", { unzip: async () => ({ "pack.json": json }) });
    expect(r.pack.manifest.id).toBe("test-pack");
    await expect(
      importPack(new Uint8Array([1]), "x.zip", {
        unzip: async () => {
          throw new Error("zip is too large when unpacked");
        },
      }),
    ).rejects.toThrow(/too large/);
    await expect(importPack(new Uint8Array([1]), "x.zip", { unzip: async () => ({ "pack.json": strToU8("{}") }) })).rejects.toThrow(/schema/);
  });
});
