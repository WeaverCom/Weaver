import { describe, expect, it } from "vitest";
import { CHARACTER_RECORD, newCharacter, type Character } from "./character";
import { CAMPAIGN_RECORD, newCampaign, parseCampaignFile, campaignFile, touch, type Campaign } from "./campaign";
import { folderTransport, syncCampaign, type CampaignCursor } from "./campaignSync";
import { newIdentity } from "./identity";
import { newCampaignKey, seal } from "./seal";
import { memoryStore } from "./sync";
import { answer, inbox, send, setBond, settle } from "./party";
import { ContentRegistry } from "./registry";
import { oldestReader } from "./versions";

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

  it("an item given on one device arrives on another, and comes back when it's turned down", async () => {
    const { dmId: D, playerId: P, tr: T, dm, player } = await setup();
    const O = await newIdentity();
    const reg = ContentRegistry.from([]);
    // Each device has its own copy of the campaign, and remembers what it last saw.
    let gm: { campaign: Campaign; cursor?: CampaignCursor } = { campaign: dm };
    const gmSyncs = async () => {
      const r = await syncCampaign(T, gm.campaign, { signer: D.signing, cursor: gm.cursor });
      gm = { campaign: r.campaign ?? gm.campaign, cursor: r.cursor };
    };
    const device = (signer: typeof P.signing) => {
      let campaign = player;
      let cursor: CampaignCursor | undefined;
      return async (c: Character) => {
        const r = await syncCampaign(T, campaign, { signer, mine: [c], cursor });
        campaign = r.campaign ?? campaign;
        cursor = r.cursor;
        return campaign.board;
      };
    };
    const blairs = device(P.signing);
    const torens = device(O.signing);
    // A change made later than the last one, however fast the test runs.
    let clock = new Date().toISOString();
    const now = (c: Character): Character => ({ ...c, updatedAt: (clock = later(clock)) });
    const arrows = { id: "arrows", name: "Arrow", quantity: 20, equipped: false, attuned: false, notes: "", modifiers: [] };
    let blair: Character = { ...newCharacter("Blair"), campaignId: dm.id, inventory: [arrows] };
    let toren: Character = { ...newCharacter("Toren"), campaignId: dm.id };
    const carried = (c: Character) => c.inventory.reduce((n, e) => n + e.quantity, 0);
    await gmSyncs();

    for (const accepted of [true, false]) {
      const [had, got] = [carried(blair), carried(toren)];
      blair = now(send(blair, { to: toren.id, kind: "item", itemId: "arrows", quantity: 5 }));
      expect(carried(blair)).toBe(had - 5);
      await blairs(blair);
      await torens(toren);
      await gmSyncs();
      const [offer] = inbox(toren, await torens(toren));
      expect(offer).toMatchObject({ from: blair.id, item: { name: "Arrow", quantity: 5 } });
      toren = now(answer(toren, offer, accepted, reg));
      await torens(toren);
      await gmSyncs();
      blair = now(settle(blair, await blairs(blair)));
      expect(blair.party.outbox).toEqual([]);
      expect([carried(blair), carried(toren)]).toEqual(accepted ? [had - 5, got + 5] : [had, got]);
      // Taken or not, it isn't offered twice.
      await blairs(blair);
      await gmSyncs();
      expect(inbox(toren, await torens(toren))).toEqual([]);
    }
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

  describe("people on different releases", () => {
    /** What a Weaver one format ahead would save: something new in it, and the oldest format that can read it. */
    const ahead = <T extends { v: number }>(record: T, readableFrom = record.v) => ({ ...record, v: record.v + 1, readableFrom, somethingNew: { kept: true } });

    it("a player still gets the campaign of a GM with a newer Weaver, without what's new, and in full once updated", async () => {
      const { dmId: D, playerId: P, tr: T, dm, player } = await setup();
      const shared = { ...dm, role: "player", description: "Rain over the harbor.", updatedAt: "2026-05-01T00:00:00.000Z" };
      await T.writeCampaign(await seal(ahead(shared), { key: dm.link!.key, signer: D.signing }));
      const r = await syncCampaign(T, player, { signer: P.signing });
      expect(r.notices).toEqual([]);
      expect(r.campaign).toMatchObject({ description: "Rain over the harbor.", v: CAMPAIGN_RECORD.current });
      expect(r.cursor.ahead).toBe(CAMPAIGN_RECORD.current);
      // The same campaign isn't read twice…
      expect((await syncCampaign(T, r.campaign!, { signer: P.signing, cursor: r.cursor })).received).toBe(0);
      // …until this Weaver is a newer one than the one that left something out.
      const updated = await syncCampaign(T, r.campaign!, { signer: P.signing, cursor: { ...r.cursor, ahead: CAMPAIGN_RECORD.current - 1 } });
      expect(updated.received).toBe(1);
    });

    it("a GM still gets the character of a player with a newer Weaver, and never writes it back", async () => {
      const { dmId: D, playerId: P, tr: T, dm, folder } = await setup();
      const hero: Character = { ...newCharacter("Mira"), campaignId: dm.id };
      await T.writeCharacter(hero.id, await seal(ahead(hero), { key: dm.link!.key, signer: P.signing }));
      const before = JSON.stringify(Object.entries(folder.files).filter(([k]) => k.includes(hero.id)));
      const r = await syncCampaign(T, dm, { signer: D.signing });
      expect(r.campaign!.party.map((x) => x.name)).toEqual(["Mira"]);
      expect(JSON.stringify(Object.entries(folder.files).filter(([k]) => k.includes(hero.id)))).toBe(before);
      const updated = await syncCampaign(T, r.campaign!, { signer: D.signing, cursor: { ...r.cursor, ahead: CHARACTER_RECORD.current - 1 } });
      expect(updated.received).toBe(1);
      // Still ahead of this one, so it stays marked.
      expect(updated.cursor.ahead).toBe(CHARACTER_RECORD.current);
    });

    it("everything saved says which formats can read it", () => {
      expect(newCharacter("Mira").readableFrom).toBe(oldestReader(CHARACTER_RECORD));
      expect(newCampaign("Tuesday", "5e-2024").readableFrom).toBe(oldestReader(CAMPAIGN_RECORD));
    });

    it("a change an older Weaver can't do without is still refused, and said", async () => {
      const { dmId: D, playerId: P, tr: T, dm, player } = await setup();
      const shared = { ...dm, role: "player", updatedAt: "2026-05-01T00:00:00.000Z" };
      await T.writeCampaign(await seal(ahead(shared, CAMPAIGN_RECORD.current + 1), { key: dm.link!.key, signer: D.signing }));
      const r = await syncCampaign(T, player, { signer: P.signing });
      expect(r.campaign).toBeUndefined();
      expect(r.notices).toEqual([{ kind: "newer", name: "Tuesday" }]);
    });
  });
});
