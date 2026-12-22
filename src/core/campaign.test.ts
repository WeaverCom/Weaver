import { describe, expect, it } from "vitest";
import { newCharacter } from "./character";
import {
  applyCampaignRules,
  campaignAbilityMethods,
  campaignHpMethods,
  campaignAllowsPack,
  campaignFile,
  CampaignFileError,
  joinCampaign,
  mergeParty,
  newCampaign,
  parseCampaignFile,
} from "./campaign";

describe("campaigns", () => {
  it("shares rules and who's in the party, but no character sheets or session notes", () => {
    const c = newCampaign("Tuesday group", "5e-2024");
    c.rules.allowedPacks = ["local-xyz"];
    c.party = [newCharacter("Mira")];
    c.sessions = [{ id: "s1", date: "2026-01-01", title: "One", notes: "secret GM notes" }];
    const text = campaignFile(c);
    expect(text).not.toContain("secret GM notes");
    const joined = parseCampaignFile(text);
    expect(joined.party).toEqual([]);
    expect(joined.board.members.map((m) => m.name)).toEqual(["Mira"]);
    expect(joined.role).toBe("player");
    expect(joined.rules.allowedPacks).toEqual(["local-xyz"]);
    expect(joined.id).toBe(c.id);
  });

  it("rejects other files", () => {
    expect(() => parseCampaignFile("{}")).toThrow(CampaignFileError);
    expect(() => parseCampaignFile("nope")).toThrow(CampaignFileError);
  });

  it("limits packs and ability methods only when the GM set a limit", () => {
    const c = newCampaign("x", "5e-2024");
    expect(campaignAllowsPack(c, "anything", "srd-5-2")).toBe(true);
    c.rules.allowedPacks = ["a"];
    expect(campaignAllowsPack(c, "a", "srd-5-2")).toBe(true);
    expect(campaignAllowsPack(c, "srd-5-2", "srd-5-2")).toBe(true);
    expect(campaignAllowsPack(c, "b", "srd-5-2")).toBe(false);
    expect(campaignAbilityMethods(c)).toEqual(["point-buy", "standard-array", "manual"]);
    c.rules.abilityMethods = ["standard-array"];
    expect(campaignAbilityMethods(c)).toEqual(["standard-array"]);
  });

  it("adds party members and only replaces them with newer copies", () => {
    const c = newCampaign("x", "5e-2024");
    const mira = { ...newCharacter("Mira"), updatedAt: "2026-01-02T00:00:00.000Z" };
    const r1 = mergeParty(c, [mira]);
    expect(r1.added).toBe(1);
    expect(r1.campaign.party[0].campaignId).toBe(c.id);
    const r2 = mergeParty(r1.campaign, [{ ...mira, name: "Old", updatedAt: "2026-01-01T00:00:00.000Z" }]);
    expect(r2.skipped).toBe(1);
    const r3 = mergeParty(r1.campaign, [{ ...mira, name: "Mira lvl 2", updatedAt: "2026-01-03T00:00:00.000Z" }]);
    expect(r3.updated).toBe(1);
    expect(r3.campaign.party[0].name).toBe("Mira lvl 2");
  });

  it("re-joining updates the rules but never replaces the GM's own campaign", () => {
    const dm = newCampaign("x", "5e-2024");
    const shared = parseCampaignFile(campaignFile({ ...dm, rules: { ...dm.rules, startingLevel: 3 } }));
    expect(joinCampaign(dm, shared)).toBe(dm);
    const player = { ...shared, rules: { ...shared.rules, startingLevel: 1 } };
    expect(joinCampaign(player, shared).rules.startingLevel).toBe(3);
  });
});

describe("structured house rules", () => {
  it("limit hit point methods and set carrying rules, changing nothing when already followed", () => {
    const camp = newCampaign("Table", "5e-2024");
    const ch = newCharacter("P");
    expect(applyCampaignRules(ch, camp)).toBe(ch);
    expect(applyCampaignRules(ch, undefined)).toBe(ch);
    expect(campaignHpMethods(camp)).toEqual(["average", "rolled", "max"]);
    const strict = { ...camp, rules: { ...camp.rules, hpMethods: ["rolled" as const], encumbrance: "variant" as const } };
    const ruled = applyCampaignRules(ch, strict);
    expect([ruled.hp.method, ruled.encumbrance]).toEqual(["rolled", "variant"]);
    expect(applyCampaignRules(ruled, strict)).toBe(ruled);
  });
});
