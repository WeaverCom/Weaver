/**
 * Safe import of untrusted pack files (.json or .zip).
 *
 * Threats handled here (see docs/ARCHITECTURE.md, "Pack security"):
 * - code execution: packs are parsed as JSON and validated against the schema;
 *   nothing is ever eval'd, imported as a module or rendered as HTML.
 * - zip bombs / huge files: size and entry-count caps, checked on declared
 *   and real sizes.
 * - path traversal: entries with `..`, absolute paths or backslashes are rejected.
 * - unexpected file types: only pack.json and images are allowed.
 *
 * Always shows the SHA-256 so users can compare it with what the publisher lists.
 */
import { unzipSync } from "fflate";
import { checkAdventure } from "./adventure";
import { blockMessage, scanAsset, scanPack, scanValue, type Finding } from "./packSecurity";
import { Pack, PACK_FORMAT } from "./schema";
import { isNewer } from "./versions";
import { msg } from "../i18n";

export const LIMITS = {
  maxFileBytes: 25 * 1024 * 1024,
  maxUnzippedBytes: 50 * 1024 * 1024,
  maxEntries: 500,
  maxJsonBytes: 10 * 1024 * 1024,
};

const ALLOWED_ASSET = /\.(png|jpe?g|webp)$/i;

export class PackImportError extends Error {}

/** Private packs (converted on this device from the user's own files) say so in their license. They can't be published. */
export const isPrivatePack = (pack: Pack): boolean => /private/i.test(pack.manifest.license);

export interface ImportedPack {
  pack: Pack;
  sha256: string;
  /** Image assets keyed by path inside the zip. */
  assets: Record<string, Uint8Array>;
  /** Things worth a look before keeping the pack (links, invisible characters…). Anything dangerous stops the import instead. */
  findings: Finding[];
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEntryName(name: string): boolean {
  return !(name.startsWith("/") || name.includes("\\") || name.split("/").includes("..") || /^[a-zA-Z]:/.test(name));
}

/** Parses and checks pack.json: raw scan first (what the schema would silently drop or pass through), then the schema, then the pack. */
export function parsePackJson(bytes: Uint8Array, opts: { bundled?: boolean } = {}): { pack: Pack; findings: Finding[] } {
  if (bytes.byteLength > LIMITS.maxJsonBytes) throw new PackImportError("pack.json is too large");
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new PackImportError("pack.json is not valid UTF-8 JSON");
  }
  const rawFindings = scanValue(raw);
  const blocked = blockMessage(rawFindings, "This pack");
  if (blocked) throw new PackImportError(blocked);
  if (isNewer(PACK_FORMAT, raw)) throw new PackImportError(msg("This pack was made for a newer version of Weaver. Update Weaver to use it."));
  const parsed = Pack.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 10).map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new PackImportError(`pack does not match the schema:\n${issues.join("\n")}`);
  }
  const packFindings = scanPack(parsed.data, opts);
  const blockedPack = blockMessage(packFindings, "This pack");
  if (blockedPack) throw new PackImportError(blockedPack);
  // An adventure that can't be started is found now, not when the GM sits down to play it.
  for (const e of parsed.data.content)
    if (e.kind === "adventure") {
      const [problem] = checkAdventure(e, parsed.data.manifest.ruleset);
      if (problem) throw new PackImportError(`${e.name}: ${problem}`);
    }
  return { pack: parsed.data, findings: [...rawFindings, ...packFindings] };
}

/** Unpacks a zip into path -> bytes, enforcing LIMITS. The desktop app passes a Rust implementation that streams. */
export type Unzip = (bytes: Uint8Array) => Promise<Record<string, Uint8Array>>;

export async function importPack(
  bytes: Uint8Array,
  fileName: string,
  opts: { unzip?: Unzip /** The pack is verified as official (signed): it may use reserved ids. */; official?: boolean } = {},
): Promise<ImportedPack> {
  if (bytes.byteLength > LIMITS.maxFileBytes) throw new PackImportError("file is too large");
  const sha256 = await sha256Hex(bytes);

  if (/\.json$/i.test(fileName)) return { ...parsePackJson(bytes, { bundled: opts.official }), sha256, assets: {} };
  if (!/\.zip$/i.test(fileName)) throw new PackImportError("only .json and .zip packs are supported");

  let declaredTotal = 0;
  let entries = 0;
  const rejected: string[] = [];
  let files: Record<string, Uint8Array>;
  if (opts.unzip) {
    try {
      files = await opts.unzip(bytes);
    } catch (e) {
      throw new PackImportError(e instanceof Error ? e.message : String(e));
    }
  } else {
    try {
      files = unzipSync(bytes, {
        filter: (f) => {
          if (f.name.endsWith("/")) return false; // directory entry
          entries++;
          declaredTotal += f.originalSize;
          if (entries > LIMITS.maxEntries || declaredTotal > LIMITS.maxUnzippedBytes) {
            throw new PackImportError("zip has too many entries or is too large when unpacked");
          }
          const ok = safeEntryName(f.name) && (f.name === "pack.json" || ALLOWED_ASSET.test(f.name));
          if (!ok) rejected.push(f.name);
          return ok;
        },
      });
    } catch (e) {
      if (e instanceof PackImportError) throw e;
      throw new PackImportError("could not read zip file");
    }
  }
  if (rejected.length) {
    throw new PackImportError(`zip contains files that are not allowed:\n${rejected.slice(0, 10).join("\n")}`);
  }

  const realTotal = Object.values(files).reduce((n, f) => n + f.byteLength, 0);
  if (realTotal > LIMITS.maxUnzippedBytes) throw new PackImportError("zip is too large when unpacked");

  const json = files["pack.json"];
  if (!json) throw new PackImportError("zip must contain pack.json at its root");
  const { "pack.json": _omit, ...assets } = files;
  void _omit;
  const assetFindings = Object.entries(assets).flatMap(([name, data]) => scanAsset(name, data));
  const blockedAssets = blockMessage(assetFindings, "This pack");
  if (blockedAssets) throw new PackImportError(blockedAssets);
  const parsed = parsePackJson(json, { bundled: opts.official });
  return { ...parsed, findings: [...parsed.findings, ...assetFindings], sha256, assets };
}
