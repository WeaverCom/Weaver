import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { stylePackages } from "./licenses";

const root = join(import.meta.dirname, "..");

describe("the notices that travel with the app", () => {
  it("cover every package the stylesheet imports, and not Weaver's own files", () => {
    expect(stylePackages('@import "tailwindcss";\n@import "@fontsource/alegreya/500.css";\n@import "@fontsource/alegreya/700.css";\n@import "./styles/own.css";')).toEqual([
      "tailwindcss",
      "@fontsource/alegreya",
    ]);
  });
  it("quote each System Reference Document's own attribution, word for word", () => {
    const flat = (x: string) => x.replace(/\s+/g, " ");
    const notices = flat(readFileSync(join(root, "THIRD_PARTY_NOTICES.md"), "utf8"));
    for (const [pack, version] of [
      ["srd-5-1", "5.1"],
      ["srd-5-2", "5.2.1"],
    ]) {
      const { attribution } = JSON.parse(readFileSync(join(root, "packs", pack, "pack.json"), "utf8")).manifest as { attribution: string };
      const official = attribution.slice(0, attribution.indexOf("legalcode.") + "legalcode.".length);
      expect(official).toContain(`System Reference Document ${version} ("SRD ${version}") by Wizards of the Coast LLC`);
      expect(notices).toContain(official);
    }
  });
});
