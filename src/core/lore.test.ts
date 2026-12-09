import { describe, expect, it } from "vitest";
import { newEntry, playerView, revealed, shareableLore, starterTypes, type Lore, type RevealContext } from "./lore";
import { campaignFile, newCampaign, parseCampaignFile } from "./campaign";

const [npc] = starterTypes([{ name: "Person", icon: "user", fields: ["Role", "Secret"] }]);
const ctx = (over: Partial<RevealContext> = {}): RevealContext => ({ characters: [{ id: "mira", level: 3, roles: { home: "Waterdeep" } }], flags: {}, session: 2, entries: [], ...over });

describe("revealing the world", () => {
  it("hidden, everyone and chosen characters", () => {
    expect(revealed({ mode: "hidden" }, ctx())).toBe(false);
    expect(revealed({ mode: "everyone" }, ctx())).toBe(true);
    expect(revealed({ mode: "characters", ids: ["mira"] }, ctx())).toBe(true);
    expect(revealed({ mode: "characters", ids: ["bob"] }, ctx())).toBe(false);
  });

  it("conditions: flags, sessions, roles and levels (one character must meet all of its own)", () => {
    const rule = {
      mode: "when" as const,
      all: [
        { kind: "flag" as const, flagId: "met-baron" },
        { kind: "role" as const, roleId: "home", value: "waterdeep" },
      ],
    };
    expect(revealed(rule, ctx())).toBe(false);
    expect(revealed(rule, ctx({ flags: { "met-baron": true } }))).toBe(true);
    const two = ctx({
      characters: [
        { id: "a", level: 1, roles: { home: "Waterdeep" } },
        { id: "b", level: 5, roles: {} },
      ],
    });
    expect(
      revealed(
        {
          mode: "when",
          all: [
            { kind: "role", roleId: "home", value: "Waterdeep" },
            { kind: "level", min: 5 },
          ],
        },
        two,
      ),
    ).toBe(false);
    expect(revealed({ mode: "when", all: [{ kind: "session", min: 3 }] }, ctx())).toBe(false);
    expect(revealed({ mode: "when", all: [{ kind: "session", min: 2 }] }, ctx())).toBe(true);
    expect(revealed({ mode: "when", all: [] }, ctx())).toBe(false);
  });

  it("a player sees only revealed entries, fields and pins, and no GM notes", () => {
    const baron = { ...newEntry(npc, "Baron Vrell"), reveal: { mode: "everyone" as const }, dmNote: "vampire" };
    baron.fields[0].value = "Lord of the keep";
    baron.fields[1] = { ...baron.fields[1], value: "He is a vampire", reveal: { mode: "when", all: [{ kind: "flag", flagId: "f1" }] } };
    const crypt = { ...newEntry(npc, "The crypt"), reveal: { mode: "hidden" as const } };
    baron.pins = [{ id: "p", x: 10, y: 10, label: "Crypt", entryId: crypt.id, reveal: { mode: "inherit" } }];
    const lore: Lore = { types: [npc], entries: [baron, crypt], flags: [{ id: "f1", name: "Learned the truth", on: false }] };
    const seen = playerView(lore, ctx({ entries: lore.entries }));
    expect(seen.entries.map((e) => e.name)).toEqual(["Baron Vrell"]);
    expect(seen.entries[0].fields.map((f) => f.value)).toEqual(["Lord of the keep"]);
    expect(seen.entries[0].pins).toEqual([]);
    expect(seen.entries[0].dmNote).toBe("");
    const later = playerView(lore, ctx({ entries: lore.entries, flags: { f1: true } }));
    expect(later.entries[0].fields.map((f) => f.value)).toEqual(["Lord of the keep", "He is a vampire"]);
  });

  it("hidden things, GM notes and flag names never leave the GM's device", () => {
    const c = newCampaign("T", "5e-2024");
    const open = { ...newEntry(npc, "Innkeeper"), reveal: { mode: "everyone" as const }, dmNote: "secret note" };
    const secret = { ...newEntry(npc, "Hidden villain"), reveal: { mode: "hidden" as const } };
    c.lore = { types: [npc], entries: [open, secret], flags: [{ id: "f", name: "Villain unmasked", on: true }] };
    const text = campaignFile(c);
    expect(text).not.toContain("Hidden villain");
    expect(text).not.toContain("secret note");
    expect(text).not.toContain("Villain unmasked");
    expect(parseCampaignFile(text).lore.flags).toEqual([{ id: "f", name: "", on: true }]);
    expect(shareableLore(c.lore).entries.map((e) => e.name)).toEqual(["Innkeeper"]);
  });
});
