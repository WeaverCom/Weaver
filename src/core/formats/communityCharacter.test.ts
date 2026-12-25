import { describe, expect, it } from "vitest";
import { ContentRegistry } from "../registry";
import { Pack } from "../schema";
import srd from "../../../packs/srd-5-2/pack.json";
import srd51 from "../../../packs/srd-5-1/pack.json";
import { convertDataFiles } from "./importCommunity";

const core = Pack.parse(srd);

// Hand-made fixtures in community-format shape (invented content, not book data).
const classFile = {
  class: [
    { name: "Bard", source: "XPHB", srd52: true, hd: { faces: 8 }, proficiency: ["dex", "cha"] },
    {
      name: "Tinker",
      source: "HB",
      edition: "one",
      hd: { number: 1, faces: 8 },
      proficiency: ["con", "int"],
      primaryAbility: [{ int: true }],
      spellcastingAbility: "int",
      multiclassing: { requirements: { int: 13 } },
      classFeatures: ["Gadgets|Tinker|HB|1", { classFeature: "Tinker Specialty|Tinker|HB|3", gainSubclassFeature: true }],
    },
  ],
  classFeature: [
    { name: "Gadgets", className: "Tinker", classSource: "HB", source: "HB", level: 1, entries: ["Build a {@item widget|HB}."] },
    { name: "Tinker Specialty", className: "Tinker", classSource: "HB", source: "HB", level: 3, entries: ["Pick a specialty."] },
  ],
  subclass: [
    // Old version for the 2014 class, and a copy adapted to the 2024 class.
    { name: "College of Echoes", shortName: "Echoes", source: "HB", className: "Bard", classSource: "PHB", subclassFeatures: ["College of Echoes|Bard||Echoes|HB|3", "Resound|Bard||Echoes|HB|6"] },
    {
      name: "College of Echoes",
      shortName: "Echoes",
      source: "HB",
      className: "Bard",
      classSource: "XPHB",
      _copy: { name: "College of Echoes", source: "HB", shortName: "Echoes", className: "Bard", classSource: "PHB" },
    },
    { name: "College of Lore", shortName: "Lore", source: "XPHB", className: "Bard", classSource: "XPHB", srd52: true, subclassFeatures: [] },
    { name: "Clockwork Specialty", shortName: "Clockwork", source: "HB", className: "Tinker", classSource: "HB", subclassFeatures: ["Clockwork Specialty|Tinker|HB|Clockwork|HB|3"] },
  ],
  subclassFeature: [
    {
      name: "College of Echoes",
      className: "Bard",
      classSource: "PHB",
      subclassShortName: "Echoes",
      subclassSource: "HB",
      source: "HB",
      level: 3,
      entries: ["Bards who repeat what the world says.", { type: "refSubclassFeature", subclassFeature: "Echo Step|Bard||Echoes|HB|3" }],
    },
    { name: "Echo Step", className: "Bard", classSource: "PHB", subclassShortName: "Echoes", subclassSource: "HB", source: "HB", level: 3, entries: ["Teleport 10 feet."] },
    { name: "Resound", className: "Bard", classSource: "PHB", subclassShortName: "Echoes", subclassSource: "HB", source: "HB", level: 6, entries: ["Repeat a spell."] },
    { name: "Clockwork Specialty", className: "Tinker", classSource: "HB", subclassShortName: "Clockwork", subclassSource: "HB", source: "HB", level: 3, entries: ["Gears."] },
  ],
};
const other = {
  background: [
    {
      name: "Athlete",
      source: "HB",
      edition: "one",
      ability: [{ choose: { weighted: { from: ["str", "dex", "con"], weights: [2, 1] } } }],
      feats: [{ "athlete|hb": true }],
      skillProficiencies: [{ athletics: true }],
    },
  ],
  feat: [
    { name: "Athlete", source: "HB", category: "O", entries: ["Climb fast."] },
    { name: "Old Athlete", source: "PHB", reprintedAs: ["Athlete|HB"], entries: ["old"] },
  ],
  race: [
    {
      name: "Gnoll-kin",
      source: "HB",
      size: ["M"],
      speed: { walk: 35 },
      entries: [
        { type: "entries", name: "Age", entries: ["flavor"] },
        { type: "entries", name: "Bite", entries: ["1d6 piercing."] },
      ],
    },
  ],
};

describe("user import of character options", () => {
  const r = convertDataFiles([classFile, other], core);
  const reg = ContentRegistry.from([core, r.pack]);
  const local = (id: string) => reg.get(`${r.pack.manifest.id}:${id}`);

  it("attaches subclasses to the core class and resolves _copy + feature refs", () => {
    const names = reg
      .subclassesOf("srd-5-2:bard")
      .map((s) => s.name)
      .sort();
    expect(names).toEqual(["College of Echoes", "College of Lore"]); // Lore stays core-only
    const echoes = local("college-of-echoes");
    expect(echoes?.kind === "subclass" && echoes.description).toBe("Bards who repeat what the world says.");
    expect(echoes?.kind === "subclass" && echoes.features.map((f) => `${f.level}:${f.name}`)).toEqual(["3:Echo Step", "6:Resound"]);
  });

  it("imports new classes with their own subclasses", () => {
    const tinker = local("tinker");
    expect(tinker).toMatchObject({ kind: "class", hitDie: 8, subclassLevel: 3, multiclassMinimum: { int: 13 } });
    expect(reg.subclassesOf(`${r.pack.manifest.id}:tinker`).map((s) => s.name)).toEqual(["Clockwork Specialty"]);
  });

  it("keeps feat ids for background links and prefixes the colliding background", () => {
    expect(local("athlete")?.kind).toBe("feat");
    expect(local("background-athlete")).toMatchObject({ kind: "background", featRef: "athlete", abilityOptions: ["str", "dex", "con"] });
    expect(r.pack.content.some((e) => e.name === "Old Athlete")).toBe(false);
  });

  it("converts species and drops flavor traits", () => {
    expect(local("gnoll-kin")).toMatchObject({ kind: "species", speed: 35, traits: [{ name: "Bite" }] });
  });
});

describe("species lineage versions", () => {
  it("expands _versions and _abstract templates into variants that replace base traits", () => {
    const files = [
      {
        race: [
          {
            name: "Skyfolk",
            source: "HB",
            edition: "one",
            size: ["M"],
            speed: 30,
            entries: [
              { type: "entries", name: "Sky Lineage", entries: ["Pick a lineage."] },
              { type: "entries", name: "Glide", entries: ["You glide."] },
            ],
            _versions: [
              {
                name: "Skyfolk; Storm Lineage",
                source: "HB",
                _mod: { entries: { mode: "replaceArr", replace: "Sky Lineage", items: { type: "entries", name: "Sky Lineage (Storm)", entries: ["Thunder."] } } },
              },
              {
                _abstract: { name: "Skyfolk ({{color}} Plumage)", source: "HB", _mod: { entries: [{ mode: "removeArr", names: "Glide" }] } },
                _implementations: [{ _variables: { color: "Red" } }, { _variables: { color: "Blue" } }],
              },
            ],
          },
        ],
      },
    ];
    const r = convertDataFiles(files, core);
    const sp = r.pack.content.find((e) => e.name === "Skyfolk");
    expect(sp?.kind === "species" && sp.variants.map((v) => [v.name, v.replaces, v.traits.map((t) => t.name)])).toEqual([
      ["Storm Lineage", ["Sky Lineage"], ["Sky Lineage (Storm)"]],
      ["Skyfolk (Red Plumage)", ["Glide"], []],
      ["Skyfolk (Blue Plumage)", ["Glide"], []],
    ]);
  });
});

describe("languages in imported books", () => {
  const files = [
    {
      language: [
        {
          name: "Tidespeech",
          source: "HB",
          type: "exotic",
          script: "Wavemarks",
          typicalSpeakers: ["{@creature merfolk|HB}", "sailors"],
          dialects: ["Ebb", "Flow"],
          entries: ["Sung more than spoken."],
        },
        { name: "Elvish", source: "HB", type: "standard" },
      ],
    },
    {
      race: [
        {
          name: "Mothfolk",
          source: "HB",
          size: ["M"],
          speed: 30,
          languageProficiencies: [{ common: true, other: true }],
          entries: [{ type: "entries", name: "Languages", entries: ["You can speak, read, and write Common and Moth Song."] }],
        },
      ],
      background: [
        {
          name: "Deckhand",
          source: "HB",
          languageProficiencies: [{ choose: { from: ["elvish", "other"] } }],
          entries: [{ type: "list", items: [{ type: "item", name: "Languages:", entry: "Choose one of Elvish, Tidespeech, or Knotwork" }] }],
        },
      ],
    },
  ];
  const r = convertDataFiles(files, core);
  const language = (name: string) => r.pack.content.find((e) => e.kind === "language" && e.name === name);

  it("brings the ones the files describe, without repeating the core's", () => {
    expect(language("Tidespeech")).toMatchObject({ category: "exotic", script: "Wavemarks", speakers: "merfolk, sailors", description: "Sung more than spoken.\n\nDialects: Ebb, Flow." });
    expect(language("Elvish")).toBeUndefined();
    expect(r.counts.language).toBe(3);
  });

  it("makes an entry for a language something gives and nothing describes", () => {
    expect(language("Moth Song")).toMatchObject({ category: "rare", speakers: "Mothfolk", tags: ["HB"] });
    expect(language("Knotwork")).toBeDefined();
    expect(language("Common")).toBeUndefined();
  });

  it("gives 2014 species the languages their text doesn't spell out", () => {
    const race = (name: string, more: object) => ({ name, source: "HB", size: ["M"], speed: 30, entries: [{ type: "entries", name: "Bite", entries: ["1d6 piercing."] }], ...more });
    const old = convertDataFiles([{ race: [race("Echo", { languageProficiencies: [{ common: true, auran: true }] }), race("Drifter", { lineage: "HB" }), race("Mute", {})] }], Pack.parse(srd51));
    const given = (name: string) => old.pack.content.flatMap((e) => (e.kind === "species" && e.name === name ? e.traits.flatMap((x) => (x.languages ? [x.languages] : [])) : []));
    expect(given("Echo")).toEqual([{ fixed: ["Common", "Auran"] }]);
    expect(given("Drifter")).toMatchObject([{ fixed: ["Common"], choose: { count: 1 } }]);
    expect(given("Mute")).toEqual([]);
  });

  it("offers a book's own languages in a background's choice", () => {
    const bg = r.pack.content.find((e) => e.kind === "background");
    expect(bg).toMatchObject({ languages: { choose: { count: 1, from: ["Elvish", "Tidespeech", "Knotwork"] } } });
  });
});
