import { describe, expect, it } from "vitest";
import { encode } from "uqr";
import srd from "../../packs/srd-5-2/pack.json";
import { type Campaign, newCampaign, touch } from "./campaign";
import { type CampaignCursor, syncCampaign } from "./campaignSync";
import { type Character, newCharacter } from "./character";
import { ContentRegistry } from "./registry";
import { Pack } from "./schema";
import { newCampaignKey, type Signer } from "./seal";
import { newIdentity } from "./identity";
import {
  checkSeat,
  isLocalAddress,
  newTableSecret,
  readAnswer,
  readOffer,
  readSdp,
  signSeat,
  TableCodeError,
  type TableAnswer,
  type TableOffer,
  tableKeys,
  transcript,
  writeAnswer,
  writeOffer,
  writeSdp,
} from "./tableCode";
import { freeHeroes, heroCard, TableHub, TableSeat, type Welcome } from "./tableHub";
import { NotThemError, type Port, shake, Wire } from "./tableWire";

const signer = async (): Promise<Signer> => (await newIdentity()).signing;
const ends = (n: number) => ({ ufrag: "aB+/", pwd: "0123456789abcdefghijkl", fingerprint: n.toString(16).padStart(2, "0").repeat(32), candidates: [{ address: `192.168.1.${n}`, port: 50_000 + n }] });
const offerOf = (gm: string, more: Partial<TableOffer> = {}): TableOffer => ({
  campaignId: "3f0c1f6e-1111-4222-8333-444455556666",
  campaign: "O Sino Afogado",
  ruleset: "5e-2024",
  gm,
  secret: newTableSecret(),
  ends: ends(1),
  ...more,
});
const answerOf = (player: string): TableAnswer => ({ player, name: "Ana", ends: ends(2) });

/** Two ends of a wire in memory. `tamper` sees and may change each piece on its way to the other side. */
function pipe(tamper: (d: Uint8Array, to: "a" | "b") => Uint8Array[] = (d) => [d]): { a: Port; b: Port; log: Uint8Array[] } {
  const log: Uint8Array[] = [];
  const side = () => ({ hear: undefined as ((d: Uint8Array) => void) | undefined, early: [] as Uint8Array[], ends: new Set<() => void>() });
  const s = { a: side(), b: side() };
  let open = true;
  const close = () => {
    if (!open) return;
    open = false;
    for (const x of [s.a, s.b]) for (const cb of x.ends) cb();
  };
  const port = (me: "a" | "b", other: "a" | "b"): Port => ({
    send: (d) => {
      log.push(d.slice());
      for (const x of tamper(d.slice(), other)) queueMicrotask(() => (s[other].hear ? s[other].hear!(x) : s[other].early.push(x)));
    },
    room: async () => undefined,
    onData: (cb) => {
      s[me].hear = cb;
      for (const d of s[me].early.splice(0)) cb(d);
    },
    onClose: (cb) => (open ? void s[me].ends.add(cb) : cb()),
    close,
  });
  return { a: port("a", "b"), b: port("b", "a"), log };
}
const soon = (ms = 30) => new Promise((r) => setTimeout(r, ms));

describe("the two codes", () => {
  it("say everything the other device needs, and fit a code people can scan", async () => {
    const [gm, ana] = [await signer(), await signer()];
    const offer = offerOf(gm.publicKey, {
      ends: {
        ...ends(1),
        candidates: [
          { address: "0a1b2c3d-1111-4222-8333-444455556666.local", port: 1 },
          { address: "10.0.0.7", port: 65_535 },
          { address: "fe80::1:2", port: 9 },
        ],
      },
    });
    const link = writeOffer(offer, "https://weavercom.github.io/?x#y");
    expect(link.startsWith("https://weavercom.github.io/#table=")).toBe(true);
    expect(encode(link, { ecc: "M" }).size).toBeLessThanOrEqual(73);
    const read = readOffer(`Join: ${link}`);
    expect(read).toMatchObject({ campaignId: offer.campaignId, campaign: "O Sino Afogado", ruleset: "5e-2024", gm: gm.publicKey });
    // The plainest address first.
    expect(read.ends.candidates[0]).toEqual({ address: "10.0.0.7", port: 65_535 });
    expect(read.ends.candidates.map((c) => c.address)).toContain("0a1b2c3d-1111-4222-8333-444455556666.local");
    const code = await writeAnswer(answerOf(ana.publicKey), read);
    expect(encode(code, { ecc: "M" }).size).toBeLessThanOrEqual(61);
    expect(await readAnswer(code, offer)).toEqual(answerOf(ana.publicKey));
    // Both sides are sure they mean the same two codes.
    expect(await transcript(read, answerOf(ana.publicKey))).toEqual(await transcript(offer, await readAnswer(code, offer)));
  });
  it("refuse what's cut short, made for another code, changed, or from a newer Weaver", async () => {
    const [gm, ana] = [await signer(), await signer()];
    const [offer, other] = [offerOf(gm.publicKey), offerOf(gm.publicKey)];
    const link = writeOffer(offer, "https://x/");
    expect(() => readOffer(link.slice(0, -4))).toThrow(TableCodeError);
    expect(() => readOffer("https://x/#join=1")).toThrow(/isn't a table/);
    expect(() => readOffer("https://x/#table=_w")).toThrow(/newer Weaver/);
    const code = await writeAnswer(answerOf(ana.publicKey), other);
    await expect(readAnswer(code, offer)).rejects.toThrow(/answers another/);
    const good = await writeAnswer(answerOf(ana.publicKey), offer);
    for (const at of [20, 60, good.length - 3]) {
      const swapped = `${good.slice(0, at)}${good[at] === "A" ? "B" : "A"}${good.slice(at + 1)}`;
      await expect(readAnswer(swapped, offer)).rejects.toThrow(TableCodeError);
    }
    await expect(readAnswer(link, offer)).rejects.toThrow(TableCodeError);
  });
  it("only lead to devices of the same network", async () => {
    for (const a of ["10.1.2.3", "172.20.10.2", "192.168.0.9", "169.254.1.1", "fe80::1", "fd00::5", "0a1b2c3d-1111-4222-8333-444455556666.local"]) expect(isLocalAddress(a), a).toBe(true);
    for (const a of ["8.8.8.8", "172.32.0.1", "127.0.0.1", "0.0.0.0", "2001:db8::1", "evil.local", "example.com", "10.1.2", "1.2.3.4.5", "::1"]) expect(isLocalAddress(a), a).toBe(false);
    const gm = await signer();
    expect(() => writeOffer(offerOf(gm.publicKey, { ends: { ...ends(1), candidates: [{ address: "8.8.8.8", port: 5 }] } }), "https://x/")).toThrow(/Wi-Fi/);
    // Written by hand to point somewhere else.
    const link = writeOffer(offerOf(gm.publicKey), "https://x/");
    const bytes = Uint8Array.from(atob(link.split("=")[1].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    bytes.set([8, 8, 8, 8], bytes.length - 6);
    expect(() =>
      readOffer(
        `#table=${btoa(String.fromCharCode(...bytes))
          .replace(/\+/g, "-")
          .replace(/\//g, "_")
          .replace(/=/g, "")}`,
      ),
    ).toThrow(TableCodeError);
  });
  it("become the text browsers read, and nothing can be slipped into it", () => {
    const e = ends(7);
    const sdp = writeSdp(e, "gm");
    expect(sdp).toContain("a=setup:actpass");
    expect(readSdp(sdp)).toEqual(e);
    expect(readSdp("a=candidate:1 1 tcp 1 192.168.1.2 9 typ host tcptype active\r\na=candidate:1 1 udp 1 192.168.1.2 9 typ srflx\r\n").candidates).toEqual([]);
  });
});

describe("between the two devices", () => {
  const pair = async () => {
    const [gm, ana] = [await signer(), await signer()];
    return { gm, ana, offer: offerOf(gm.publicKey), answer: answerOf(ana.publicKey) };
  };
  it("both prove who they are, and nothing readable crosses the network", async () => {
    const { gm, ana, offer, answer } = await pair();
    const { a, b, log } = pipe();
    const [x, y] = await Promise.all([shake(a, "gm", offer, answer, gm), shake(b, "player", offer, answer, ana)]);
    const got: unknown[] = [];
    y.onMessage((m) => got.push(m));
    x.send({ t: "campaign", text: "the secret door" });
    await soon();
    expect(got).toEqual([{ t: "campaign", text: "the secret door" }]);
    const seen = log.map((d) => new TextDecoder().decode(d)).join("");
    expect(seen).not.toContain("secret door");
    expect(seen).not.toContain("hello");
  });
  it("keeps out someone in the middle, someone with another identity and someone who never saw the code", async () => {
    const { gm, ana, offer, answer } = await pair();
    const mallory = await signer();
    const meet = async (o: TableOffer, an: TableAnswer, s: Signer) => {
      const { a, b } = pipe();
      return Promise.allSettled([shake(a, "gm", offer, answer, gm, 200), shake(b, "player", o, an, s, 200)]);
    };
    // Ana's code, someone else's key.
    expect((await meet(offer, answer, mallory))[0]).toMatchObject({ status: "rejected", reason: expect.any(NotThemError) });
    // Never saw the GM's screen: no secret.
    expect((await meet({ ...offer, secret: newTableSecret() }, answer, ana)).map((r) => r.status)).toEqual(["rejected", "rejected"]);
    // Swapped certificates on the way: what was said no longer matches.
    expect((await meet({ ...offer, ends: ends(9) }, answer, ana)).map((r) => r.status)).toEqual(["rejected", "rejected"]);
  });
  it("ends at the first piece that was changed, repeated or dropped", async () => {
    for (const tamper of [(d: Uint8Array) => [Uint8Array.from(d, (x, i) => (i === d.length - 1 ? x ^ 1 : x))], (d: Uint8Array) => [d, d], () => []]) {
      const { gm, ana, offer, answer } = await pair();
      let armed = false;
      let done = false;
      const { a, b } = pipe((d, to) => {
        if (!armed || to !== "b" || done) return [d];
        done = true;
        return tamper(d);
      });
      const [x, y] = await Promise.all([shake(a, "gm", offer, answer, gm), shake(b, "player", offer, answer, ana)]);
      armed = true;
      const got: unknown[] = [];
      y.onMessage((m) => got.push(m.n));
      x.send({ t: "x", n: 1 });
      x.send({ t: "x", n: 2 });
      await soon();
      expect(y.open).toBe(false);
      expect(got).not.toContain(2);
    }
  });
  it("sends each picture once, big things whole, and only the newest of what repeats", async () => {
    const secret = newTableSecret();
    const keys = await tableKeys(secret, new Uint8Array(32));
    const { a, b, log } = pipe();
    const out = new Wire(a, { send: keys.gm, receive: keys.player });
    const back = new Wire(b, { send: keys.player, receive: keys.gm });
    const got: string[] = [];
    back.onMessage((m) => got.push(String(m.text)));
    const picture = `data:image/png;base64,${"QUJD".repeat(50_000)}`;
    const text = JSON.stringify({ map: picture, name: "\u0001 1 \u0001" });
    out.send({ t: "campaign", text });
    await soon(80);
    const first = log.reduce((n, d) => n + d.length, 0);
    out.send({ t: "campaign", text: text.replace("1 ", "2 ") });
    await soon(80);
    expect(got).toEqual([text, text.replace("1 ", "2 ")]);
    expect(first).toBeGreaterThan(200_000);
    expect(log.reduce((n, d) => n + d.length, 0) - first).toBeLessThan(1000);
    for (let i = 0; i < 50; i++) out.send({ t: "campaign", text: `v${i}` }, "campaign");
    await soon(80);
    expect(got.at(-1)).toBe("v49");
    expect(got.length).toBeLessThan(10);
  });
  it("signs for one side only, so a proof can't be turned around", async () => {
    const { gm } = await pair();
    const said = new Uint8Array(32).fill(3);
    const sig = await signSeat("gm", said, gm);
    expect(await checkSeat("gm", said, sig, gm.publicKey)).toBe(true);
    expect(await checkSeat("player", said, sig, gm.publicKey)).toBe(false);
    expect(await checkSeat("gm", said, "zz", gm.publicKey)).toBe(false);
  });
});

describe("a campaign at the table", () => {
  const reg = ContentRegistry.from([Pack.parse(srd)]);
  /** A GM's device and one player's, connected; `rounds` syncs both until nothing moves. */
  async function table(party: Character[] = []) {
    const [gm, ana] = [await signer(), await signer()];
    const link = { kind: "table" as const, key: newCampaignKey(), dmKey: gm.publicKey };
    const state = {
      dm: { ...newCampaign("The Bell", "5e-2024"), link, party } as Campaign,
      player: undefined as Campaign | undefined,
      mine: [] as Character[],
      heroes: [] as string[],
      ended: undefined as boolean | undefined,
    };
    const cursors: { dm: CampaignCursor; player: CampaignCursor } = { dm: { sent: {} }, player: { sent: {} } };
    const hub = new TableHub({ link } as Welcome, {
      onNews: () => undefined,
      onGuests: () => undefined,
      onTake: async (id, guest) => {
        const ch = freeHeroes(state.dm).find((h) => h.id === id);
        if (ch) state.dm = touch({ ...state.dm, keys: { ...state.dm.keys, [id]: guest.player } });
        return ch;
      },
    });
    const offer = offerOf(gm.publicKey);
    const answer = answerOf(ana.publicKey);
    const { a, b } = pipe();
    const [x, y] = await Promise.all([shake(a, "gm", offer, answer, gm), shake(b, "player", offer, answer, ana)]);
    hub.seat(x, { player: ana.publicKey, name: "Ana" });
    const seat: TableSeat = new TableSeat(y, {
      onWelcome: (w) => {
        state.player ??= { ...newCampaign("?", "5e-2024"), id: state.dm.id, role: "player", link: w.link, createdAt: "1970-01-01T00:00:00.000Z", updatedAt: "1970-01-01T00:00:00.000Z" };
      },
      onNews: () => undefined,
      onHeroes: (h) => {
        state.heroes = h.map((c) => c.name);
      },
      onHero: (ch) => state.mine.push({ ...ch, campaignId: state.dm.id }),
      onTaken: () => state.heroes.push("taken"),
      onEnd: (asked) => {
        state.ended = asked;
      },
    });
    const rounds = async () => {
      for (let i = 0; i < 3; i++) {
        hub.showHeroes(freeHeroes(state.dm).map((h) => heroCard(h, reg)));
        const d = await syncCampaign(hub, state.dm, { signer: gm, cursor: cursors.dm });
        cursors.dm = d.cursor;
        state.dm = d.campaign ?? state.dm;
        await soon(10);
        const p = await syncCampaign(seat, state.player!, { signer: ana, cursor: cursors.player, mine: state.mine });
        cursors.player = p.cursor;
        state.player = p.campaign ?? state.player;
        await soon(10);
      }
    };
    await soon();
    return { state, hub, seat, rounds, ana, wire: y };
  }

  it("reaches a player who has nothing yet, follows each change, and hides what the GM keeps", async () => {
    const { state, rounds } = await table();
    state.dm = touch({ ...state.dm, description: "Fog.", scenes: [{ id: "s", title: "Hidden scene", read: "", notes: "", entryIds: [], encounterIds: [], handoutIds: [], done: false }] });
    await rounds();
    expect(state.player).toMatchObject({ name: "The Bell", description: "Fog.", role: "player" });
    expect(JSON.stringify(state.player)).not.toContain("Hidden scene");
    await soon(5);
    state.dm = touch({ ...state.dm, combat: { active: true, round: 1, turn: 0, combatants: [] } as never });
    await rounds();
    expect(state.player?.combat?.active).toBe(true);
  });
  it("lets a player take a hero, once, and only their device changes them from then on", async () => {
    const hero = { ...newCharacter("Isla", "5e-2024"), classes: [{ classRef: "srd-5-2:wizard", level: 1 }] } as Character;
    const { state, seat, rounds, ana } = await table([hero]);
    await rounds();
    expect(state.heroes).toEqual(["Isla"]);
    expect(heroCard(hero, reg).about).toBe("Wizard 1");
    seat.take(hero.id);
    await soon();
    expect(state.mine).toHaveLength(1);
    expect(state.dm.keys[hero.id]).toBe(ana.publicKey);
    state.mine = [{ ...state.mine[0], name: "Isla Fenn", updatedAt: new Date(Date.now() + 1000).toISOString() }];
    await rounds();
    expect(state.dm.party.map((p) => p.name)).toEqual(["Isla Fenn"]);
    expect(state.heroes).toEqual([]);
    seat.take(hero.id);
    await soon();
    expect(state.heroes).toEqual(["taken"]);
  });
  it("sends nothing again when only the GM's own notes changed", async () => {
    const { state, rounds, hub } = await table();
    await rounds();
    const before = await hub.readCampaign();
    await soon(5);
    state.dm = touch({ ...state.dm, prep: { entryIds: [], todo: [{ id: "x", text: "Draw the crypt", done: false }] } as never });
    await rounds();
    expect(await hub.readCampaign()).toBe(before);
  });
  it("says goodbye when the GM closes it, and notices when it's lost", async () => {
    const one = await table();
    one.hub.close();
    await soon(400);
    expect(one.state.ended).toBe(true);
    expect(one.hub.guests).toEqual([]);
    const two = await table();
    two.wire.close();
    await soon();
    expect(two.state.ended).toBe(false);
    await expect(two.seat.writeCharacter("a", "b")).rejects.toThrow();
  });
});
