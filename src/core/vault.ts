/**
 * Password protection for what Weaver stores. One random data key (AES-GCM, 256 bits) encrypts the
 * person's records; the password never encrypts data itself. It derives a key that wraps the data key
 * (AES-KW), and that wrapped key plus its salt and settings is the "vault". So:
 *
 * - changing the password rewraps the data key; nothing else is rewritten;
 * - a wrong password fails to unwrap (AES-KW checks integrity), so it's told apart from damaged data;
 * - the vault can travel (sync folder, backup file): another device with the same password opens it and
 *   uses the same data key, so every device reads the same sealed files.
 *
 * The person may also keep a recovery code: 25 random characters (125 bits) that wrap the same data key a
 * second time (`recovery`). It's theirs alone, like the password; nobody else (not Weaver's makers) can open
 * a vault. Without the password and the code, the data key can't be unwrapped.
 *
 * The password is never stored. Whoever copies a vault (from a sync folder or a backup) can only try
 * passwords one by one, so each try is made expensive: Argon2id with 64 MiB of memory per try, which takes
 * away the edge graphics cards have at guessing. Vaults made with PBKDF2 (before Argon2id) still open, and
 * are moved to Argon2id the next time they're unlocked.
 *
 * A sealed value is `{ weaver: "locked", v: 1, iv, data }` (base64). `aad` binds it to where it's kept (a
 * store and id, a file path), so a sealed record can't be swapped in for another one.
 */

export const VAULT_FORMAT = "weaver-vault";
/** Shortest password accepted (the strength check asks for more than length; see core/passwordStrength.ts). */
export const MIN_PASSWORD = 10;

/**
 * How the password becomes a key. Argon2id: `m` KiB of memory, `t` passes, `p` lanes (RFC 9106). PBKDF2 is
 * read for older vaults only.
 */
export type Kdf = { name: "argon2id"; m: number; t: number; p: number } | { name: "pbkdf2"; iterations: number };
/** For new vaults: 64 MiB, 2 passes (above OWASP's minimum for Argon2id; about 1.5 s on a laptop). */
export const DEFAULT_KDF: Kdf = { name: "argon2id", m: 65536, t: 2, p: 1 };

export interface Vault {
  format: typeof VAULT_FORMAT;
  v: 1;
  salt: string;
  kdf: Kdf;
  /** The data key, wrapped with the password's key. */
  wrapped: string;
  /** When the password was last set: the newest vault wins when devices disagree. */
  changedAt: string;
  /** Which data key is inside (a hash of it, not the key): tells whether two vaults open the same data. */
  keyId: string;
  /** The same data key, wrapped with the person's recovery code. */
  recovery?: { salt: string; kdf: Kdf; wrapped: string };
}

export interface Sealed {
  weaver: "locked";
  v: 1;
  iv: string;
  data: string;
}

export class WrongPassword extends Error {
  constructor() {
    super("Wrong password");
  }
}

const b64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const utf8 = (s: string) => new TextEncoder().encode(s) as Uint8Array<ArrayBuffer>;

const within = (n: unknown, lo: number, hi: number) => Number.isInteger(n) && (n as number) >= lo && (n as number) <= hi;

/**
 * Settings a vault may ask for. Bounded both ways: a vault planted in a sync folder can't ask for a try so
 * cheap it's useless, nor one so costly it freezes the device.
 */
export function isKdf(k: unknown): k is Kdf {
  const x = k as Record<string, unknown> | undefined;
  if (!x || typeof x !== "object") return false;
  if (x.name === "argon2id") return within(x.m, 8192, 262144) && within(x.t, 1, 10) && within(x.p, 1, 4);
  if (x.name === "pbkdf2") return within(x.iterations, 100_000, 10_000_000);
  return false;
}

export function isVault(x: unknown): x is Vault {
  const v = x as Vault | undefined;
  const r = v?.recovery;
  return (
    !!v &&
    v.format === VAULT_FORMAT &&
    typeof v.salt === "string" &&
    typeof v.wrapped === "string" &&
    typeof v.keyId === "string" &&
    typeof v.changedAt === "string" &&
    isKdf(v.kdf) &&
    (r === undefined || (typeof r === "object" && typeof r.salt === "string" && typeof r.wrapped === "string" && isKdf(r.kdf)))
  );
}

/** A vault made with older settings than new ones get: worth rewrapping once it's open. */
export const vaultOutdated = (v: Vault) => JSON.stringify(v.kdf) !== JSON.stringify(DEFAULT_KDF);

export function isSealed(x: unknown): x is Sealed {
  const v = x as Sealed | undefined;
  return !!v && typeof v === "object" && v.weaver === "locked" && typeof v.iv === "string" && typeof v.data === "string";
}

async function passwordKey(password: string, salt: Uint8Array<ArrayBuffer>, kdf: Kdf): Promise<CryptoKey> {
  const secret = utf8(password.normalize("NFC"));
  if (kdf.name === "pbkdf2") {
    const base = await crypto.subtle.importKey("raw", secret, "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: kdf.iterations }, base, { name: "AES-KW", length: 256 }, false, ["wrapKey", "unwrapKey"]);
  }
  const { argon2idAsync } = await import("@noble/hashes/argon2.js");
  const raw = (await argon2idAsync(secret, salt, { m: kdf.m, t: kdf.t, p: kdf.p, dkLen: 32, maxmem: 2 ** 29 })) as Uint8Array<ArrayBuffer>;
  try {
    return await crypto.subtle.importKey("raw", raw, "AES-KW", false, ["wrapKey", "unwrapKey"]);
  } finally {
    raw.fill(0);
    secret.fill(0);
  }
}

/** A new random data key. Extractable only so it can be wrapped for a vault. */
export const newDataKey = (): Promise<CryptoKey> => crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);

/** A short fingerprint of a data key (SHA-256 of a label and the key), safe to store next to sealed data. */
export async function keyId(key: CryptoKey): Promise<string> {
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", key));
  const label = utf8("weaver-key-id:");
  const both = new Uint8Array(label.length + raw.length);
  both.set(label);
  both.set(raw, label.length);
  return b64(new Uint8Array(await crypto.subtle.digest("SHA-256", both))).slice(0, 22);
}

/** A vault holding `key`, opened by `password`. */
export async function makeVault(key: CryptoKey, password: string, kdf: Kdf = DEFAULT_KDF): Promise<Vault> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const wrapped = new Uint8Array(await crypto.subtle.wrapKey("raw", key, await passwordKey(password, salt, kdf), "AES-KW"));
  return { format: VAULT_FORMAT, v: 1, salt: b64(salt), kdf, wrapped: b64(wrapped), changedAt: new Date().toISOString(), keyId: await keyId(key) };
}

// ---------- recovery code ----------

/** Letters and digits that can't be mistaken for one another when copied by hand (no 0, O, 1, I or L). */
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LENGTH = 25;
/**
 * The code is random and long (about 124 bits), so guessing it is out of reach whatever each try costs: a
 * light key derivation keeps opening with it quick.
 */
const CODE_KDF: Kdf = { name: "pbkdf2", iterations: 100_000 };

/** A new recovery code, in groups of five: "K3F9Q-7XB2M-…". */
export function newRecoveryCode(): string {
  const out: string[] = [];
  // Rejection sampling: only bytes below a multiple of the alphabet's size, so every character is equally likely.
  const limit = 256 - (256 % CODE_ALPHABET.length);
  while (out.length < CODE_LENGTH) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < limit && out.length < CODE_LENGTH) out.push(CODE_ALPHABET[b % CODE_ALPHABET.length]);
  return out.join("").replace(/(.{5})(?=.)/g, "$1-");
}

/** A typed code, as it was made: capitals, no spaces or dashes. */
export const normalizeCode = (code: string) => code.toUpperCase().replace(/[\s-]/g, "");

/** Could this be a recovery code (to tell it from a password on the lock screen)? */
export const looksLikeCode = (s: string) => normalizeCode(s).length === CODE_LENGTH && [...normalizeCode(s)].every((c) => CODE_ALPHABET.includes(c));

/** The vault, with `code` opening it too (replacing any earlier code). */
export async function withRecovery(vault: Vault, key: CryptoKey, code: string): Promise<Vault> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const wrapped = new Uint8Array(await crypto.subtle.wrapKey("raw", key, await passwordKey(normalizeCode(code), salt, CODE_KDF), "AES-KW"));
  return { ...vault, recovery: { salt: b64(salt), kdf: CODE_KDF, wrapped: b64(wrapped) }, changedAt: new Date().toISOString() };
}

/** The data key, opened with the recovery code. Throws WrongPassword when it doesn't fit. */
export async function openVaultWithCode(vault: Vault, code: string): Promise<CryptoKey> {
  if (!vault.recovery) throw new WrongPassword();
  const kek = await passwordKey(normalizeCode(code), unb64(vault.recovery.salt), vault.recovery.kdf);
  try {
    return await crypto.subtle.unwrapKey("raw", unb64(vault.recovery.wrapped), kek, "AES-KW", { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  } catch {
    throw new WrongPassword();
  }
}

/** The data key inside a vault. Throws WrongPassword when the password doesn't open it. */
export async function openVault(vault: Vault, password: string): Promise<CryptoKey> {
  const kek = await passwordKey(password, unb64(vault.salt), vault.kdf);
  try {
    return await crypto.subtle.unwrapKey("raw", unb64(vault.wrapped), kek, "AES-KW", { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  } catch {
    throw new WrongPassword();
  }
}

/** The raw key, sealed with another key (kept while moving records from one key to the other). */
export async function sealKey(inner: CryptoKey, outer: CryptoKey, aad: string): Promise<Sealed> {
  return sealText(outer, b64(new Uint8Array(await crypto.subtle.exportKey("raw", inner))), aad);
}
export async function openKey(sealed: Sealed, outer: CryptoKey, aad: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", unb64(await openText(outer, sealed, aad)), { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}

export async function sealText(key: CryptoKey, text: string, aad: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: utf8(aad) }, key, utf8(text)));
  return { weaver: "locked", v: 1, iv: b64(iv), data: b64(data) };
}

/** Throws when the key is wrong or the value was changed or moved (`aad` differs). */
export async function openText(key: CryptoKey, sealed: Sealed, aad: string): Promise<string> {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(sealed.iv), additionalData: utf8(aad) }, key, unb64(sealed.data));
  return new TextDecoder().decode(plain);
}

export const sealJson = (key: CryptoKey, value: unknown, aad: string) => sealText(key, JSON.stringify(value), aad);
export const openJson = async <T = unknown>(key: CryptoKey, sealed: Sealed, aad: string): Promise<T> => JSON.parse(await openText(key, sealed, aad)) as T;

/** A file sealed with a password on its own (a backup, or a file to pass on): the vault travels inside it. */
export interface SealedFile {
  format: "weaver-sealed-file";
  v: 1;
  /** What's inside ("weaver-backup"), so the reader knows what to expect before asking for the password. */
  kind: string;
  vault: Vault;
  sealed: Sealed;
}

export function isSealedFile(x: unknown): x is SealedFile {
  const f = x as SealedFile | undefined;
  return !!f && f.format === "weaver-sealed-file" && isVault(f.vault) && isSealed(f.sealed);
}

/** Seals a file with the data key, carrying the vault so the password opens it anywhere. */
export async function sealFile(key: CryptoKey, vault: Vault, kind: string, text: string): Promise<SealedFile> {
  return { format: "weaver-sealed-file", v: 1, kind, vault, sealed: await sealText(key, text, `file:${kind}`) };
}

/** Seals a file to pass on with a password of its own: a new key and vault, tied to nothing else. */
export async function sealWithPassword(kind: string, text: string, password: string, kdf: Kdf = DEFAULT_KDF): Promise<SealedFile> {
  const key = await newDataKey();
  return sealFile(key, await makeVault(key, password, kdf), kind, text);
}

export async function openFile(file: SealedFile, password: string): Promise<string> {
  return openText(await openVault(file.vault, password), file.sealed, `file:${file.kind}`);
}
