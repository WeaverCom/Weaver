import { describe, expect, it } from "vitest";
import { Campaign, newCampaign } from "./campaign";
import { newCharacter } from "./character";
import { findInWorlds } from "./worldSearch";

const entry = (id: string, name: string, mode: "everyone" | "hidden") => ({ id, typeId: "place", name, fields: [], pins: [], links: [], tags: [], reveal: { mode }, dmNote: "" });
const campaign = (role: "dm" | "player") => {
  const base = newCampaign("The Drowned Bell", "5e-2024");
  return Campaign.parse({
    ...base,
    role,
    lore: {
      ...base.lore,
      types: [{ id: "place", name: "Places", icon: "castle" }],
      entries: [entry("a", "Old Bellmouth", "everyone"), entry("b", "Bell crypt", "hidden"), entry("c", "Mill", "everyone")],
    },
  });
};

describe("finding world entries by name", () => {
  it("shows the GM every match, names that start with it first", () => {
    expect(findInWorlds([campaign("dm")], [], "bell").map((x) => x.name)).toEqual(["Bell crypt", "Old Bellmouth"]);
    expect(findInWorlds([campaign("dm")], [], "b")).toEqual([]);
  });

  it("shows a player only what was revealed to their characters", () => {
    const c = campaign("player");
    const mine = { ...newCharacter("Aria", "5e-2024"), campaignId: c.id };
    expect(findInWorlds([c], [mine], "bell").map((x) => x.name)).toEqual(["Old Bellmouth"]);
  });
});
