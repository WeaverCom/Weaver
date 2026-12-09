import { describe, expect, it } from "vitest";
import { flagsToMarkdown } from "./flags";

describe("flag export", () => {
  it("lists every flag with its note, and attaches the character for character flags", () => {
    const md = flagsToMarkdown([
      { id: "1", createdAt: "2026-12-05T20:00:00.000Z", target: { kind: "entry", ref: "srd-5-2:bard", name: "Bard", detail: "Class · SRD 5.2" }, note: "Wrong hit die\nshould be d8" },
      {
        id: "2",
        createdAt: "2026-12-05T21:00:00.000Z",
        target: { kind: "character", ref: "c1", name: "Mira", detail: "Level 3", ruleset: "5e-2024" },
        note: "Missing a spell",
        snapshot: { id: "c1", name: "Mira" },
      },
    ]);
    expect(md).toContain("# Weaver flags (2)");
    expect(md).toContain("## Bard");
    expect(md).toContain("> Wrong hit die\n> should be d8");
    expect(md).toContain("- Rules: 5e-2024");
    expect(md).toContain('"name": "Mira"');
    expect(md.indexOf("```json")).toBeGreaterThan(md.indexOf("## Mira"));
  });
});
