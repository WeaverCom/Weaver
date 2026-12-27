import { describe, expect, it } from "vitest";
import { newCampaign, type Campaign } from "./campaign";
import { folderTransport, syncCampaign } from "./campaignSync";
import { newIdentity } from "./identity";
import { holdsInvite, InviteError, inviteLink, invitedCampaign, readInvite, stillWaiting, WEBSITE } from "./invite";
import { newCampaignKey } from "./seal";
import { memoryStore } from "./sync";

const connected = (more: Partial<Campaign> = {}): Campaign => ({
  ...newCampaign("A Queda de Âmbar 🐉", "5e-2014"),
  link: { kind: "firebase", apiKey: "AIzaSyExampleExampleExample", projectId: "our-table-123", key: newCampaignKey(), dmKey: "ab".repeat(32) },
  ...more,
});

describe("invitation links", () => {
  it("bring the campaign's name, rules edition and way in, and nothing else about it", () => {
    const c = connected({ description: "The duke is the villain." });
    const link = inviteLink(c)!;
    expect(link.startsWith(`${WEBSITE}#join=`)).toBe(true);
    expect(readInvite(link)).toEqual({ id: c.id, name: c.name, ruleset: "5e-2014", link: c.link });
    // Rules edition, project and the rest: eight parts, none of them the description.
    expect(link.split("=")[1].split(".")).toHaveLength(8);
    // Short enough for a QR code a phone reads across a table.
    expect(link.length).toBeLessThan(250);
  });
  it("read from any address, in the middle of a message", () => {
    const c = connected();
    const link = inviteLink(c, "http://localhost:4173/?display=1#old")!;
    expect(link.startsWith("http://localhost:4173/#join=")).toBe(true);
    expect(readInvite(`Join us! ${link}\nSee you Friday`).id).toBe(c.id);
    expect(holdsInvite("https://example.com/")).toBe(false);
  });
  it("only campaigns connected online have one", () => {
    expect(inviteLink(newCampaign("Alone", "5e-2024"))).toBeUndefined();
    expect(inviteLink({ ...connected(), link: { kind: "folder", name: "Tuesday" } })).toBeUndefined();
  });
  it("say what's wrong with a bad one", () => {
    const link = inviteLink(connected())!;
    expect(() => readInvite("hello")).toThrow(InviteError);
    // Cut anywhere, it's never taken for a whole one.
    for (let n = link.indexOf("=") + 2; n < link.length; n++) expect(() => readInvite(link.slice(0, n)), link.slice(0, n)).toThrow(/incomplete/);
    expect(() => readInvite(`${WEBSITE}#join=2.tx`)).toThrow(/newer Weaver/);
    expect(() => readInvite(`${WEBSITE}#join=1.tx.tName.t5e-2024.tshort.tNOT_A_PROJECT.t.t`)).toThrow(/incomplete/);
  });
  it("read at the end of a sentence", () => {
    const c = connected();
    expect(readInvite(`Here: ${inviteLink(c)}.`).link).toEqual(c.link);
  });
  it("the first round brings the GM's rules, signed by the key in the link", async () => {
    const gm = await newIdentity();
    const player = await newIdentity();
    const c = connected();
    const mine: Campaign = { ...c, link: { ...c.link!, dmKey: gm.signing.publicKey }, role: "dm", description: "Rain over the harbor." };
    const tr = folderTransport(memoryStore());
    await syncCampaign(tr, mine, { signer: gm.signing });
    const joined = invitedCampaign(readInvite(inviteLink(mine)!));
    expect(stillWaiting(joined)).toBe(true);
    const r = await syncCampaign(tr, joined, { signer: player.signing });
    expect(r.campaign?.description).toBe("Rain over the harbor.");
    expect(stillWaiting(r.campaign!)).toBe(false);
  });
});
