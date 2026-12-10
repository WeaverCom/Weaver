import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { authoringOf, bumpVersion, freeId, newManifest, template, validateEntity, validatePack } from "./authoring";
import { Pack, type EntityKind } from "./schema";

const core = Pack.parse(srd);
const kinds: EntityKind[] = ["class", "subclass", "species", "background", "feat", "optional-feature", "spell", "item", "condition", "creature"];

describe("authoring", () => {
  it("every kind has a valid template", () => {
    for (const k of kinds) expect(validateEntity(template(k, "thing")).errors).toEqual([]);
  });
  it("a pack with a subclass of a core class validates next to the core", () => {
    const pack = {
      manifest: { ...newManifest("my-pack", "My pack"), description: "x", authors: ["me"] },
      content: [{ ...template("subclass", "path-of-ash", { classRef: "srd-5-2:barbarian" }), description: "Ash." }],
    };
    const r = validatePack(pack, [core]);
    expect(r.errors).toEqual([]);
    expect(r.warnings.join()).toMatch(/some features have no text/);
  });
  it("reports readable schema errors, missing dependencies, dangling refs and duplicate ids", () => {
    expect(validateEntity({ ...template("spell", "x"), level: 12 }).errors[0]).toMatch(/^level:/);
    const bad = { manifest: newManifest("bad", "Bad"), content: [template("subclass", "a", { classRef: "srd-5-2:nope" }), template("feat", "a")] };
    const r = validatePack(bad, [core]);
    expect(r.errors.join("\n")).toMatch(/used by 2 entries/);
    const dangling = { manifest: newManifest("bad", "Bad"), content: [template("subclass", "a", { classRef: "srd-5-2:nope" })] };
    expect(validatePack(dangling, [core]).errors.join()).toMatch(/unknown class/);
    expect(validatePack({ ...dangling, content: [] }, []).errors.join()).toMatch(/needs "srd-5-2"/);
  });
  it("private packs can't be published", () => {
    const r = validatePack({ manifest: { ...newManifest("p", "P"), license: "Private (user-provided content)", dependencies: {} }, content: [] }, []);
    expect(r.errors.join()).toMatch(/can't be published/);
  });
  it("versions and ids", () => {
    expect([bumpVersion("1.2.3", "patch"), bumpVersion("1.2.3", "minor"), bumpVersion("1.2.3", "major")]).toEqual(["1.2.4", "1.3.0", "2.0.0"]);
    expect(freeId({ content: [{ id: "x" }, { id: "x-2" }] }, "x")).toBe("x-3");
  });
  it("a ruleset decides what its expansions may hold", () => {
    expect(authoringOf("5e-2024", [core]).kinds).toContain("spell");
    expect(authoringOf("5e-2024", [core]).kinds).not.toContain("system");
    // A pack that defines a ruleset can declare its own expansion rules.
    const base = { ...newManifest("tiny", "Tiny", "tiny"), authoring: { kinds: ["feat" as const, "item" as const], steps: ["Do a thing."] } };
    const def = { manifest: base, content: [] };
    const a = authoringOf("tiny", [def]);
    expect(a.kinds).toEqual(["feat", "item"]);
    expect(a.steps).toEqual(["Do a thing."]);
    expect(a.source).toBe("pack");
    const expansion = { manifest: { ...newManifest("tiny-more", "More", "tiny"), description: "x", authors: ["me"] }, content: [{ ...template("spell", "bolt"), description: "Zap." }] };
    expect(validatePack(expansion, [def]).errors.join()).toMatch(/doesn't belong|no pertenece|não pertence/);
    // Built-in guidance only warns.
    const loose = {
      manifest: { ...newManifest("m", "M", "homebrew"), description: "x", authors: ["me"] },
      content: [
        { ...template("system", "s"), description: "x" },
        { ...template("spell", "bolt"), description: "Zap." },
      ],
    };
    expect(validatePack(loose, []).warnings.join()).toMatch(/belong/);
  });
  it("templates follow the edition", () => {
    expect(template("species", "s", { ruleset: "5e-2014" })).toHaveProperty("abilityBonuses");
    expect(template("species", "s", { ruleset: "5e-2024" })).not.toHaveProperty("abilityBonuses");
    for (const r of ["5e-2014", "5e-2024"]) for (const k of ["species", "background"] as const) expect(validateEntity(template(k, "x", { ruleset: r })).errors).toEqual([]);
  });
  it("flags references into a pack that isn't a dependency", () => {
    const sub = { ...template("subclass", "path", { classRef: "srd-5-2:fighter" }), description: "x" };
    const manifest = { ...newManifest("exp", "Exp"), description: "x", authors: ["me"], dependencies: {} };
    const r = validatePack({ manifest, content: [sub] }, [core]);
    expect(r.errors.join()).toMatch(/srd-5-2/);
    expect(validatePack({ manifest: { ...manifest, dependencies: { "srd-5-2": "1.0.0" } }, content: [sub] }, [core]).errors).toEqual([]);
  });
});
