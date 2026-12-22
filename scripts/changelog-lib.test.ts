import { describe, expect, it } from "vitest";
import { applyFragments } from "./changelog-lib";

const base = "# Changelog\n\n## [Unreleased]\n\n### Fixed\n- Old fix.\n\n## [0.3.0] - 2026-12-21\n\n### Added\n- Old.\n";

describe("changelog fragments", () => {
  it("puts each fragment at the end of its section of Unreleased; new sections come after", () => {
    const out = applyFragments(base, [
      { file: "fixed-b.md", text: "- New fix,\n  on two lines.\n" },
      { file: "added-a.md", text: "- A feature.\n" },
    ]);
    expect(out).toBe("# Changelog\n\n## [Unreleased]\n\n### Fixed\n- Old fix.\n- New fix,\n  on two lines.\n\n### Added\n- A feature.\n\n## [0.3.0] - 2026-12-21\n\n### Added\n- Old.\n");
  });

  it("refuses badly named or shaped fragments", () => {
    expect(() => applyFragments(base, [{ file: "misc.md", text: "- x" }])).toThrow(/name it/);
    expect(() => applyFragments(base, [{ file: "fixed-x.md", text: "Fixed things" }])).toThrow(/starting with/);
    expect(() => applyFragments(base, [{ file: "fixed-x.md", text: "- a\n### Added\n- b" }])).toThrow(/no headings/);
  });

  it("leaves the changelog as it is without fragments", () => {
    expect(applyFragments(base, [])).toBe(base);
  });
});
