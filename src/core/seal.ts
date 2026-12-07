/**
 * Sealed records for campaign channels: optionally encrypted with the campaign key, and signed by the
 * device that wrote them.
 *
 * - Encryption (AES-GCM, key from the campaign file): whoever runs or browses the storage (Google, a
 *   Firebase console, a shared drive) sees only ciphertext. Anyone with the campaign file can decrypt.
 * - Signature (Ed25519, the writer's identity key): readers know which identity wrote a record, so the
 *   GM's rules can't be forged by a player, and a character can't be replaced by another device.
 *
 * Envelope (JSON): { weaver: "sealed", v: 1, payload, enc, pub?, sig? }. `sig` signs `payload`.
 */
import { etc, signAsync, verifyAsync } from "@noble/ed25519";

export interface Signer {
  publicKey: string; // hex
  secretKey: string; // hex
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const utf8 = (s: string) => new TextEncoder().encode(s);

/** A new random campaign key (base64, 256 bits). */
export function newCampaignKey(): string {
  return b64(crypto.getRandomValues(new Uint8Array(32)));
}

async function aesKey(key: string) {
  return crypto.subtle.importKey("raw", unb64(key), "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function encrypt(text: string, key: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(key), utf8(text)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  // Chunked so large records don't overflow the argument list of String.fromCharCode.
  let s = "";
  for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode(...out.subarray(i, i + 0x8000));
  return btoa(s);
}

async function decrypt(payload: string, key: string): Promise<string> {
  const all = unb64(payload);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.subarray(0, 12) }, await aesKey(key), all.subarray(12));
  return new TextDecoder().decode(pt);
}

export async function seal(record: unknown, opts: { key?: string; signer?: Signer }): Promise<string> {
  const json = JSON.stringify(record);
  const payload = opts.key ? await encrypt(json, opts.key) : json;
  const env: Record<string, unknown> = { weaver: "sealed", v: 1, payload, enc: !!opts.key };
  if (opts.signer) {
    env.pub = opts.signer.publicKey;
    env.sig = etc.bytesToHex(await signAsync(utf8(payload), etc.hexToBytes(opts.signer.secretKey)));
  }
  return JSON.stringify(env);
}

export interface Opened {
  value: unknown;
  /** Public key that signed it (verified), or undefined when unsigned. */
  signer?: string;
}

/**
 * Opens a sealed record. Returns undefined when it can't be trusted or read: bad signature, wrong key,
 * damaged. Plain (unsealed) JSON is accepted only when the channel has no campaign key.
 */
export async function unseal(text: string, opts: { key?: string }): Promise<Opened | undefined> {
  let env: Record<string, unknown>;
  try {
    env = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!env || env.weaver !== "sealed") return opts.key ? undefined : { value: env };
  if (typeof env.payload !== "string") return undefined;
  let signer: string | undefined;
  if (env.sig !== undefined || env.pub !== undefined) {
    if (typeof env.sig !== "string" || typeof env.pub !== "string") return undefined;
    try {
      if (!(await verifyAsync(etc.hexToBytes(env.sig), utf8(env.payload), etc.hexToBytes(env.pub)))) return undefined;
    } catch {
      return undefined;
    }
    signer = env.pub;
  }
  try {
    const json = env.enc ? (opts.key ? await decrypt(env.payload, opts.key) : undefined) : env.payload;
    if (json === undefined) return undefined;
    return { value: JSON.parse(json), signer };
  } catch {
    return undefined;
  }
}
