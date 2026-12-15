import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import { newManifest, template } from "./authoring";
import { spellsOfClass, spellUses } from "./spellUsers";

const core = Pack.parse(srd);
const reg = ContentRegistry.from([core]);
const spell = (id: string) => reg.getKind(`srd-5-2:${id}`, "spell")!;

/** A book that adds a class casting from the wizard's list, a class that lists a core spell by name, and a feat giving it. */
const book = Pack.parse({
  manifest: newManifest("book", "Book", "5e-2024"),
  content: [
    { ...template("class", "spellblade"), name: "Spellblade", spellList: ["fireball"] },
    {
      ...template("subclass", "arcane-knight", { classRef: "srd-5-2:fighter" }),
      name: "Arcane Knight",
      spellcasting: { ability: "int", progression: "third", cantrips: Array(20).fill(2), prepared: Array(20).fill(3), spellListRef: "srd-5-2:wizard" },
    },
    { ...template("feat", "fire-touched"), name: "Fire Touched", grantedSpells: [{ level: 1, spells: ["srd-5-2:fireball"], kind: "innate" }] },
  ],
});

describe("who can use a spell", () => {
  it("reads the class lists from the packs' data", () => {
    const uses = spellUses(spell("fireball"), reg);
    expect(uses.lists.map((u) => u.name)).toEqual(["Sorcerer", "Wizard"]);
    expect(uses.granted.map((u) => [u.name, u.parent, u.level, u.kind])).toContainEqual(["Fiend Patron", "Warlock", 5, "prepared"]);
  });

  it("adds what other books say: classes listing it by name, subclasses using another list, feats giving it", () => {
    const both = ContentRegistry.from([core, book]);
    const uses = spellUses(both.getKind("srd-5-2:fireball", "spell")!, both);
    expect(uses.lists.map((u) => u.name)).toEqual(["Sorcerer", "Spellblade", "Wizard"]);
    expect(uses.through.map((u) => [u.name, u.parent, u.list])).toEqual([["Arcane Knight", "Fighter", "Wizard"]]);
    expect(uses.granted.map((u) => u.name)).toContain("Fire Touched");
  });

  it("names a class a spell lists even when no enabled pack has it", () => {
    const odd = { ...spell("fireball"), classRefs: [...spell("fireball").classRefs, "artificer"] };
    expect(spellUses(odd, reg).lists.map((u) => u.name)).toContain("Artificer");
  });

  it("collects a class's spells: its list plus what it and its subclasses give", () => {
    const warlock = spellsOfClass("srd-5-2:warlock", reg);
    expect(warlock.has("srd-5-2:eldritch-blast")).toBe(true);
    expect(warlock.has("srd-5-2:fireball")).toBe(true); // Fiend Patron
    expect(spellsOfClass("srd-5-2:barbarian", reg).size).toBe(0);
  });
});
