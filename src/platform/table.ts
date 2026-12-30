/**
 * One device connecting straight to another on the same network (WebRTC), for tonight's table (core/tableCode.ts).
 *
 * There's no server of any kind here: `iceServers` is empty, so browsers only offer addresses of the local network and
 * ask nobody for anything. The two descriptions they need of each other travel as codes that people scan.
 */
import { type Ends, readSdp, writeSdp } from "../core/tableCode";
import type { Port } from "../core/tableWire";

export const tableSupported = () => typeof RTCPeerConnection !== "undefined" && typeof crypto !== "undefined" && !!crypto.subtle;

/** Gathering local addresses takes well under a second; a network that answers late shouldn't hold the code back. */
const GATHER_MS = 2500;
const FULL = 1024 * 1024;

function begin() {
  const pc = new RTCPeerConnection({ iceServers: [] });
  // Both sides know about the one channel there is, so nothing needs announcing.
  const channel = pc.createDataChannel("table", { ordered: true, negotiated: true, id: 0 });
  channel.binaryType = "arraybuffer";
  channel.bufferedAmountLowThreshold = FULL / 4;
  return { pc, channel };
}

async function describe(pc: RTCPeerConnection): Promise<Ends> {
  if (pc.iceGatheringState !== "complete")
    await new Promise<void>((done) => {
      const timer = setTimeout(done, GATHER_MS);
      pc.addEventListener("icegatheringstatechange", () => {
        if (pc.iceGatheringState !== "complete") return;
        clearTimeout(timer);
        done();
      });
    });
  return readSdp(pc.localDescription?.sdp ?? "");
}

/** Resolves once the devices are connected. Rejects when they can't reach each other. */
function opened(pc: RTCPeerConnection, channel: RTCDataChannel): Promise<Port> {
  return new Promise((done, fail) => {
    const close = () => {
      channel.close();
      pc.close();
    };
    const state = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") fail(new Error("unreachable"));
    };
    pc.addEventListener("connectionstatechange", state);
    channel.addEventListener("close", () => fail(new Error("closed")));
    // What arrives before anyone listens is kept.
    const early: Uint8Array[] = [];
    let hear: ((d: Uint8Array) => void) | undefined;
    channel.addEventListener("message", (e) => {
      if (!(e.data instanceof ArrayBuffer)) return;
      const d = new Uint8Array(e.data);
      if (hear) hear(d);
      else if (early.length < 1000) early.push(d);
    });
    const open = () => {
      pc.removeEventListener("connectionstatechange", state);
      const ends = new Set<() => void>();
      let over = false;
      const end = () => {
        if (over) return;
        over = true;
        clearTimeout(away);
        close();
        for (const cb of ends) cb();
      };
      // A phone that goes to sleep for a moment comes back by itself.
      let away: ReturnType<typeof setTimeout> | undefined;
      pc.addEventListener("connectionstatechange", () => {
        clearTimeout(away);
        if (pc.connectionState === "failed" || pc.connectionState === "closed") end();
        else if (pc.connectionState === "disconnected") away = setTimeout(end, 25_000);
      });
      channel.addEventListener("close", end);
      done({
        send: (d) => channel.send(d as Uint8Array<ArrayBuffer>),
        room: () =>
          channel.bufferedAmount < FULL || channel.readyState !== "open"
            ? Promise.resolve()
            : new Promise((free) => {
                const go = () => {
                  channel.removeEventListener("bufferedamountlow", go);
                  channel.removeEventListener("close", go);
                  free();
                };
                channel.addEventListener("bufferedamountlow", go);
                channel.addEventListener("close", go);
              }),
        onData: (cb) => {
          hear = cb;
          for (const d of early.splice(0)) cb(d);
        },
        onClose: (cb) => (over ? cb() : void ends.add(cb)),
        close: end,
      });
    };
    if (channel.readyState === "open") open();
    else channel.addEventListener("open", open, { once: true });
  });
}

export interface Waiting {
  /** What goes in this device's code. */
  ends: Ends;
  close: () => void;
}

/** The GM's side: ready for one device, whose code `connect` takes. */
export async function offerSeat(): Promise<Waiting & { connect: (them: Ends) => Promise<Port> }> {
  const { pc, channel } = begin();
  await pc.setLocalDescription(await pc.createOffer());
  return {
    ends: await describe(pc),
    close: () => pc.close(),
    connect: async (them) => {
      const port = opened(pc, channel);
      port.catch(() => undefined);
      await pc.setRemoteDescription({ type: "answer", sdp: writeSdp(them, "player") });
      return port;
    },
  };
}

/** The player's side, from the GM's code. It connects by itself once the GM has scanned this device's code. */
export async function takeSeat(gm: Ends): Promise<Waiting & { port: Promise<Port> }> {
  const { pc, channel } = begin();
  const port = opened(pc, channel);
  port.catch(() => undefined);
  await pc.setRemoteDescription({ type: "offer", sdp: writeSdp(gm, "gm") });
  await pc.setLocalDescription(await pc.createAnswer());
  return { ends: await describe(pc), close: () => pc.close(), port };
}
