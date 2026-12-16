import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { ContentRegistry } from "../core/registry";
import { Pack } from "../core/schema";
import type { StoredPack } from "../storage/db";
import { applyPackChange, type PackChange, PackChange as Change, workshopTools } from "./workshop";
import type { AssistantContext } from "./types";

const core: StoredPack = { pack: Pack.parse(srd), sha256: "x", enabled: true, source: "bundled", importedAt: "" };
const secret: StoredPack = {
  pack: { ...Pack.parse(srd), manifest: { ...Pack.parse(srd).manifest, id: "my-books", name: "My books" } },
  sha256: "x",
  enabled: true,
  source: "imported",
  importedAt: "",
  private: true,
};
const change = (c: Partial<PackChange> & Pick<PackChange, "kind" | "packId">) => Change.parse(c);
const sword = { kind: "item", id: "sword-of-dawn", name: "Sword of Dawn", description: "It glows.", tags: [], itemType: "weapon", rarity: "rare" };

describe("changes the Workshop assistant can propose", () => {
  const mine = applyPackChange([core], change({ kind: "create-pack", packId: "my-stuff", name: "My stuff", ruleset: "5e-2024" }));
  const stored: StoredPack = { pack: mine, sha256: "authored", enabled: true, source: "authored", importedAt: "" };

  it("makes packs and rulesets", () => {
    expect(mine.manifest).toMatchObject({ id: "my-stuff", ruleset: "5e-2024", dependencies: { "srd-5-2": expect.any(String) } });
    const variant = applyPackChange([core], change({ kind: "create-ruleset", packId: "grim", name: "Grim", basedOn: "5e-2024", abilityIncreases: "species" }));
    expect(variant.manifest.rulesetInfo).toEqual({ name: "Grim", basedOn: "5e-2024", abilityIncreases: "species" });
    const system = applyPackChange([core], change({ kind: "create-ruleset", packId: "starfall", name: "Starfall", preset: "2d6" }));
    expect(system.content[0].kind).toBe("system");
    expect(() => applyPackChange([core], change({ kind: "create-pack", packId: "srd-5-2" }))).toThrow(/already exists/);
    expect(() => applyPackChange([core], change({ kind: "create-ruleset", packId: "x", preset: "nope" }))).toThrow(/Unknown preset/);
  });

  it("adds, changes and deletes entries, refusing bad ones", () => {
    const added = applyPackChange([core, stored], change({ kind: "add-entry", packId: "my-stuff", entryJson: JSON.stringify(sword) }));
    expect(added.content.map((e) => e.name)).toEqual(["Sword of Dawn"]);
    const withSword: StoredPack = { ...stored, pack: added };
    expect(() => applyPackChange([core, withSword], change({ kind: "add-entry", packId: "my-stuff", entryJson: JSON.stringify(sword) }))).toThrow(/already has/);
    expect(() => applyPackChange([core, stored], change({ kind: "add-entry", packId: "my-stuff", entryJson: "{oops" }))).toThrow(/not valid JSON/);
    expect(() => applyPackChange([core, stored], change({ kind: "add-entry", packId: "my-stuff", entryJson: JSON.stringify({ kind: "item", id: "Bad Id" }) }))).toThrow(/doesn't fit/);
    const renamed = applyPackChange([core, withSword], change({ kind: "update-entry", packId: "my-stuff", entryJson: JSON.stringify({ ...sword, name: "Dawnblade" }) }));
    expect(renamed.content[0].name).toBe("Dawnblade");
    expect(applyPackChange([core, withSword], change({ kind: "delete-entry", packId: "my-stuff", entryId: "sword-of-dawn" })).content).toEqual([]);
  });

  it("changes pack details, but only of the person's own packs", () => {
    const next = applyPackChange([core, stored], change({ kind: "update-pack", packId: "my-stuff", description: "Shiny things", authors: "Ana, Rui", dependsOn: "srd-5-2" }));
    expect(next.manifest).toMatchObject({ description: "Shiny things", authors: ["Ana", "Rui"] });
    expect(() => applyPackChange([core, stored], change({ kind: "update-pack", packId: "my-stuff", basedOn: "5e-2014" }))).toThrow(/defines a ruleset/);
    expect(() => applyPackChange([core], change({ kind: "add-entry", packId: "srd-5-2", entryJson: JSON.stringify(sword) }))).toThrow(/can't be changed/);
  });
});

describe("Workshop tools", () => {
  const run = (name: string, input: unknown, ctx: AssistantContext) => JSON.parse(workshopTools.find((x) => x.name === name)!.run(input as never, ctx));
  const proposed: unknown[] = [];
  const ctx = (pending: Pack[] = []): AssistantContext => ({
    registry: ContentRegistry.from([]),
    workshop: { getPacks: () => [core, secret] },
    pendingPacks: () => pending,
    propose: (p) => proposed.push(p),
  });

  it("never show private packs", () => {
    expect(run("list_packs", {}, ctx()).map((p: { id: string }) => p.id)).toEqual(["srd-5-2"]);
    expect(run("get_pack", { packId: "my-books" }, ctx()).error).toBeTruthy();
  });

  it("give the exact format of an entry kind", () => {
    const f = run("entry_format", { kind: "subclass" }, ctx());
    expect(f.example.kind).toBe("subclass");
    expect(JSON.stringify(f.schema)).toContain("classRef");
  });

  it("check a proposal before showing it, and let entries follow a pack proposed but not applied yet", () => {
    const bad = run("propose_pack_change", { kind: "add-entry", packId: "my-stuff", entryJson: JSON.stringify(sword) }, ctx());
    expect(bad).toMatchObject({ proposed: false });
    const create = { kind: "create-pack", packId: "my-stuff", name: "My stuff", ruleset: "5e-2024" };
    expect(run("propose_pack_change", create, ctx())).toMatchObject({ proposed: true });
    const pending = [applyPackChange([core], change(create as PackChange))];
    expect(run("propose_pack_change", { kind: "add-entry", packId: "my-stuff", entryJson: JSON.stringify(sword) }, ctx(pending))).toMatchObject({ proposed: true });
    expect(proposed).toHaveLength(2);
  });
});
