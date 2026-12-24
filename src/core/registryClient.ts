/**
 * Pack registries: a registry is a static JSON index anyone can host (GitHub, a CDN, a file server).
 *
 * {
 *   "format": "weaver.registry", "version": 1, "name": "Homebrew Hub",
 *   "packs": [{ "id", "name", "version", "url", "sha256", "license", "ruleset", "authors", "description",
 *               "signature"?: "<hex Ed25519 signature of the sha256 hex string>", "keyId"?: "<trusted key id>" }]
 * }
 *
 * Install = download `url`, check its SHA-256 against the index, check the signature when present,
 * then run the normal safe import (schema, size and zip limits). A pack counts as Official only when
 * its signature verifies against a key in TRUSTED_KEYS. Everything else is Community.
 */
import { etc, verifyAsync } from "@noble/ed25519";
import { z } from "zod";
import { importPack, PackImportError, type ImportedPack } from "./importPack";
import { Ruleset, Slug } from "./schema";
import { DEFAULT_RULESET } from "./rulesets";

/** Public keys whose signatures mark a pack as Official. Add with `npm run sign -- --generate-key`. */
export const TRUSTED_KEYS: { id: string; name: string; publicKey: string }[] = [];

/** The list Weaver's website publishes (built from examples/packs, vite.config.ts). Read only when the user asks. */
export const COMMUNITY_LIST = "https://weavercom.github.io/registry/index.json";

export const RegistryEntry = z.object({
  id: Slug,
  name: z.string().min(1).max(200),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  url: z.url({ protocol: /^https?$/ }).refine((u) => {
    const x = new URL(u);
    return x.protocol === "https:" || x.hostname === "localhost" || x.hostname === "127.0.0.1";
  }, "must use https (plain http is only allowed for localhost)"),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  license: z.string().max(200),
  ruleset: Ruleset.default(DEFAULT_RULESET),
  authors: z.array(z.string().max(200)).default([]),
  description: z.string().max(2000).default(""),
  signature: z
    .string()
    .regex(/^[0-9a-f]{128}$/)
    .optional(),
  keyId: z.string().max(100).optional(),
});
export type RegistryEntry = z.infer<typeof RegistryEntry>;

export const RegistryIndex = z.object({
  format: z.literal("weaver.registry"),
  version: z.literal(1),
  name: z.string().min(1).max(200),
  packs: z.array(z.unknown()).max(10_000),
});

export class RegistryFetchError extends Error {}

export interface LoadedRegistry {
  url: string;
  name: string;
  packs: RegistryEntry[];
  /** Entries that didn't validate, skipped. */
  skipped: number;
}

type Fetch = (url: string) => Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer>; text(): Promise<string> }>;

/** A pack's address may be written relative to its list's. */
function withFullUrl(p: unknown, list: string): unknown {
  const at = (p as { url?: unknown } | null)?.url;
  if (typeof at !== "string" || !URL.canParse(at, list)) return p;
  return { ...(p as object), url: new URL(at, list).href };
}

export async function loadRegistry(url: string, fetchFn: Fetch = fetch): Promise<LoadedRegistry> {
  let res: Awaited<ReturnType<Fetch>>;
  try {
    res = await fetchFn(url);
  } catch {
    throw new RegistryFetchError(`Couldn't reach ${url}.`);
  }
  if (!res.ok) throw new RegistryFetchError(`${url} answered ${res.status}.`);
  let raw: unknown;
  try {
    raw = JSON.parse(await res.text());
  } catch {
    throw new RegistryFetchError("The registry index isn't valid JSON.");
  }
  const idx = RegistryIndex.safeParse(raw);
  if (!idx.success) throw new RegistryFetchError("This URL isn't a Weaver registry index.");
  const packs: RegistryEntry[] = [];
  let skipped = 0;
  for (const p of idx.data.packs) {
    const r = RegistryEntry.safeParse(withFullUrl(p, url));
    if (r.success) packs.push(r.data);
    else skipped++;
  }
  return { url, name: idx.data.name, packs, skipped };
}

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource)));
}

/** Verifies an entry's signature against the trusted keys. Returns the key name, or undefined if unsigned/untrusted. */
export async function verifySignature(entry: Pick<RegistryEntry, "sha256" | "signature" | "keyId">, keys = TRUSTED_KEYS): Promise<string | undefined> {
  if (!entry.signature) return undefined;
  const msg = new TextEncoder().encode(entry.sha256);
  for (const k of keys.filter((k) => !entry.keyId || k.id === entry.keyId)) {
    try {
      if (await verifyAsync(etc.hexToBytes(entry.signature), msg, etc.hexToBytes(k.publicKey))) return k.name;
    } catch {
      // malformed key/signature: treat as not verified
    }
  }
  return undefined;
}

export interface InstallResult extends ImportedPack {
  /** Name of the trusted key that signed it, when it's Official. */
  verifiedBy?: string;
}

export async function downloadPack(
  entry: RegistryEntry,
  fetchFn: Fetch = fetch,
  keys = TRUSTED_KEYS,
  importer: (bytes: Uint8Array, fileName: string, opts?: { official?: boolean }) => Promise<ImportedPack> = importPack,
): Promise<InstallResult> {
  let res: Awaited<ReturnType<Fetch>>;
  try {
    res = await fetchFn(entry.url);
  } catch {
    throw new RegistryFetchError(`Couldn't download ${entry.name}.`);
  }
  if (!res.ok) throw new RegistryFetchError(`Download of ${entry.name} failed (${res.status}).`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const hash = await sha256Hex(bytes);
  if (hash !== entry.sha256) throw new RegistryFetchError(`${entry.name}: the file doesn't match the registry's SHA-256. It may have been changed; not installed.`);
  if (entry.signature) {
    const by = await verifySignature(entry, keys);
    if (!by && keys.length) throw new RegistryFetchError(`${entry.name}: the signature doesn't match any trusted key; not installed.`);
  }
  const fileName = /\.zip($|\?)/i.test(entry.url) ? "pack.zip" : "pack.json";
  let imported: ImportedPack;
  try {
    imported = await importer(bytes, fileName, { official: !!(await verifySignature(entry, keys)) });
  } catch (e) {
    throw new RegistryFetchError(e instanceof PackImportError ? `${entry.name}: ${e.message}` : String(e));
  }
  if (imported.pack.manifest.id !== entry.id || imported.pack.manifest.version !== entry.version) {
    throw new RegistryFetchError(`${entry.name}: the file is ${imported.pack.manifest.id} ${imported.pack.manifest.version}, but the registry says ${entry.id} ${entry.version}.`);
  }
  const verifiedBy = await verifySignature(entry, keys);
  return { ...imported, ...(verifiedBy ? { verifiedBy } : {}) };
}

const newer = (a: string, b: string) => {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] > pb[i];
  return false;
};

/** Installed packs that have a newer version in one of the registries. */
export function availableUpdates(installed: { id: string; version: string }[], registries: LoadedRegistry[]) {
  const out: { installed: string; entry: RegistryEntry; registry: string }[] = [];
  for (const p of installed) {
    for (const r of registries) {
      const e = r.packs.find((x) => x.id === p.id);
      if (e && newer(e.version, p.version)) out.push({ installed: p.version, entry: e, registry: r.name });
    }
  }
  return out;
}

/** Packs whose name, description or authors have every word asked for, across all the lists, by name. */
export function findPacks(lists: LoadedRegistry[], query: string, ruleset?: string): { entry: RegistryEntry; list: LoadedRegistry }[] {
  const plain = (x: string) =>
    x
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "");
  const words = plain(query).split(/\s+/).filter(Boolean);
  return lists
    .flatMap((list) => list.packs.map((entry) => ({ entry, list })))
    .filter(({ entry: e }) => {
      if (ruleset && e.ruleset !== ruleset) return false;
      const text = plain([e.name, e.description, ...e.authors].join(" "));
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => a.entry.name.localeCompare(b.entry.name));
}
