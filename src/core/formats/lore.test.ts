import { describe, expect, it } from "vitest";
import srd from "../../../packs/srd-5-2/pack.json";
import srd51 from "../../../packs/srd-5-1/pack.json";
import { ContentRegistry } from "../registry";
import { Pack } from "../schema";
import { convertDataFiles, isCommunityData } from "./importCommunity";

const core = Pack.parse(srd);

// Invented fixtures in community-format shape (not book text).
const race = { name: "Gnoll-kin", source: "HB", size: ["M"], speed: { walk: 30 }, entries: [] };
const raceFluff = [
  { name: "Gnoll-kin", source: "HB", entries: [{ type: "section", name: "Gnoll-kin", entries: ["Gnoll-kin roam the plains in loud, loyal packs."] }] },
  { name: "Goliath", source: "HB", entries: ["Goliaths of the homebrew peaks carve their names into glaciers."] },
  { name: "Goliath", source: "OTHER", _copy: { name: "Goliath", source: "HB" } },
];

describe("lore from fluff files", () => {
  it("fluff files count as the community data format data", () => {
    expect(isCommunityData({ raceFluff })).toBe(true);
  });
  it("goes first in the entry's description, without the section heading", () => {
    const r = convertDataFiles([{ race: [race] }, { raceFluff }], core);
    const e = r.pack.content.find((x) => x.kind === "species" && x.name === "Gnoll-kin")!;
    expect(e.description.startsWith("Gnoll-kin roam the plains")).toBe(true);
  });
  it("becomes a lore entry for a core option, only from books in the import", () => {
    const r = convertDataFiles([{ race: [race] }, { raceFluff }], core);
    const lore = r.pack.content.filter((x) => x.kind === "lore");
    expect(lore).toHaveLength(1);
    expect(lore[0]).toMatchObject({ target: "srd-5-2:goliath", tags: ["HB"] });
    const reg = ContentRegistry.from([core, r.pack]);
    expect(reg.loreOf("srd-5-2:goliath")[0].description).toMatch(/carve their names/);
  });
});

describe("core summaries", () => {
  it("every core species, class, subclass and background has a beginner summary", () => {
    for (const pack of [srd, srd51]) {
      const missing = Pack.parse(pack)
        .content.filter((e) => ["species", "class", "subclass", "background"].includes(e.kind) && !e.summary)
        .map((e) => e.id);
      expect(missing).toEqual([]);
    }
  });
});

describe("class spell lists by name", () => {
  it("a book class can use spells from the core and other books (sources.json)", () => {
    const cls = {
      name: "Tinkerer",
      source: "HB",
      hd: { faces: 8 },
      proficiency: ["con", "int"],
      spellcastingAbility: "int",
      casterProgression: "1/2",
      cantripProgression: [2, 2],
      preparedSpellsProgression: [2, 3],
      classFeatures: [],
    };
    const sources = {
      XPHB: {
        "Cure Wounds": {
          class: [
            { name: "Tinkerer", source: "HB" },
            { name: "Cleric", source: "XPHB" },
          ],
        },
      },
    };
    const r = convertDataFiles([{ class: [cls] }, sources], core);
    const def = r.pack.content.find((e) => e.kind === "class" && e.name === "Tinkerer");
    expect(def && def.kind === "class" && def.spellList).toContain("cure wounds");
  });
});
