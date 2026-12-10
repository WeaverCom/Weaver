import { describe, expect, it } from "vitest";
import { convertItems, convertSpells, renderEntries, renderTags, srdRenames } from "./communityData";
import { convertDataFiles, isCommunityData } from "./importCommunity";
import { ContentRegistry } from "../registry";
import { Pack } from "../schema";
import srd from "../../../packs/srd-5-2/pack.json";

const opts = { srdOnly: true, corePackId: "srd-5-2", coreClasses: new Set(["wizard", "bard"]) };

// Hand-made fixtures in community-format shape (not real book data).
const spellSrd = {
  name: "Zed's Spark",
  source: "XPHB",
  srd52: "Spark",
  level: 1,
  school: "V",
  time: [{ number: 1, unit: "bonus" }],
  range: { type: "point", distance: { type: "feet", amount: 60 } },
  components: { v: true, m: { text: "a {@item flint|XPHB}" } },
  duration: [{ type: "timed", duration: { type: "minute", amount: 1 }, concentration: true }],
  entries: ["Deal {@damage 2d6} Fire damage. See {@spell zed's spark}."],
  entriesHigherLevel: [{ type: "entries", name: "Using a Higher-Level Spell Slot", entries: ["+{@scaledamage 2d6|1-9|1d6}."] }],
};
const spellHomebrew = { ...spellSrd, name: "Homebrew Bolt", source: "HB", srd52: undefined };
const sources = {
  XPHB: {
    "Zed's Spark": {
      class: [
        { name: "Wizard", source: "XPHB" },
        { name: "Artificer", source: "EFA" },
      ],
    },
  },
};

describe("quick references", () => {
  it("show the term, not the chapter number", () => {
    expect(renderTags("moving through nonmagical {@quickref difficult terrain||3} costs no extra movement")).toBe("moving through nonmagical difficult terrain costs no extra movement");
    expect(renderTags("you ignore {@quickref Cover||3||half cover}")).toBe("you ignore half cover");
  });
});

describe("the community data format rendering", () => {
  it("renders tags", () => {
    expect(renderTags("{@dc 15} {@variantrule Sphere [Area of Effect]|XPHB|Sphere} {@b {@i x}} {@chance 50}")).toBe("DC 15 Sphere x 50 percent");
  });
  it("renders lists and tables", () => {
    const text = renderEntries([
      { type: "list", items: ["a", { type: "item", name: "B", entries: ["b"] }] },
      { type: "table", colLabels: ["d4", "Effect"], rows: [[{ type: "cell", roll: { min: 1, max: 2 } }, "x"]] },
    ]);
    expect(text).toContain("- a");
    expect(text).toContain("- **B** b");
    expect(text).toContain("| 1–2 | x |");
  });
});

describe("SRD conversion", () => {
  it("keeps only SRD entries and applies SRD names everywhere", () => {
    const rename = srdRenames([[spellSrd, spellHomebrew]]);
    const r = convertSpells([spellSrd, spellHomebrew], { ...opts, spellSources: sources }, rename);
    expect(r.skipped).toBe(1);
    const s = r.entities[0] as Extract<(typeof r.entities)[number], { kind: "spell" }>;
    expect(s.name).toBe("Spark");
    expect(s.id).toBe("spark");
    expect(s.description).toBe("Deal 2d6 Fire damage. See Spark.");
    expect(s.classRefs).toEqual(["srd-5-2:wizard"]);
    expect(s.duration).toBe("Concentration, up to 1 minute");
    expect(s.concentration).toBe(true);
    expect(s.castingTime).toBe("1 bonus action");
    expect(s.higherLevel).toBe("+1d6.");
  });

  it("converts weapons", () => {
    const r = convertItems(
      [
        {
          name: "Blade",
          source: "XPHB",
          srd52: true,
          type: "M|XPHB",
          rarity: "none",
          weaponCategory: "martial",
          dmg1: "1d8",
          dmgType: "S",
          dmg2: "1d10",
          property: ["V|XPHB"],
          mastery: ["Sap|XPHB"],
          value: 1500,
          weight: 3,
        },
      ],
      opts,
      new Map(),
    );
    expect(r.entities[0]).toMatchObject({
      id: "item-blade",
      itemType: "Martial melee weapon",
      damage: "1d8 slashing (1d10 versatile)",
      properties: ["Versatile"],
      mastery: "Sap",
      costCp: 1500,
    });
  });
});

describe("user import (private)", () => {
  it("detects the community data format files and skips content already in the SRD", () => {
    expect(isCommunityData({ spell: [] })).toBe(true);
    expect(isCommunityData(srd)).toBe(false);
    expect(isCommunityData(sources)).toBe(true);
    const r = convertDataFiles([{ spell: [spellSrd, spellHomebrew] }], Pack.parse(srd));
    expect(r.skipped).toBe(1);
    expect(r.pack.content.map((e) => e.name)).toEqual(["Homebrew Bolt"]);
    expect(r.pack.manifest.license).toMatch(/Private/);
    expect(r.missingSpellClasses).toBe(true);
    // loads next to the core pack
    expect(() => ContentRegistry.from([Pack.parse(srd), r.pack])).not.toThrow();
  });
});

describe("creatures", () => {
  it("convert stat blocks and render attack markup", async () => {
    const { convertCreatures } = await import("./communityData");
    const r = convertCreatures(
      [
        {
          name: "Cave Hound",
          source: "HB",
          size: ["M"],
          type: { type: "beast", tags: ["canine"] },
          alignment: ["U"],
          ac: [{ ac: 13, from: ["natural armor"] }],
          hp: { average: 11, formula: "2d8 + 2" },
          speed: { walk: 40, climb: { number: 20, condition: "" } },
          str: 14,
          dex: 15,
          con: 12,
          int: 3,
          wis: 12,
          cha: 6,
          skill: { perception: "+5" },
          senses: ["Darkvision 60 ft."],
          passive: 15,
          cr: { cr: "1/2" },
          familiar: true,
          resist: [{ resist: ["cold"], note: "while in {@condition Darkness|XPHB}" }],
          action: [{ name: "Bite", entries: ["{@atkr m} {@hit 4}, reach 5 ft. {@h}5 ({@damage 1d6 + 2}) Piercing damage. {@recharge 5}"] }],
        },
      ],
      { srdOnly: false, corePackId: "srd-5-2", coreClasses: new Set() },
      new Map(),
    );
    const c = r.entities[0];
    expect(c).toMatchObject({
      kind: "creature",
      id: "creature-cave-hound",
      creatureType: "Beast",
      ac: 13,
      acNote: "natural armor",
      cr: "1/2",
      speed: { walk: 40, climb: 20 },
      tags: ["HB", "familiar", "canine"],
      defenses: { resist: ["Cold while in Darkness"] },
    });
    expect(c.kind === "creature" && c.actions?.[0].description).toBe("Melee Attack Roll: +4, reach 5 ft. Hit: 5 (1d6 + 2) Piercing damage. (Recharge 5–6)");
  });
  it("the core pack has the SRD creatures", () => {
    const creatures = Pack.parse(srd).content.filter((e) => e.kind === "creature");
    expect(creatures.length).toBeGreaterThan(300);
    expect(creatures.find((c) => c.name === "Wolf")).toBeTruthy();
  });
});
