import { describe, expect, it } from "vitest";
import { kindTree } from "../../core/lore";
import { TYPE_ICONS } from "./icons";
import { suggestedKinds, suggestedTypes } from "./WorldView";

describe("suggested kinds", () => {
  it("have icons the GM can pick, distinct names, and sorts under their kind", () => {
    const types = suggestedTypes();
    expect(types.every((ty) => ty.icon in TYPE_ICONS)).toBe(true);
    expect(new Set(types.map((ty) => ty.name)).size).toBe(types.length);
    const names = kindTree(types).map(({ type, depth }) => `${"-".repeat(depth)}${type.name}`);
    for (const n of ["People", "-NPCs", "-Bosses", "Places", "-Regions", "-Districts", "Maps", "-Battle maps", "Quests"]) expect(names).toContain(n);
    expect(suggestedKinds().length).toBe(types.filter((ty) => !ty.parentTypeId).length);
  });
});
