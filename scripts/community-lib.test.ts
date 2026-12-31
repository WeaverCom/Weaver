import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strToU8, zipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { newManifest } from "../src/core/authoring";
import { loadRegistry } from "../src/core/registryClient";
import { Pack } from "../src/core/schema";
import { submissionFile } from "../src/core/shareCampaign";
import { addToList, bundledPacks, checkList, handedIn, writeIndex } from "./community-lib";

const bundled = bundledPacks();
const pack = (id: string, more: Partial<Pack["manifest"]> = {}) =>
  Pack.parse({
    manifest: { ...newManifest(id, id), dependencies: {}, license: "CC0-1.0", authors: ["Ana"], ...more },
    content: [{ kind: "rule", category: "glossary", id: "one", name: "One", description: "A rule." }],
  });
const add = (...packs: Pack[]) => addToList(dir, handedIn(submissionFile(packs), "x.zip"), bundled);

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "weaver-community-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("the community list", () => {
  it("takes what Weaver saves, and Weaver can read the list", async () => {
    await add(pack("caves", { dependencies: { lamps: "1.0.0" } }), pack("lamps", { version: "1.0.0" }));
    expect(await checkList(dir, bundled)).toEqual([]);
    const at = "https://list.test/main/index.json";
    const list = await loadRegistry(at, async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(0), text: async () => readFileSync(join(dir, "index.json"), "utf8") }));
    expect(list.packs.map((p) => p.url)).toEqual([`https://list.test/main/packs/caves/caves-${pack("caves").manifest.version}.json`, "https://list.test/main/packs/lamps/lamps-1.0.0.json"]);
    expect(list.packs[0].dependencies).toEqual({ lamps: "1.0.0" });
  });
  it("keeps only the newest version, and refuses an older or equal one", async () => {
    await add(pack("caves", { version: "1.0.0" }));
    const [next] = await add(pack("caves", { version: "1.1.0", authors: ["Someone else"] }));
    expect(next.before?.manifest.authors).toEqual(["Ana"]);
    expect(readdirSync(join(dir, "packs/caves"))).toEqual(["caves-1.1.0.json"]);
    expect(await add(pack("caves", { version: "1.1.0", authors: ["Someone else"] }))).toEqual([]);
    await expect(add(pack("caves", { version: "1.1.0" }))).rejects.toThrow(/higher version/);
  });
  it("refuses what nobody could use, and changes nothing then", async () => {
    await add(pack("caves"));
    const before = readFileSync(join(dir, "index.json"), "utf8");
    await expect(add(pack("lost", { dependencies: { gone: "1.0.0" } }))).rejects.toThrow(/needs gone/);
    await expect(add(pack("late", { dependencies: { "srd-5-2": "99.0.0" } }))).rejects.toThrow(/needs srd-5-2 99/);
    await expect(add(pack("mine", { license: "Private" }))).rejects.toThrow(/private/);
    await expect(add(pack("vow-and-thread"))).rejects.toThrow(/comes with Weaver/);
    expect(readdirSync(join(dir, "packs"))).toEqual(["caves"]);
    expect(readFileSync(join(dir, "index.json"), "utf8")).toBe(before);
  });
  it("opens no zip with other files or paths in it", () => {
    for (const name of ["../caves/pack.json", "caves/run.sh", "pack.json", "caves/deep/pack.json"]) expect(() => handedIn(zipSync({ [name]: strToU8("{}") }), "x.zip")).toThrow(/unexpected file/);
  });
  it("notices a file changed by hand", async () => {
    await add(pack("caves", { version: "1.0.0" }));
    const file = join(dir, "packs/caves/caves-1.0.0.json");
    writeFileSync(file, readFileSync(file, "utf8").replace("A rule.", "Another rule."));
    expect(await checkList(dir, bundled)).toEqual([expect.stringMatching(/index\.json doesn't match/)]);
    await writeIndex(dir);
    expect(await checkList(dir, bundled)).toEqual([]);
  });
});
