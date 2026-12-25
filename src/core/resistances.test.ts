import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import srd51 from "../../packs/srd-5-1/pack.json";
import { levelUp, newCharacter } from "./character";
import { setToggle, toggleFeatures } from "./play";
import { ContentRegistry } from "./registry";
import { resistances, resistancesIn } from "./resistances";
import { Pack } from "./schema";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const old = ContentRegistry.from([Pack.parse(srd51)]);

describe("resistances", () => {
  it("reads both editions' wording, and leaves passing ones out", () => {
    expect(resistancesIn("You have Resistance to Poison damage. You also have Advantage on saving throws.")).toEqual(["poison"]);
    expect(resistancesIn("You have advantage on saving throws against poison, and you have resistance against poison damage.")).toEqual(["poison"]);
    expect(resistancesIn("You have Resistance to Necrotic damage and Radiant damage.")).toContain("necrotic");
    expect(resistancesIn("While wearing this ring, you have Resistance to Fire damage.")).toEqual(["fire"]);
    expect(resistancesIn("Until the end of your next turn, you have Resistance to Cold damage.")).toEqual([]);
    expect(resistancesIn("You have Resistance to the damage type determined by your ancestry.")).toEqual([]);
  });
  it("a feature that's switched on counts only while it is", () => {
    let c = levelUp(newCharacter("T"), "srd-5-2:barbarian", reg);
    expect(resistances(c, reg)).toEqual([]);
    c = setToggle(c, toggleFeatures(c, reg).find((x) => x.name === "Rage")!.id, true);
    expect(resistances(c, reg)).toEqual(["bludgeoning", "piercing", "slashing"]);
  });
  it("species traits and conditions", () => {
    const dwarf = (r: ContentRegistry) => ({
      ...levelUp(newCharacter("T"), r.all("class").find((x) => x.name === "Fighter")!.ref, r),
      speciesRef: r.all("species").find((s) => s.name === "Dwarf")!.ref,
    });
    expect(resistances(dwarf(reg), reg)).toEqual(["poison"]);
    expect(resistances(dwarf(old), old)).toEqual(["poison"]);
    const c = newCharacter("T");
    expect(resistances({ ...c, play: { ...c.play, conditions: [reg.all("condition").find((x) => x.name === "Petrified")!.ref] } }, reg)).toEqual(["all"]);
  });
});
