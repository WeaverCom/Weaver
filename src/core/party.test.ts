import { describe, expect, it } from "vitest";
import srd from "../../packs/srd-5-2/pack.json";
import { type Character, levelUp, newCharacter } from "./character";
import { newCampaign, sharedCampaign } from "./campaign";
import { answer, inbox, partyBoard, recall, send, setBond, settle, visibleTies } from "./party";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const hero = (name: string, patch: Partial<Character> = {}): Character => ({ ...newCharacter(name), ...patch });

describe("party", () => {
  it("keeps 'only me and the GM' off the shared board, and shows each tie only to who may see it", () => {
    let a = hero("Blair");
    const b = hero("Toren");
    const c = hero("Mira");
    a = setBond(a, b.id, { nickname: "Big Guy", nicknameShare: "them", label: "trusts", share: "party" });
    a = setBond(a, c.id, { label: "suspects a spy", note: "Saw her with the cult.", share: "gm" });
    const board = sharedCampaign({ ...newCampaign("Fen", a.ruleset), party: [a, b, c] }).board;
    // The secret never leaves the GM's device.
    expect(JSON.stringify(board)).not.toContain("spy");
    expect(board.bonds).toHaveLength(1);
    // Toren sees his nickname and the trust; Mira sees only the trust.
    const toren = visibleTies({ board }, new Set([b.id]));
    expect(toren).toEqual([{ from: a.id, to: b.id, nickname: "Big Guy", label: "trusts", note: "" }]);
    expect(visibleTies({ board }, new Set([c.id]))).toEqual([{ from: a.id, to: b.id, label: "trusts", note: "" }]);
    // Blair sees her own secret, from her own character; the GM sees everything.
    expect(visibleTies({ board, mine: [a] }, new Set([a.id])).find((x) => x.to === c.id)).toMatchObject({ label: "suspects a spy", secret: true });
    expect(visibleTies({ party: [a, b, c] }, "dm")).toHaveLength(2);
    // Seeing as Mira, the GM gets what Mira gets.
    expect(visibleTies({ party: [a, b, c] }, new Set([c.id]))).toEqual([{ from: a.id, to: b.id, label: "trusts", note: "" }]);
  });

  it("hands an item over without duplicating or losing it", () => {
    let a = hero("Blair", { inventory: [{ id: "rope", name: "Rope", quantity: 2, equipped: false, attuned: false, notes: "", modifiers: [] }] });
    let b = hero("Toren");
    a = send(a, { to: b.id, kind: "item", itemId: "rope", quantity: 1 });
    expect(a.inventory[0].quantity).toBe(1);
    let board = partyBoard([a, b]);
    const [offer] = inbox(b, board);
    expect(offer).toMatchObject({ from: a.id, item: { name: "Rope", quantity: 1 } });
    b = answer(b, offer, true, reg);
    // Taking twice does nothing.
    expect(answer(b, offer, true, reg)).toBe(b);
    expect(b.inventory.map((e) => e.name)).toEqual(["Rope"]);
    expect(inbox(b, partyBoard([a, b]))).toEqual([]);
    board = partyBoard([a, b]);
    a = settle(a, board);
    expect(a.party.outbox).toEqual([]);
    expect(a.inventory[0].quantity).toBe(1);
    expect(settle(a, board)).toBe(a);
  });

  it("gives gold back when it's turned down, and can't give more than there is", () => {
    let a = hero("Blair", { coins: { pp: 0, gp: 30, ep: 0, sp: 0, cp: 0 } });
    let b = hero("Toren");
    expect(send(a, { to: b.id, kind: "gold", gp: 31 })).toBe(a);
    a = send(a, { to: b.id, kind: "gold", gp: 20 });
    expect(a.coins.gp).toBe(10);
    b = answer(b, inbox(b, partyBoard([a, b]))[0], false, reg);
    expect(b.coins.gp).toBe(0);
    a = settle(a, partyBoard([a, b]));
    expect(a.coins.gp).toBe(30);
    // Gold can't be called back (the answer may be on its way); a note can.
    a = send(a, { to: b.id, kind: "gold", gp: 5 });
    expect(recall(a, a.party.outbox[0].id)).toBe(a);
    a = send(a, { to: b.id, kind: "note", text: "Meet me at dawn." });
    expect(recall(a, a.party.outbox[1].id).party.outbox).toHaveLength(1);
  });

  it("brings healing and inspiration when taken", () => {
    const a = send(send(hero("Blair"), { to: "t", kind: "heal", amount: 5 }), { to: "t", kind: "inspiration" });
    let b = levelUp(hero("Toren", { id: "t" }), "srd-5-2:fighter", reg);
    b = { ...b, play: { ...b.play, hpCurrent: 0 } };
    for (const o of inbox(b, partyBoard([a, b]))) b = answer(b, o, true, reg);
    expect(b.play.heroicInspiration).toBe(true);
    expect(b.play.hpCurrent).toBeGreaterThan(0);
  });
});
