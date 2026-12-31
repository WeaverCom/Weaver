import { describe, expect, it } from "vitest";
import { etc, keygenAsync, signAsync } from "@noble/ed25519";
import example from "../../examples/packs/college-of-embers/pack.json";
import { listingOf } from "./listing";
import { availableUpdates, downloadPack, gatherNeeds, loadRegistry, type LoadedRegistry, type Owned, RegistryEntry, RegistryFetchError, sha256Hex, verifySignature } from "./registryClient";

const packBytes = new TextEncoder().encode(JSON.stringify(example));
const fakeFetch = (files: Record<string, Uint8Array | string>) => async (url: string) => {
  const body = files[url];
  if (body === undefined) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0), text: async () => "" };
  const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
  return { ok: true, status: 200, arrayBuffer: async () => bytes.slice().buffer, text: async () => new TextDecoder().decode(bytes) };
};

async function setup(sign = false) {
  const sha256 = await sha256Hex(packBytes);
  const keys = await keygenAsync();
  const signature = sign ? etc.bytesToHex(await signAsync(new TextEncoder().encode(sha256), keys.secretKey)) : undefined;
  const entry = {
    id: "college-of-embers",
    name: "College of Embers",
    version: example.manifest.version,
    url: "https://hub.test/embers.json",
    sha256,
    license: "CC-BY-4.0",
    ...(signature ? { signature, keyId: "test" } : {}),
  };
  const index = JSON.stringify({ format: "weaver.registry", version: 1, name: "Test Hub", packs: [entry, { id: "Bad Id" }] });
  const trusted = [{ id: "test", name: "Test maintainers", publicKey: etc.bytesToHex(keys.publicKey) }];
  return { entry, index, trusted };
}

describe("registry client", () => {
  it("loads an index and skips invalid entries", async () => {
    const { index } = await setup();
    const reg = await loadRegistry("https://hub.test/index.json", fakeFetch({ "https://hub.test/index.json": index }));
    expect(reg).toMatchObject({ name: "Test Hub", skipped: 1 });
    expect(reg.packs[0].id).toBe("college-of-embers");
    await expect(loadRegistry("https://hub.test/x", fakeFetch({}))).rejects.toThrow(RegistryFetchError);
    await expect(loadRegistry("https://hub.test/x", fakeFetch({ "https://hub.test/x": "{}" }))).rejects.toThrow(/isn't a Weaver registry/);
  });
  it("installs after checking the hash; refuses tampered files", async () => {
    const { entry } = await setup();
    const ok = await downloadPack({ ...entry, ruleset: "5e-2024", authors: [], description: "", dependencies: {} }, fakeFetch({ [entry.url]: packBytes }), []);
    expect(ok.pack.manifest.id).toBe("college-of-embers");
    expect(ok.verifiedBy).toBeUndefined();
    const tampered = new TextEncoder().encode(JSON.stringify({ ...example, manifest: { ...example.manifest, description: "evil" } }));
    await expect(downloadPack({ ...entry, ruleset: "5e-2024", authors: [], description: "", dependencies: {} }, fakeFetch({ [entry.url]: tampered }), [])).rejects.toThrow(
      /doesn't match the registry's SHA-256/,
    );
  });
  it("marks signed packs as official only with a trusted key", async () => {
    const { entry, trusted } = await setup(true);
    const full = { ...entry, ruleset: "5e-2024" as const, authors: [], description: "", dependencies: {} };
    expect(await verifySignature(full, trusted)).toBe("Test maintainers");
    expect((await downloadPack(full, fakeFetch({ [entry.url]: packBytes }), trusted)).verifiedBy).toBe("Test maintainers");
    const other = await keygenAsync();
    await expect(downloadPack(full, fakeFetch({ [entry.url]: packBytes }), [{ id: "test", name: "x", publicKey: etc.bytesToHex(other.publicKey) }])).rejects.toThrow(/signature doesn't match/);
  });
  it("finds updates", () => {
    const reg = { url: "u", name: "Hub", skipped: 0, packs: [{ id: "a", version: "1.2.0" } as never, { id: "b", version: "1.0.0" } as never] };
    expect(
      availableUpdates(
        [
          { id: "a", version: "1.1.9" },
          { id: "b", version: "1.0.0" },
        ],
        [reg],
      ).map((u) => u.entry.id),
    ).toEqual(["a"]);
  });
});

describe("what a list says about a campaign", () => {
  it("comes from the pack, and is read back the same", () => {
    const raw = {
      manifest: { ...example.manifest, id: "the-well", dependencies: { "srd-5-2": "0.1.0" } },
      content: [{ kind: "adventure", levels: { min: 1, max: 3 }, sessions: 2, language: "pt", campaign: { party: [{}, {}] } }],
    };
    const entry = RegistryEntry.parse(JSON.parse(JSON.stringify(listingOf(raw, "https://hub.test/well.json", "a".repeat(64)))));
    expect(entry).toMatchObject({ id: "the-well", dependencies: { "srd-5-2": "0.1.0" }, adventure: { levels: { min: 1, max: 3 }, sessions: 2, language: "pt", heroes: 2 } });
    expect(RegistryEntry.parse(listingOf(example, "https://hub.test/x.json", "a".repeat(64))).adventure).toBeUndefined();
  });
});

describe("the packs a campaign needs", () => {
  /** A list of packs written as "id version": what each needs. */
  const hub = (url: string, packs: Record<string, Record<string, string>>): LoadedRegistry => ({
    url,
    name: url,
    skipped: 0,
    packs: Object.entries(packs).map(([key, dependencies]) => {
      const [id, version] = key.split(" ");
      return RegistryEntry.parse({ id, name: id, version, url: `https://${url}/${id}-${version}.json`, sha256: "a".repeat(64), license: "CC0-1.0", dependencies });
    }),
  });
  const download = async (e: RegistryEntry) =>
    ({ pack: { manifest: { id: e.id, version: e.version, dependencies: e.dependencies }, content: [] }, sha256: e.sha256, assets: {}, findings: [] }) as never;
  const own = (id: string, version: string, more: Partial<Owned> = {}): Owned => ({ id, version, enabled: true, replaceable: true, dependencies: {}, ...more });
  const plan = async (needs: Record<string, string>, owned: Owned[], lists: LoadedRegistry[], from?: string) => {
    const r = await gatherNeeds(needs, owned, lists, download, from);
    return { add: r.add.map((x) => `${x.result.pack.manifest.id} ${x.result.pack.manifest.version} ${x.list.url}`).sort(), turnOn: r.turnOn, missing: r.missing };
  };

  it("are found with what they need in turn, once each, even in a circle", async () => {
    const lists = [hub("a", { "x 1.0.0": { y: "1.0.0" }, "y 1.0.0": { x: "1.0.0" }, "y 1.2.0": { x: "1.0.0" } })];
    expect(await plan({ x: "1.0.0", y: "1.0.0" }, [], lists)).toEqual({ add: ["x 1.0.0 a", "y 1.2.0 a"], turnOn: [], missing: [] });
  });
  it("aren't fetched again when they're here, only turned on, with what they build on", async () => {
    const owned = [own("x", "1.0.0", { enabled: false, dependencies: { y: "1.0.0" } }), own("y", "1.0.0", { enabled: false }), own("z", "2.0.0")];
    expect(await plan({ x: "1.0.0", z: "1.0.0" }, owned, [])).toEqual({ add: [], turnOn: ["x", "y"], missing: [] });
  });
  it("replace an old version, but never the user's own pack or one of Weaver's", async () => {
    const lists = [hub("a", { "x 2.0.0": {} })];
    expect((await plan({ x: "2.0.0" }, [own("x", "1.0.0")], lists)).add).toEqual(["x 2.0.0 a"]);
    expect(await plan({ x: "2.0.0" }, [own("x", "1.0.0", { replaceable: false })], lists)).toMatchObject({ add: [], missing: ["x"] });
  });
  it("say what no list has, or only in an older version", async () => {
    expect((await plan({ x: "2.0.0", gone: "1.0.0" }, [], [hub("a", { "x 1.0.0": {} })])).missing).toEqual(["x", "gone"]);
  });
  it("come from the campaign's own list first", async () => {
    const lists = [hub("a", { "x 9.0.0": {} }), hub("b", { "x 1.0.0": { y: "1.0.0" }, "y 1.0.0": {} }), hub("c", { "y 5.0.0": {} })];
    expect((await plan({ x: "1.0.0" }, [], lists, "b")).add).toEqual(["x 1.0.0 b", "y 1.0.0 b"]);
  });
  it("stop somewhere, whatever a list says", async () => {
    const endless = hub("a", Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`p${i} 1.0.0`, { [`p${i + 1}`]: "1.0.0" }])));
    await expect(plan({ p0: "1.0.0" }, [], [endless])).rejects.toThrow(/too many/);
  });
});
