import { describe, expect, it } from "vitest";
import srd51 from "../../packs/srd-5-1/pack.json";
import srd52 from "../../packs/srd-5-2/pack.json";
import { newManifest, rebase, template } from "./authoring";
import { ContentRegistry } from "./registry";
import { Pack, type EntityInput } from "./schema";

const core = Pack.parse(srd52);
const old = Pack.parse(srd51);
const make = (id: string, dependencies: Record<string, string>, content: EntityInput[] = []) => Pack.parse({ manifest: { ...newManifest(id, id), dependencies }, content });
const ids = (r: ContentRegistry) => r.manifests().map((m) => m.id);

describe("loading packs that don't all fit together", () => {
  it("leaves out only the one with a problem, and what needs it", () => {
    const { registry, problems } = ContentRegistry.load([core, make("fine", { "srd-5-2": "1.0.0" }), make("idk", { gone: "1.0.0" }), make("on-idk", { idk: "0.1.0" })]);
    expect(ids(registry)).toEqual(["srd-5-2", "fine"]);
    expect(problems).toMatchObject([
      { packId: "idk", kind: "missing", dep: "gone" },
      { packId: "on-idk", kind: "missing", dep: "idk" },
    ]);
    expect(registry.get("srd-5-2:fighter")).toBeDefined();
  });

  it("minds a pack of another edition only when something points into it", () => {
    const unused = make("idk", { "srd-5-1": "1.0.0" }, [template("feat", "a-feat")]);
    expect(ContentRegistry.load([core, unused], ["srd-5-1", "srd-5-2", "idk"])).toMatchObject({ problems: [] });
    const used = make("idk", { "srd-5-1": "1.0.0" }, [template("subclass", "a-path", { classRef: "srd-5-1:fighter" })]);
    const r = ContentRegistry.load([core, used], ["srd-5-1", "srd-5-2", "idk"]);
    expect(ids(r.registry)).toEqual(["srd-5-2"]);
    expect(r.problems[0]).toMatchObject({ packId: "idk", kind: "edition", dep: "srd-5-1" });
    expect(ContentRegistry.load([core, old, used]).problems).toEqual([]);
  });

  it("names a version that is too old", () => {
    expect(ContentRegistry.load([core, make("new", { "srd-5-2": "99.0.0" })]).problems).toMatchObject([{ packId: "new", kind: "old", version: "99.0.0" }]);
  });
});

describe("changing what a pack builds on", () => {
  it("swaps the core rules, unless entries still point into the old ones", () => {
    const pack = make("p", { "srd-5-1": "1.0.0", other: "1.0.0" });
    expect(rebase(pack, "srd-5-1", "srd-5-2")).toEqual({ "srd-5-2": "1.0.0", other: "1.0.0" });
    expect(rebase(pack, "srd-5-1", undefined)).toEqual({ other: "1.0.0" });
    const tied = make("p", { "srd-5-1": "1.0.0" }, [template("subclass", "s", { classRef: "srd-5-1:fighter" })]);
    expect(Object.keys(rebase(tied, "srd-5-1", "srd-5-2"))).toEqual(["srd-5-1", "srd-5-2"]);
    expect(rebase(make("p", {}), "srd-5-1", "srd-5-2")).toEqual({});
  });
});
