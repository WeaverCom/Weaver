/**
 * Pack registries: a registry is a static JSON index anyone can host (GitHub, a CDN, a file server).
 *
 * {
 *   "format": "weaver.registry", "version": 1, "name": "Homebrew Hub",
 *   "packs": [{ "id", "name", "version", "url", "sha256", "license", "ruleset", "authors", "description",
 *               "dependencies"?: { "<pack id>": "<lowest version>" },
 *               "adventure"?: { "levels", "players", "sessions", "language", "heroes" },   (a campaign to start from)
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
import { AdventureDef, Ruleset, Slug } from "./schema";
import { DEFAULT_RULESET } from "./rulesets";
import { t } from "../i18n";

/** Public keys whose signatures mark a pack as Official. Add with `npm run sign -- --generate-key`. */
export const TRUSTED_KEYS: { id: string; name: string; publicKey: string }[] = [];

/**
 * What people share with everyone: github.com/WeaverCom/community, read only when the user asks. It's read as raw
 * files on purpose, never from a github.io page: that would be the website's own origin, where people's saved
 * characters are.
 */
export const COMMUNITY_LIST = "https://raw.githubusercontent.com/WeaverCom/community/main/index.json";

/** The list Weaver used up to 0.5, published with the website. What was installed from it still counts as Weaver's. */
const FIRST_LIST = "https://weavercom.github.io/registry/index.json";
export const isCommunityList = (url: string | undefined) => url === COMMUNITY_LIST || url === FIRST_LIST;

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
  /** Packs it needs, with the lowest version that will do. The downloaded pack has the last word. */
  dependencies: z.record(Slug, z.string().regex(/^\d+\.\d+\.\d+$/)).default({}),
  /** It's a campaign to start from: what a GM wants to know before getting it. */
  adventure: AdventureDef.pick({ levels: true, players: true, sessions: true, language: true })
    .extend({ heroes: z.number().int().min(0).max(100).default(0) })
    .optional()
    .catch(undefined),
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

/** Weaver's own list and these others, read together: what could be read, and what went wrong with the rest. */
export async function loadLists(urls: readonly string[], fetchFn: Fetch = fetch): Promise<{ lists: LoadedRegistry[]; errors: string[] }> {
  const results = await Promise.allSettled([...new Set([COMMUNITY_LIST, ...urls])].map((u) => loadRegistry(u, fetchFn)));
  return {
    lists: results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])),
    errors: results.flatMap((r) => (r.status === "rejected" ? [r.reason instanceof Error ? r.reason.message : String(r.reason)] : [])),
  };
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

/** Version `a` comes after `b`. */
export const newer = (a: string, b: string) => {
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

/** A pack as it is on this device, for working out what's still needed. */
export interface Owned {
  id: string;
  version: string;
  enabled: boolean;
  /** One from a file or a list can be replaced by a newer version; Weaver's own and the user's own can't. */
  replaceable: boolean;
  dependencies: Record<string, string>;
}

export interface Needs {
  /** To install. */
  add: { result: InstallResult; list: LoadedRegistry }[];
  /** Here already, but turned off. */
  turnOn: string[];
  /** In no list, or only in a version that is too old. */
  missing: string[];
}

/** No honest campaign needs more than this; a list that keeps naming new ones is stopped here. */
const MAX_NEEDS = 30;

/** Where a needed pack can be had: the list that asked for it first, so another list can't stand in for its packs. */
export function findNeeded(id: string, min: string, lists: readonly LoadedRegistry[], from?: string): { entry: RegistryEntry; list: LoadedRegistry } | undefined {
  const order = [...lists].sort((a, b) => Number(b.url === from) - Number(a.url === from));
  for (const list of order) {
    const fits = list.packs.filter((p) => p.id === id && !newer(min, p.version));
    if (fits.length) return { entry: fits.reduce((a, b) => (newer(b.version, a.version) ? b : a)), list };
  }
  return undefined;
}

/**
 * Downloads what these dependencies still need, and what those need in turn. Nothing is saved: the caller shows
 * what would be added first. What the downloaded packs say counts, not what their list says about them.
 */
export async function gatherNeeds(
  dependencies: Record<string, string>,
  owned: readonly Owned[],
  lists: readonly LoadedRegistry[],
  download: (entry: RegistryEntry) => Promise<InstallResult>,
  from?: string,
): Promise<Needs> {
  const have = new Map(owned.map((p) => [p.id, p]));
  const got = new Map<string, Needs["add"][number]>();
  const [turnOn, missing] = [new Set<string>(), new Set<string>()];
  const queue = Object.entries(dependencies).map(([id, min]) => ({ id, min, from }));
  for (let next = queue.shift(); next; next = queue.shift()) {
    const { id, min } = next;
    const here = have.get(id);
    const version = got.get(id)?.result.pack.manifest.version ?? here?.version;
    if (version && !newer(min, version)) {
      if (got.has(id) || here!.enabled || turnOn.has(id)) continue;
      turnOn.add(id);
      queue.push(...Object.entries(here!.dependencies).map(([i, m]) => ({ id: i, min: m, from: next!.from })));
      continue;
    }
    const found = here && !here.replaceable ? undefined : findNeeded(id, min, lists, next.from);
    if (!found) {
      missing.add(id);
      continue;
    }
    if (got.size >= MAX_NEEDS) throw new RegistryFetchError(t("It asks for too many other packs."));
    const result = await download(found.entry);
    turnOn.delete(id);
    got.set(id, { result, list: found.list });
    queue.push(...Object.entries(result.pack.manifest.dependencies).map(([i, m]) => ({ id: i, min: m, from: found.list.url })));
  }
  return { add: [...got.values()], turnOn: [...turnOn], missing: [...missing] };
}
