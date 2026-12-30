/**
 * What travels between two devices at a table, once they're connected (core/tableCode.ts, platform/table.ts):
 * messages in order, each encrypted with the table's own keys on top of the connection's encryption.
 *
 * Pictures are sent once: a campaign goes out again with every change, and its maps don't need to. When changes come
 * faster than they can be sent, only the newest of a kind waits (`latest`).
 */
import { checkSeat, signSeat, tableKeys, transcript, type Side, type TableAnswer, type TableOffer } from "./tableCode";
import type { Signer } from "./seal";

/** The connection as the browser gives it: pieces of bytes, whole and in order. */
export interface Port {
  send(data: Uint8Array): void;
  /** Resolves when there's room for more. */
  room(): Promise<void>;
  onData(cb: (data: Uint8Array) => void): void;
  onClose(cb: () => void): void;
  close(): void;
}

export type Message = { t: string } & Record<string, unknown>;

const PIECE = 32 * 1024;
/** More than this in one message is refused. A campaign with many maps sends each map in one of its own. */
const MOST_BYTES = 48 * 1024 * 1024;
/** Everything one device may leave in the other's memory as pictures. */
const MOST_PICTURES = 256 * 1024 * 1024;
const PICTURE = /data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{2000,}/g;
/** Around a picture's number. JSON never has it as it is, so nothing people write is taken for one. */
const MARK = "\u0001";
const TOKEN = new RegExp(`${MARK}(\\d+)${MARK}`, "g");

export class Wire {
  private queue: { message: Message; latest?: string }[] = [];
  private sending = false;
  private out = 0;
  private in = 0;
  private pieces: Uint8Array[] = [];
  private size = 0;
  private reading: Promise<void> = Promise.resolve();
  private readonly told = new Map<string, number>();
  private readonly pictures = new Map<number, string>();
  private pictureBytes = 0;
  private listener?: (m: Message) => void;
  private early: Message[] = [];
  private closed = false;
  private readonly ends = new Set<() => void>();

  constructor(
    private readonly port: Port,
    private readonly keys: { send: CryptoKey; receive: CryptoKey },
  ) {
    port.onData((d) => this.piece(d));
    port.onClose(() => this.finish());
  }

  get open() {
    return !this.closed;
  }

  /** With `latest`, it takes the place of one of the same kind that's still waiting. */
  send(message: Message, latest?: string) {
    if (this.closed) return;
    if (latest) this.queue = this.queue.filter((q) => q.latest !== latest);
    this.queue.push({ message, latest });
    void this.pump();
  }

  /** Who hears what arrives. Without anyone listening, it's kept for the next one. */
  onMessage(cb: ((m: Message) => void) | undefined) {
    this.listener = cb;
    while (cb && this.listener === cb && this.early.length) cb(this.early.shift()!);
  }

  onClose(cb: () => void) {
    if (this.closed) cb();
    else this.ends.add(cb);
  }

  close() {
    this.port.close();
    this.finish();
  }

  private finish() {
    if (this.closed) return;
    this.closed = true;
    this.queue = [];
    this.pictures.clear();
    for (const cb of this.ends) cb();
  }

  private async pump() {
    if (this.sending) return;
    this.sending = true;
    try {
      while (this.queue.length && !this.closed) {
        const { message } = this.queue.shift()!;
        const fresh: [number, string][] = [];
        const text = JSON.stringify(message).replace(PICTURE, (p) => {
          let n = this.told.get(p);
          if (n === undefined) {
            n = this.told.size + 1;
            this.told.set(p, n);
            fresh.push([n, p]);
          }
          return `${MARK}${n}${MARK}`;
        });
        for (const [n, data] of fresh) await this.whole(JSON.stringify({ t: "picture", n, data }));
        await this.whole(text);
      }
    } catch {
      this.close();
    } finally {
      this.sending = false;
    }
  }

  private async whole(text: string) {
    const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: count(this.out++) }, this.keys.send, new TextEncoder().encode(text)));
    if (sealed.length > MOST_BYTES) throw new Error("too big");
    for (let at = 0; at < sealed.length; at += PIECE) {
      await this.port.room();
      if (this.closed) return;
      const part = sealed.subarray(at, at + PIECE);
      const piece = new Uint8Array(part.length + 1);
      piece[0] = at + PIECE >= sealed.length ? 1 : 0;
      piece.set(part, 1);
      this.port.send(piece);
    }
  }

  private piece(d: Uint8Array) {
    if (this.closed || !d.length) return;
    this.size += d.length - 1;
    if (this.size > MOST_BYTES) return this.close();
    this.pieces.push(d.subarray(1));
    if (!d[0]) return;
    const whole = new Uint8Array(this.size);
    let at = 0;
    for (const p of this.pieces) {
      whole.set(p, at);
      at += p.length;
    }
    this.pieces = [];
    this.size = 0;
    this.reading = this.reading.then(() => this.read(whole)).catch(() => this.close());
  }

  /** Anything that doesn't open with the next key count ends the connection: changed, repeated or out of order. */
  private async read(sealed: Uint8Array) {
    if (this.closed) return;
    const text = new TextDecoder("utf-8", { fatal: true }).decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: count(this.in++) }, this.keys.receive, sealed as BufferSource));
    const m = JSON.parse(text.replace(TOKEN, (_, n) => this.pictures.get(Number(n)) ?? "")) as Message;
    if (typeof m?.t !== "string") throw new Error("not a message");
    if (m.t === "picture") {
      const data = String(m.data);
      this.pictureBytes += data.length;
      if (this.pictureBytes > MOST_PICTURES) throw new Error("too many pictures");
      this.pictures.set(Number(m.n), data);
      return;
    }
    if (this.listener) this.listener(m);
    else this.early.push(m);
  }
}

/** Each message of a direction has its own number, so none can be replayed, dropped or swapped. */
function count(n: number): Uint8Array<ArrayBuffer> {
  const iv = new Uint8Array(12);
  new DataView(iv.buffer).setBigUint64(4, BigInt(n));
  return iv;
}

export class NotThemError extends Error {}

/** Both devices prove they hold the identity in their code, over everything the two codes said. */
export async function shake(port: Port, side: Side, offer: TableOffer, answer: TableAnswer, signer: Signer, wait = 10_000): Promise<Wire> {
  const said = await transcript(offer, answer);
  const keys = await tableKeys(offer.secret, said);
  const [me, them]: Side[] = side === "gm" ? ["gm", "player"] : ["player", "gm"];
  const wire = new Wire(port, { send: keys[me], receive: keys[them] });
  const sig = await signSeat(me, said, signer);
  return new Promise((done, fail) => {
    const no = () => {
      clearTimeout(timer);
      fail(new NotThemError());
      wire.close();
    };
    const timer = setTimeout(no, wait);
    wire.onClose(no);
    wire.onMessage((m) => {
      wire.onMessage(undefined);
      void checkSeat(them, said, m.t === "hello" ? m.sig : undefined, side === "gm" ? answer.player : offer.gm).then((ok) => {
        if (!ok) return no();
        clearTimeout(timer);
        done(wire);
      });
    });
    wire.send({ t: "hello", sig });
  });
}
