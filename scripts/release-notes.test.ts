import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { whatsNew } from "../src/core/releaseNotes";

const root = join(import.meta.dirname, "..");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string };

describe("release notes", () => {
  it("exist for this version, and link to its files and not another's", () => {
    const file = join(root, "docs/releases", `${version}.md`);
    expect(existsSync(file), `write docs/releases/${version}.md: the release and the app's "What's new" show it`).toBe(true);
    const notes = readFileSync(file, "utf8");
    expect(whatsNew(notes).length).toBeGreaterThan(100);
    expect([...new Set([...notes.matchAll(/(?:\/v|Weaver-)(\d+\.\d+\.\d+)/g)].map((m) => m[1]))]).toEqual([version.split("-")[0]]);
  });
  it("read as plain text in the app, without the downloads", () => {
    const notes = "Made for **you**.\r\n\r\n## Download\r\n\r\n- [Windows](https://x.test/a.exe)\r\n\r\n> Not signed.\r\n\r\n## New\r\n\r\n- **Dice:** see the [guide](https://x.test/g), `2d6`.\r\n";
    expect(whatsNew(notes)).toBe("Made for you.\n\nNew\n\n- Dice: see the guide, 2d6.");
    expect(whatsNew("Hello.\n\n## Download\n\n- A file\n")).toBe("Hello.");
    expect(whatsNew("Only words.")).toBe("Only words.");
  });
});
