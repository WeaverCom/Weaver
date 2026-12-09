import { describe, expect, it } from "vitest";
import { newCharacter, type Character } from "./character";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import { declinedChoices, mixedEntries, mixStatus } from "./mixing";
import srd52 from "../../packs/srd-5-2/pack.json";
import srd51 from "../../packs/srd-5-1/pack.json";

const both = ContentRegistry.from([Pack.parse(srd52), Pack.parse(srd51)]);
const only2024 = both.withListing((id) => id === "srd-5-2");

describe("mixing editions", () => {
  it("lists only the character's edition but still resolves the other one", () => {
    expect(only2024.all("class").every((c) => c.packId === "srd-5-2")).toBe(true);
    expect(only2024.get("srd-5-1:wizard")?.name).toBe("Wizard");
    expect(only2024.search("wizard", "class").map((c) => c.packId)).toEqual(["srd-5-2"]);
  });

  it("finds entries from another edition, wherever the character uses them", () => {
    const c: Character = {
      ...newCharacter("Mira", "5e-2024"),
      classes: [
        { classRef: "srd-5-2:bard", level: 3 },
        { classRef: "srd-5-1:wizard", level: 1 },
      ],
      spells: [{ ref: "srd-5-1:magic-missile", source: "srd-5-1:wizard", kind: "prepared" }],
    };
    const mixed = mixedEntries(c, both);
    expect(mixed.map((m) => [m.ref, m.ruleset])).toEqual([
      ["srd-5-1:magic-missile", "5e-2014"],
      ["srd-5-1:wizard", "5e-2014"],
    ]);
    expect(mixedEntries({ ...newCharacter("Pure", "5e-2024"), classes: [{ classRef: "srd-5-2:bard", level: 1 }] }, both)).toEqual([]);
  });

  it("waits for the GM until decided", () => {
    expect(mixStatus({}, "mira", "srd-5-1:wizard")).toBe("pending");
    expect(mixStatus({ mira: { "srd-5-1:wizard": "declined" } }, "mira", "srd-5-1:wizard")).toBe("declined");
  });

  it("a declined entry reopens the step it was chosen in", () => {
    const c: Character = {
      ...newCharacter("Mira", "5e-2024"),
      classes: [
        { classRef: "srd-5-2:bard", level: 3 },
        { classRef: "srd-5-1:wizard", level: 1 },
      ],
      spells: [{ ref: "srd-5-1:magic-missile", source: "srd-5-1:wizard", kind: "prepared" }],
    };
    expect(declinedChoices(c, both, {})).toEqual([]);
    const open = declinedChoices(c, both, { [c.id]: { "srd-5-1:magic-missile": "declined", "srd-5-1:wizard": "approved" } });
    expect(open.map((o) => [o.id, o.section])).toEqual([["declined:srd-5-1:magic-missile", "spells"]]);
  });
});
