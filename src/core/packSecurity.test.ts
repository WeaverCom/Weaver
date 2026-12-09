import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import tiny from "../../examples/packs/tiny-heroes/pack.json";
import { campaignFile, newCampaign, parseCampaignFile } from "./campaign";
import { newCharacter } from "./character";
import { exportCharacters, parseCharacterFile } from "./exchange";
import { importPack, PackImportError } from "./importPack";
import { isSafeImageUrl, scanAsset, scanPack, scanValue, sniffImage } from "./packSecurity";
import { Pack } from "./schema";

const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
const base = { ...srd, manifest: { ...srd.manifest, id: "ok-pack" } };
const withText = (text: string) => ({ ...base, content: [{ kind: "rule", id: "x", name: "X", description: text, tags: [], category: "glossary" }, ...base.content.slice(0, 3)] });
const bytes = (v: unknown) => strToU8(JSON.stringify(v));
const blocks = (v: unknown) => scanValue(v).filter((f) => f.severity === "block");
const warns = (v: unknown) => scanValue(v).filter((f) => f.severity === "warn");

describe("what is blocked", () => {
  it("markup that could run in a browser", () => {
    for (const bad of [
      "<script>alert(1)</script>",
      '<iframe src="x">',
      '<img src="https://t.example/p.gif">',
      '<a onclick="x()">',
      "[go](javascript:alert(1))",
      "data:text/html;base64,AAAA",
      "<svg onload=x>",
    ]) {
      expect(blocks({ d: bad }), bad).not.toHaveLength(0);
    }
  });
  it("keys that attack objects, wherever they are", () => {
    expect(blocks(JSON.parse('{"a":{"__proto__":{"admin":true}}}'))).toHaveLength(1);
    expect(blocks(JSON.parse('{"a":[{"constructor":1}]}'))).toHaveLength(1);
  });
  it("absurd nesting", () => {
    let v: unknown = "x";
    for (let i = 0; i < 60; i++) v = { v };
    expect(blocks(v)).not.toHaveLength(0);
  });
  it("stops an import carrying them, before anything is stored", async () => {
    await expect(importPack(bytes(withText("Click <script>steal()</script>")), "a.json")).rejects.toThrow(/unsafe/);
    await expect(importPack(bytes(withText("see javascript:alert(1)")), "a.json")).rejects.toThrow(PackImportError);
    await expect(importPack(strToU8(`{"manifest":${JSON.stringify(base.manifest)},"content":[],"__proto__":{"x":1}}`), "a.json")).rejects.toThrow(/__proto__/);
  });
});

describe("what is only flagged", () => {
  it("web links, markdown images, invisible and direction-changing characters", () => {
    expect(warns({ d: "see https://example.com/a" })).toHaveLength(1);
    expect(warns({ d: "![x](https://example.com/p.png)" }).length).toBeGreaterThan(0);
    expect(warns({ d: "a‮b" })).toHaveLength(1);
    expect(warns({ d: "a​b" })).toHaveLength(1);
  });
  it("a flagged pack still imports, with the findings attached", async () => {
    const r = await importPack(bytes(withText("Read more at https://example.com")), "a.json");
    expect(r.findings.some((f) => /web link/.test(f.message))).toBe(true);
  });
  it("a game system pack, with formulas full of < and > signs, imports without a flag", async () => {
    const r = await importPack(bytes(tiny), "tiny.json");
    expect(r.findings.filter((f) => f.severity === "block")).toEqual([]);
    expect(r.pack.content.some((e) => e.kind === "system")).toBe(true);
  });
  it("ordinary rules text passes clean, including the official packs", () => {
    expect(scanValue({ d: "You deal 2d6 fire damage; if HP < 10 and AC > 12, roll again. Use {n} < 5." })).toEqual([]);
    expect(scanValue(srd).filter((f) => f.severity === "block")).toEqual([]);
  });
});

describe("the pack as a whole", () => {
  it("won't take an official id unless it's verified official", async () => {
    await expect(importPack(bytes(srd), "a.json")).rejects.toThrow(/reserved/);
    await expect(importPack(bytes(srd), "a.json", { official: true })).resolves.toBeTruthy();
  });
  it("local- ids are for packs made on this device from your own files", () => {
    const p = Pack.parse({ ...base, manifest: { ...base.manifest, id: "local-evil", license: "CC-BY-4.0" } });
    expect(scanPack(p).some((f) => f.severity === "block")).toBe(true);
    const mine = Pack.parse({ ...base, manifest: { ...base.manifest, id: "local-mine", license: "Private (user-provided content)" } });
    expect(scanPack(mine).some((f) => f.severity === "block")).toBe(false);
  });
  it("flags a pack that calls itself official", () => {
    const p = Pack.parse({ ...base, manifest: { ...base.manifest, name: "Official Wizards Expansion" } });
    expect(scanPack(p).some((f) => /official/.test(f.message))).toBe(true);
  });
});

describe("pictures", () => {
  it("are known by their bytes", () => {
    expect(sniffImage(PNG)).toBe("png");
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpeg");
    expect(sniffImage(strToU8("<svg></svg>"))).toBeUndefined();
  });
  it("must match their name and hide nothing", () => {
    expect(scanAsset("a.png", PNG)).toEqual([]);
    expect(scanAsset("a.jpg", PNG).some((f) => /really a png/.test(f.message))).toBe(true);
    expect(scanAsset("a.png", strToU8("MZ\u0090 not an image")).some((f) => /not a PNG/.test(f.message))).toBe(true);
    const polyglot = Uint8Array.from([...PNG, ...strToU8("<script>alert(1)</script>")]);
    expect(scanAsset("a.png", polyglot).some((f) => /hides/.test(f.message))).toBe(true);
  });
  it("a pack with a disguised picture is refused", async () => {
    const zip = zipSync({ "pack.json": bytes(base), "art/a.png": strToU8("<html><script>x</script></html>") });
    await expect(importPack(zip, "a.zip")).rejects.toThrow(PackImportError);
    await expect(importPack(zipSync({ "pack.json": bytes(base), "art/a.png": PNG }), "a.zip")).resolves.toBeTruthy();
  });
  it("embedded pictures must be real picture data URLs", () => {
    expect(isSafeImageUrl("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
    for (const bad of ["data:image/svg+xml;base64,PHN2Zz4=", "data:text/html;base64,AAAA", "https://example.com/a.png", "javascript:alert(1)"]) expect(isSafeImageUrl(bad)).toBe(false);
  });
});

describe("files from other people", () => {
  it("a character file with markup that can run is refused", () => {
    const c = newCharacter("Evil");
    c.story.backstory = "<script>alert(1)</script>";
    expect(() => parseCharacterFile(JSON.stringify(exportCharacters([c], [])), [])).toThrow(/unsafe/);
    expect(() => parseCharacterFile(JSON.stringify(exportCharacters([newCharacter("Fine")], [])), [])).not.toThrow();
  });
  it("a campaign file with markup that can run is refused", () => {
    const k = { ...newCampaign("K", "5e-2024"), description: "<iframe src=x>" };
    expect(() => parseCampaignFile(campaignFile(k))).toThrow(/unsafe/);
  });
  it("a portrait or map that isn't a picture is refused", () => {
    const c = newCharacter("P");
    expect(() => parseCharacterFile(JSON.stringify(exportCharacters([{ ...c, appearance: { ...c.appearance, portrait: "data:text/html;base64,AAAA" } }], [])), [])).toThrow();
  });
});
