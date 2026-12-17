import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { DEFAULT_GEN } from "../core/abilities";
import { levelUp, newCharacter, setAbilityGen } from "../core/character";
import { ContentRegistry } from "../core/registry";
import { Pack } from "../core/schema";
import { applyProposal, campaignBlock } from "./apply";
import { assistantTools } from "./tools";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const bard = (level: number) => {
  let c = setAbilityGen(newCharacter("B"), { ...DEFAULT_GEN, method: "manual", base: { str: 8, dex: 14, con: 12, int: 10, wis: 10, cha: 16 } });
  for (let i = 0; i < level; i++) c = levelUp(c, "srd-5-2:bard", reg);
  return c;
};

describe("assistant proposals", () => {
  it("applies valid proposals through the normal rules", () => {
    let c = applyProposal(bard(3), reg, { kind: "subclass", ref: "srd-5-2:college-of-lore", reason: "" });
    expect(c.classes[0].subclassRef).toBe("srd-5-2:college-of-lore");
    c = applyProposal(c, reg, { kind: "spell", ref: "srd-5-2:vicious-mockery", reason: "" });
    expect(c.spells.map((s) => s.ref)).toContain("srd-5-2:vicious-mockery");
    c = applyProposal({ ...c, speciesRef: "srd-5-2:elf" }, reg, { kind: "lineage", ref: "elven-lineage-drow", reason: "" });
    expect(c.speciesVariantId).toBe("elven-lineage-drow");
  });
  it("rejects proposals the rules don't allow", () => {
    expect(() => applyProposal(bard(2), reg, { kind: "feat", ref: "srd-5-2:grappler", reason: "" })).toThrow(/No open feat slot/);
    expect(() => applyProposal(bard(3), reg, { kind: "subclass", ref: "srd-5-2:champion", reason: "" })).toThrow(/no levels in Fighter/);
    expect(() => applyProposal(bard(1), reg, { kind: "spell", ref: "srd-5-2:fireball", reason: "" })).toThrow(/No spell list/);
  });
  it("the propose tool dry-runs, reports errors to the model, and only notifies valid proposals", () => {
    const tool = assistantTools.find((t) => t.name === "propose_choice")!;
    const seen: string[] = [];
    const ctx = { getCharacter: () => bard(3), registry: reg, propose: (p: { ref: string }) => seen.push(p.ref) };
    expect(JSON.parse(tool.run({ kind: "subclass", ref: "srd-5-2:champion", reason: "x" } as never, ctx as never)).applied).toBe(false);
    expect(JSON.parse(tool.run({ kind: "subclass", ref: "srd-5-2:college-of-lore", reason: "x" } as never, ctx as never)).proposed).toBe(true);
    expect(seen).toEqual(["srd-5-2:college-of-lore"]);
  });
  it("applies character edits and rejects bad ones", () => {
    let c = applyProposal(bard(3), reg, { kind: "level-up", ref: "srd-5-2:bard", reason: "" });
    expect(c.classes[0].level).toBe(4);
    c = applyProposal(c, reg, { kind: "rename", ref: "", text: "Lyra Vale", reason: "" });
    expect(c.name).toBe("Lyra Vale");
    c = applyProposal(c, reg, { kind: "story", ref: "", field: "goals", text: "Find the lost song.", reason: "" });
    expect(c.story.goals).toBe("Find the lost song.");
    c = applyProposal(c, reg, { kind: "add-item", ref: "", text: "Grandpa's lute", quantity: 1, reason: "" });
    expect(c.inventory.at(-1)?.name).toBe("Grandpa's lute");
    c = applyProposal(c, reg, { kind: "remove-item", ref: c.inventory.at(-1)!.id, reason: "" });
    expect(c.inventory.some((e) => e.name === "Grandpa's lute")).toBe(false);
    c = applyProposal(c, reg, { kind: "custom-feature", ref: "", text: "Blessing of the Muse", details: "+1 to Performance.", reason: "" });
    expect(c.custom.features.at(-1)?.source).toBe("Assistant");
    c = applyProposal(c, reg, { kind: "coins", ref: "", field: "gp", quantity: 25, reason: "" });
    expect(c.coins.gp).toBe(25);
    expect(() => applyProposal(c, reg, { kind: "coins", ref: "", field: "gp", quantity: -100, reason: "" })).toThrow(/only has 25/);
    expect(() => applyProposal(c, reg, { kind: "story", ref: "", field: "secrets", text: "x", reason: "" })).toThrow(/field/);
    expect(() => applyProposal(c, reg, { kind: "add-item", ref: "srd-5-2:not-an-item", reason: "" })).toThrow(/not an item/);
    expect(() => applyProposal(c, reg, { kind: "level-up", ref: "srd-5-2:college-of-lore", reason: "" })).toThrow(/not a class/);
  });
});

describe("the GM's lock holds for the assistant", () => {
  const p = (kind: "species" | "feat" | "level-up" | "story" | "spell") => ({ kind, ref: "x", reason: "" });
  it("refuses changes to locked steps and unapproved levels, and lets the rest through", () => {
    const locked = new Set(["basics", "background", "feats"]);
    expect(campaignBlock(p("species"), locked, true)).toBe("locked");
    expect(campaignBlock(p("feat"), locked, true)).toBe("locked");
    expect(campaignBlock(p("feat"), new Set(["basics"]), true)).toBeUndefined();
    expect(campaignBlock(p("story"), locked, true)).toBeUndefined();
    expect(campaignBlock(p("spell"), locked, true)).toBeUndefined();
    expect(campaignBlock(p("level-up"), locked, true)).toBeUndefined();
    expect(campaignBlock(p("level-up"), locked, false)).toBe("level-up");
  });
  it("tells the model why when it tries", () => {
    const tool = assistantTools.find((x) => x.name === "propose_choice")!;
    const seen: unknown[] = [];
    const ctx = { getCharacter: () => bard(3), registry: reg, propose: (x: unknown) => seen.push(x), blocked: () => "locked" as const };
    const out = tool.run({ kind: "species", ref: "srd-5-2:elf", reason: "" } as never, ctx as never);
    expect(String(out)).toMatch(/locked/);
    expect(seen).toEqual([]);
  });
});
