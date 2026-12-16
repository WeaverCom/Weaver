import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { checkSystem } from "./system";
import { newRulesetPack, SYSTEM_PRESETS } from "./rulesetMaker";
import { availableRulesets, defineRulesets, packFitsRuleset, rulesetBases, rulesetDef } from "./rulesets";
import { findSystem } from "./system";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";

const core = Pack.parse(srd);

describe("new rulesets", () => {
  it("every starting system is a valid system with no formula problems", () => {
    for (const p of SYSTEM_PRESETS) {
      const pack = newRulesetPack(`my-${p.id}`, `My ${p.id}`, { kind: "system", preset: p.id });
      const sys = pack.content[0];
      expect(sys.kind).toBe("system");
      if (sys.kind === "system") expect(checkSystem(sys), p.id).toEqual([]);
      expect(pack.manifest.ruleset).toBe(pack.manifest.id);
      expect(pack.manifest.dependencies).toEqual({});
    }
  });

  it("a variant builds on its base: base packs fit it, it keeps the base's core and can change ability increases", () => {
    const variant = newRulesetPack("grim-5e", "Grim 5e", { kind: "variant", basedOn: "5e-2024", abilityIncreases: "species" });
    expect(variant.manifest.ruleset).toBe("grim-5e");
    expect(Object.keys(variant.manifest.dependencies)).toEqual(["srd-5-2"]);
    defineRulesets([core.manifest, variant.manifest]);
    try {
      expect(rulesetDef("grim-5e")).toMatchObject({ name: "Grim 5e", basedOn: "5e-2024", abilityIncreases: "species", corePackId: "srd-5-2" });
      expect(rulesetBases("grim-5e")).toEqual(["5e-2024"]);
      expect(packFitsRuleset(core.manifest, "grim-5e")).toBe(true);
      expect(packFitsRuleset(variant.manifest, "5e-2024")).toBe(false);
      expect(availableRulesets([core.manifest, variant.manifest]).map((r) => r.name)).toContain("Grim 5e");
      // Characters of the variant see the core rules and the variant's own content together.
      expect(() => ContentRegistry.from([core, variant])).not.toThrow();
    } finally {
      defineRulesets([]);
    }
  });

  it("a variant of a home system uses that system", () => {
    const home = newRulesetPack("starfall", "Starfall", { kind: "system", preset: "2d6" });
    const variant = newRulesetPack("starfall-hard", "Starfall: hard mode", { kind: "variant", basedOn: "starfall" });
    defineRulesets([home.manifest, variant.manifest]);
    try {
      const reg = ContentRegistry.from([home, variant]);
      expect(findSystem(reg, "starfall-hard")?.name).toBe("Starfall");
      expect(Object.keys(variant.manifest.dependencies)).toEqual([]);
    } finally {
      defineRulesets([]);
    }
  });
});
