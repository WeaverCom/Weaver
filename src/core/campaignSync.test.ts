import { describe, expect, it } from "vitest";
import { newCharacter, type Character } from "./character";
import { newCampaign, parseCampaignFile, campaignFile, touch, type Campaign } from "./campaign";
import { folderTransport, syncCampaign, type CampaignCursor } from "./campaignSync";
import { newIdentity } from "./identity";
import { newCampaignKey, seal } from "./seal";
import { memoryStore } from "./sync";
import { inbox, send, setBond } from "./party";

const later = (iso: string, s = 1) => new Date(Date.parse(iso) + s * 1000).toISOString();

async function setup() {
  const dmId = await newIdentity();
  const playerId = await newIdentity();
  const folder = memoryStore();
  const tr = folderTransport(folder);
  let dm: Campaign = { ...newCampaign("Tuesday", "5e-2024"), link: { kind: "folder", name: "Tuesday", key: newCampaignKey(), dmKey: dmId.signing.publicKey } };
  dm = { ...dm, sessions: [{ id: "s", date: "2026-01-01", title: "One", notes: "secret twist" }] };
  const player = { ...parseCampaignFile(campaignFile(dm)), updatedAt: "2000-01-01T00:00:00.000Z" };
  return { dmId, playerId, folder, tr, dm, player };
}

describe("campaign sync", () => {
  it("rules reach the player encrypted and signed; characters reach the GM's party", async () => {
    const s = await setup();
    const { dmId: D, playerId: P, tr: T, folder: F } = s;
    let dm = s.dm;
    let player = s.player;
    let dmCursor: CampaignCursor | undefined;
    let r = await syncCampaign(T, dm, { signer: D.signing });
    dmCursor = r.cursor;
    expect(F.files["campaign.json"]).not.toContain("secret twist");
    expect(F.files["campaign.json"]).not.toContain("Tuesday");

    dm = touch({ ...dm, rules: { ...dm.rules, startingLevel: 3 } });
    r = await syncCampaign(T, dm, { signer: D.signing, cursor: dmCursor });
    dmCursor = r.cursor;

    const hero: Character = { ...newCharacter("Mira"), campaignId: dm.id };
    const pr = await syncCampaign(T, player, { signer: P.signing, mine: [hero] });
    expect(pr.campaign?.rules.startingLevel).toBe(3);
    player = pr.campaign!;

    const back = await syncCampaign(T, dm, { signer: D.signing, cursor: dmCursor });
    expect(back.campaign?.party.map((x) => x.name)).toEqual(["Mira"]);
    expect(back.campaign?.keys[hero.id]).toBe(P.signing.publicKey);
    dm = back.campaign!;

    // Unchanged character: nothing is sent again.
    expect((await syncCampaign(T, player, { signer: P.signing, mine: [hero], cursor: pr.cursor })).sent).toBe(0);
  });

  it("what one player sends another reaches them through the GM's device in one round, secrets kept back", async () => {
    const s = await setup();
    const { dmId: D, playerId: P, tr: T } = s;
    const other = await newIdentity();
    let r = await syncCampaign(T, s.dm, { signer: D.signing });
    const a: Character = { ...newCharacter("Blair"), campaignId: s.dm.id };
    const b: Character = { ...newCharacter("Toren"), campaignId: s.dm.id };
    const sentA = send(setBond(a, b.id, { label: "secret crush", share: "gm" }), { to: b.id, kind: "note", text: "Meet me at dawn." });
    await syncCampaign(T, s.player, { signer: P.signing, mine: [sentA] });
    await syncCampaign(T, s.player, { signer: other.signing, mine: [b] });
    // The GM's campaign didn't change, but the party did: the board goes out anyway.
    r = await syncCampaign(T, s.dm, { signer: D.signing, cursor: r.cursor });
    expect(r.sent).toBe(1);
    const toren = await syncCampaign(T, s.player, { signer: other.signing, mine: [b] });
    const board = toren.campaign!.board;
    expect(inbox(b, board).map((o) => o.text)).toEqual(["Meet me at dawn."]);
    expect(JSON.stringify(board)).not.toContain("crush");
    // Nothing new: the GM doesn't write again.
    expect((await syncCampaign(T, r.campaign!, { signer: D.signing, cursor: r.cursor })).sent).toBe(0);
  });

  it("players ignore rules not signed by the GM", async () => {
    const { tr, folder, player, playerId } = await setup();
    const forger = await newIdentity();
    const fake = { ...player, name: "Hacked", updatedAt: later(new Date().toISOString(), 60) };
    folder.files["campaign.json"] = await seal(fake, { key: player.link!.key, signer: forger.signing });
    const r = await syncCampaign(tr, player, { signer: playerId.signing });
    expect(r.campaign).toBeUndefined();
    expect(r.notices).toEqual([{ kind: "rejected-rules" }]);
  });

  it("the GM keeps the first device's copy and reports one signed by someone else", async () => {
    const { tr, folder, dm, dmId, playerId } = await setup();
    const hero: Character = { ...newCharacter("Mira"), campaignId: dm.id };
    await syncCampaign(tr, { ...dm, role: "player" }, { signer: playerId.signing, mine: [hero] });
    let r = await syncCampaign(tr, dm, { signer: dmId.signing });
    const pinned = r.campaign!;
    const intruder = await newIdentity();
    folder.files[`characters/${hero.id}.json`] = await seal({ ...hero, name: "Evil Mira", updatedAt: later(hero.updatedAt, 10) }, { key: dm.link!.key, signer: intruder.signing });
    r = await syncCampaign(tr, pinned, { signer: dmId.signing, cursor: r.cursor });
    expect(r.campaign).toBeUndefined();
    expect(r.notices[0]).toMatchObject({ kind: "rejected-character", signer: intruder.signing.publicKey });
    expect(pinned.party[0].name).toBe("Mira");
  });

  it("a character the player removes leaves the GM's party", async () => {
    const { tr, dm, dmId, playerId, player } = await setup();
    const hero: Character = { ...newCharacter("Mira"), campaignId: dm.id };
    const p1 = await syncCampaign(tr, player, { signer: playerId.signing, mine: [hero] });
    let r = await syncCampaign(tr, dm, { signer: dmId.signing });
    const withHero = r.campaign!;
    expect(withHero.party).toHaveLength(1);
    await syncCampaign(tr, player, { signer: playerId.signing, mine: [], gone: [hero.id], cursor: p1.cursor });
    r = await syncCampaign(tr, withHero, { signer: dmId.signing, cursor: r.cursor });
    expect(r.campaign?.party).toEqual([]);
  });
});
