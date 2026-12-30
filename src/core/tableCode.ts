/**
 * Tonight's table: how two devices in the same room find and recognize each other (platform/table.ts connects them).
 *
 * Browsers can talk straight to each other (WebRTC) once each knows the other's address and the fingerprint of its
 * certificate. Usually a server passes those on, and has to be trusted not to swap them. Here people do, with two
 * codes shown on screens:
 *
 *   1. The GM's code (`TableOffer`): the GM's address, fingerprint and identity key, and a secret made for this one code.
 *   2. The player's code (`TableAnswer`), scanned by the GM: the same about the player, with a proof (HMAC) that this
 *      device read exactly that GM's code.
 *
 * So nobody on the network can slip in between: the browser refuses a certificate that isn't the one in the code, both
 * sides then sign everything the two codes said with their identity keys (`signSeat`), and what they send is encrypted
 * once more with keys made from the secret (`tableKeys`), which never crosses the network. Someone who photographs the
 * GM's code still needs the GM to scan theirs. Each code lets in one device, once.
 *
 * Addresses outside the local network are refused, so a code can't make a device contact the internet.
 */
import { etc, signAsync, verifyAsync } from "@noble/ed25519";
import { msg } from "../i18n";
import type { Signer } from "./seal";

/** The way the codes are written: raised when an older Weaver couldn't read them. */
const VERSION = 1;
const MARK = "#table=";
const SEAT = "weaver-seat:";
const NAME_MAX = 60;

export class TableCodeError extends Error {}

/** Where a device can be reached, and the certificate it will show. */
export interface Ends {
  ufrag: string;
  pwd: string;
  /** SHA-256 of the certificate, in hex. */
  fingerprint: string;
  candidates: { address: string; port: number }[];
}

export interface TableOffer {
  campaignId: string;
  campaign: string;
  ruleset: string;
  /** The identity key of the device that holds the table. */
  gm: string;
  secret: Uint8Array;
  ends: Ends;
}

export interface TableAnswer {
  /** The identity key of the player's device. */
  player: string;
  name: string;
  ends: Ends;
}

// ---- bytes --------------------------------------------------------------------------------------------------------

const utf8 = (s: string) => new TextEncoder().encode(s);
const toBase64 = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const fromBase64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

class Writer {
  private parts: Uint8Array[] = [];
  byte = (n: number) => this.raw(Uint8Array.of(n));
  raw(b: Uint8Array) {
    this.parts.push(b);
    return this;
  }
  text(s: string) {
    const b = utf8(s);
    if (b.length > 255) throw new Error("too long");
    return this.byte(b.length).raw(b);
  }
  done = () => join(...this.parts);
}

class Reader {
  private at = 0;
  constructor(private readonly b: Uint8Array) {}
  raw(n: number) {
    if (this.at + n > this.b.length) throw new Error("cut short");
    this.at += n;
    return this.b.slice(this.at - n, this.at);
  }
  byte = () => this.raw(1)[0];
  text = () => new TextDecoder("utf-8", { fatal: true }).decode(this.raw(this.byte()));
  end() {
    if (this.at !== this.b.length) throw new Error("too much");
  }
}

/** As many whole letters as fit in `max` bytes. */
function fit(s: string, max: number): string {
  let out = "";
  for (const c of s) {
    if (utf8(out + c).length > max) break;
    out += c;
  }
  return out;
}

// ---- addresses ----------------------------------------------------------------------------------------------------

const MDNS = /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})\.local$/;
const v4 = (a: string) => (/^\d{1,3}(\.\d{1,3}){3}$/.test(a) && a.split(".").every((n) => Number(n) < 256) ? Uint8Array.from(a.split("."), Number) : undefined);

function v6(a: string): Uint8Array | undefined {
  if (!/^[0-9a-f:]+$/i.test(a) || a.split("::").length > 2) return undefined;
  const [head, tail] = a.split("::").map((h) => (h ? h.split(":") : []));
  const missing = 8 - head.length - (tail?.length ?? 0);
  if (tail ? missing < 1 : missing !== 0) return undefined;
  const groups = tail ? [...head, ...Array<string>(missing).fill("0"), ...tail] : head;
  if (groups.some((g) => !/^[0-9a-f]{1,4}$/i.test(g))) return undefined;
  return Uint8Array.from(groups.flatMap((g) => [Number.parseInt(g, 16) >> 8, Number.parseInt(g, 16) & 255]));
}

/** An address only devices on the same network can use: the private ranges, and the made-up names browsers give (mDNS). */
export function isLocalAddress(address: string): boolean {
  if (MDNS.test(address)) return true;
  const four = v4(address);
  if (four) {
    const [a, b] = four;
    return a === 10 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 169 && b === 254);
  }
  const six = v6(address);
  return !!six && ((six[0] & 0xfe) === 0xfc || (six[0] === 0xfe && (six[1] & 0xc0) === 0x80));
}

/** At most this many addresses fit in a code people can scan. */
const MOST = 3;
/** Plain addresses first: made-up names aren't understood everywhere. */
const rank = (a: string) => (v4(a) ? 0 : MDNS.test(a) ? 1 : 2);

function writeEnds(w: Writer, e: Ends) {
  const candidates = e.candidates
    .filter((c) => isLocalAddress(c.address))
    .sort((a, b) => rank(a.address) - rank(b.address))
    .slice(0, MOST);
  if (!candidates.length)
    throw new TableCodeError(
      msg("This device has no address on a local network. Join the Wi-Fi the others are on, or a phone's hotspot. If you're on it already, this browser hides the address: try another one."),
    );
  w.raw(etc.hexToBytes(e.fingerprint)).text(e.ufrag).text(e.pwd).byte(candidates.length);
  for (const { address, port } of candidates) {
    const name = MDNS.exec(address);
    const four = v4(address);
    if (name) w.byte(2).raw(etc.hexToBytes(name.slice(1).join("")));
    else if (four) w.byte(0).raw(four);
    else w.byte(1).raw(v6(address)!);
    w.raw(Uint8Array.of(port >> 8, port & 255));
  }
}

function readEnds(r: Reader): Ends {
  const fingerprint = etc.bytesToHex(r.raw(32));
  const [ufrag, pwd] = [r.text(), r.text()];
  // Only what ICE allows: these go into a line of text the browser reads.
  if (!/^[A-Za-z0-9+/]{4,255}$/.test(ufrag) || !/^[A-Za-z0-9+/]{22,255}$/.test(pwd)) throw new Error("not ICE");
  const count = r.byte();
  if (!count || count > MOST) throw new Error("addresses");
  const candidates = Array.from({ length: count }, () => {
    const kind = r.byte();
    let address: string;
    if (kind === 0) address = r.raw(4).join(".");
    else if (kind === 1) address = etc.bytesToHex(r.raw(16)).match(/.{4}/g)!.join(":");
    else if (kind === 2) address = `${etc.bytesToHex(r.raw(16)).replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-")}.local`;
    else throw new Error("address");
    const [hi, lo] = r.raw(2);
    if (!isLocalAddress(address)) throw new Error("not local");
    return { address, port: hi * 256 + lo };
  });
  return { fingerprint, ufrag, pwd, candidates };
}

// ---- the two codes ------------------------------------------------------------------------------------------------

export const newTableSecret = () => crypto.getRandomValues(new Uint8Array(16));

const offerBytes = (o: TableOffer): Uint8Array => {
  const w = new Writer().byte(VERSION).text(o.campaignId).text(fit(o.campaign, NAME_MAX)).text(o.ruleset).raw(etc.hexToBytes(o.gm)).raw(o.secret);
  writeEnds(w, o.ends);
  return w.done();
};

/** The GM's code: a link, so any phone's camera opens it. Everything is after the "#", which browsers never send. */
export const writeOffer = (o: TableOffer, base: string) => `${base.replace(/[?#].*$/, "")}${MARK}${toBase64(offerBytes(o))}`;

export const holdsTable = (text: string) => text.includes(MARK);

const damaged = () => new TableCodeError(msg("This code is incomplete. Scan it again."));
function decode<T>(code: string | undefined, read: (r: Reader) => T): T {
  try {
    const r = new Reader(fromBase64(code ?? ""));
    if (r.byte() > VERSION) throw new TableCodeError(msg("This code was made by a newer Weaver. Update Weaver to use it."));
    const value = read(r);
    r.end();
    return value;
  } catch (e) {
    throw e instanceof TableCodeError ? e : damaged();
  }
}

export function readOffer(text: string): TableOffer {
  const at = text.indexOf(MARK);
  if (at < 0) throw new TableCodeError(msg("That isn't a table's code. Scan the one on your GM's screen."));
  return decode(/^[\w-]+/.exec(text.slice(at + MARK.length))?.[0], (r) => ({
    campaignId: r.text(),
    campaign: r.text(),
    ruleset: r.text(),
    gm: etc.bytesToHex(r.raw(32)),
    secret: r.raw(16),
    ends: readEnds(r),
  }));
}

const digest = async (b: Uint8Array) => new Uint8Array(await crypto.subtle.digest("SHA-256", b as BufferSource));

async function proof(offer: TableOffer, body: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", offer.secret as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, join(utf8("weaver-seat"), await digest(offerBytes(offer)), body) as BufferSource)).slice(0, 16);
}

const answerBody = (a: TableAnswer): Uint8Array => {
  const w = new Writer().byte(VERSION).raw(etc.hexToBytes(a.player)).text(fit(a.name, NAME_MAX));
  writeEnds(w, a.ends);
  return w.done();
};

/** The player's code, for the GM's camera. */
export async function writeAnswer(a: TableAnswer, offer: TableOffer): Promise<string> {
  const body = answerBody(a);
  return `${SEAT}${toBase64(join(body, await proof(offer, body)))}`;
}

export const holdsSeat = (text: string) => text.trim().startsWith(SEAT);

/** Reads a player's code. It must have been made for this very offer: anything else is someone who didn't read the GM's screen. */
export async function readAnswer(text: string, offer: TableOffer): Promise<TableAnswer> {
  if (!holdsSeat(text)) throw new TableCodeError(msg("That isn't a player's code. Scan the one on their screen after they read yours."));
  const code = /^[\w-]+/.exec(text.trim().slice(SEAT.length))?.[0];
  let mac: Uint8Array = new Uint8Array();
  const answer = decode(code, (r) => {
    const a = { player: etc.bytesToHex(r.raw(32)), name: r.text(), ends: readEnds(r) };
    mac = r.raw(16);
    return a;
  });
  const body = fromBase64(code!).slice(0, -16);
  const right = await proof(offer, body);
  if (right.reduce((d, x, i) => d | (x ^ mac[i]), 0)) throw new TableCodeError(msg("That code answers another one. Ask them to scan the code on your screen now."));
  return answer;
}

// ---- keys and signatures ------------------------------------------------------------------------------------------

/** What both devices know was said, down to the last byte. */
export const transcript = async (offer: TableOffer, answer: TableAnswer): Promise<Uint8Array> => digest(join(utf8("weaver-table-1"), await digest(offerBytes(offer)), answerBody(answer)));

export type Side = "gm" | "player";

/** One key for each direction, from the secret on the GM's screen and everything the codes said. */
export async function tableKeys(secret: Uint8Array, said: Uint8Array): Promise<Record<Side, CryptoKey>> {
  const base = await crypto.subtle.importKey("raw", secret as BufferSource, "HKDF", false, ["deriveKey"]);
  const make = (side: Side) =>
    crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: said as BufferSource, info: utf8(`weaver-table-1|from ${side}`) as BufferSource }, base, { name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt",
    ]);
  const [gm, player] = await Promise.all([make("gm"), make("player")]);
  return { gm, player };
}

const seatMessage = (side: Side, said: Uint8Array) => join(utf8(`weaver-table-1|${side}|`), said);

/** Proof that this device holds the identity its code names. */
export const signSeat = async (side: Side, said: Uint8Array, signer: Signer) => etc.bytesToHex(await signAsync(seatMessage(side, said), etc.hexToBytes(signer.secretKey)));

export async function checkSeat(side: Side, said: Uint8Array, sig: unknown, publicKey: string): Promise<boolean> {
  try {
    return typeof sig === "string" && (await verifyAsync(etc.hexToBytes(sig), seatMessage(side, said), etc.hexToBytes(publicKey)));
  } catch {
    return false;
  }
}

// ---- the browser's own format (SDP) -------------------------------------------------------------------------------

/** What a browser says about itself, as much of it as the other needs. */
export function readSdp(sdp: string): Ends {
  const one = (re: RegExp) => re.exec(sdp)?.[1] ?? "";
  const candidates = [...sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/gim)].map((m) => ({ address: m[1].toLowerCase(), port: Number(m[2]) }));
  return {
    ufrag: one(/^a=ice-ufrag:(\S+)/m),
    pwd: one(/^a=ice-pwd:(\S+)/m),
    fingerprint: one(/^a=fingerprint:sha-256 (\S+)/im)
      .replace(/:/g, "")
      .toLowerCase(),
    candidates,
  };
}

/** The other device's description, written out from its code: one data channel and nothing else. */
export function writeSdp(e: Ends, side: Side): string {
  return `${[
    "v=0",
    "o=- 1 2 IN IP4 127.0.0.1",
    "s=-",
    "t=0 0",
    "a=group:BUNDLE 0",
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
    "c=IN IP4 0.0.0.0",
    ...e.candidates.map((c, i) => `a=candidate:${i + 1} 1 udp ${2113937151 - i} ${c.address} ${c.port} typ host`),
    "a=end-of-candidates",
    `a=ice-ufrag:${e.ufrag}`,
    `a=ice-pwd:${e.pwd}`,
    `a=fingerprint:sha-256 ${e.fingerprint.toUpperCase().match(/../g)!.join(":")}`,
    // The GM's side offers, so the player's starts the handshake.
    `a=setup:${side === "gm" ? "actpass" : "active"}`,
    "a=mid:0",
    "a=sctp-port:5000",
    "a=max-message-size:262144",
  ].join("\r\n")}\r\n`;
}
