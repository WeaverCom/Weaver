/**
 * Protections for content that comes from outside: packs, characters and campaigns shared as files.
 *
 * Packs are data, never code, and the app renders text as text, never as HTML. This module adds what a
 * schema can't see, so a hostile file is stopped (or at least flagged) before it is stored:
 *
 * - walk the raw JSON: nesting depth, node count, and keys that attack objects (`__proto__`, `constructor`);
 * - scan every string: markup that could run in a browser (script, iframes, event handlers, `javascript:` and
 *   `data:text/html` links) is blocked; web links, markdown images (a tracking pixel), invisible and
 *   direction-changing characters (text that reads one way and means another) are flagged for the user;
 * - check the pack as a whole: how much it holds, ids it must not take (the official `srd-` packs), names that
 *   pose as official ones;
 * - check every image by its real bytes, not its name: the file type must match, nothing script-like may hide
 *   inside, and pictures can't be huge.
 *
 * "block" findings stop the import. "warn" findings are shown to the user, who decides.
 */
import type { Pack } from "./schema";

export type Severity = "block" | "warn";

export interface Finding {
  severity: Severity;
  /** Where it was found: a path like "content[12].description", or "manifest", or an asset name. */
  where: string;
  message: string;
}

export const SECURITY_LIMITS = {
  maxDepth: 40,
  maxNodes: 3_000_000,
  maxEntries: 50_000,
  maxAssetBytes: 5 * 1024 * 1024,
  maxImageSide: 8192,
};

/** Keys that attack objects when merged or copied carelessly. */
const BAD_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/** Markup and links that can execute in a browser. */
const DANGEROUS: [RegExp, string][] = [
  [/<\s*(script|iframe|frame|object|embed|applet|link|meta|base|style|svg|math|form|template)\b/i, "contains markup that can run code"],
  [/<\s*img\b[^>]*\bsrc\s*=/i, "contains an <img> tag that would load something from elsewhere"],
  [/\bon[a-z]{3,}\s*=\s*["'`]/i, "contains an event handler (onclick=, onerror=…)"],
  [/\b(?:javascript|vbscript)\s*:/i, "contains a javascript: or vbscript: link"],
  [/\bdata\s*:\s*(?:text\/html|application\/|image\/svg)/i, "contains a data: link to a page, script or SVG"],
];

/** Things worth showing, not worth blocking. */
const SUSPICIOUS: [RegExp, string][] = [
  [/https?:\/\/[^\s)"'<>]+/i, "contains a web link"],
  [/!\[[^\]]*\]\([^)]*\)/, "contains a markdown image (it could load a picture from elsewhere)"],
  [/[‪-‮⁦-⁩]/, "contains characters that change the reading direction (text can read differently from what it means)"],
  [/[​-‏⁠﻿]/, "contains invisible characters"],
  // biome-ignore lint/suspicious/noControlCharactersInRegex: finding control characters is the point
  [/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/, "contains control characters"],
];

/** Walks raw parsed JSON. Findings are capped so a hostile file can't flood the screen. */
export function scanValue(value: unknown, root = "", maxFindings = 50): Finding[] {
  const findings: Finding[] = [];
  const seenMessage = new Set<string>();
  let nodes = 0;
  const add = (f: Finding) => {
    const key = `${f.severity}|${f.message}|${f.where.replace(/\[\d+\]/g, "[]")}`;
    if (findings.length >= maxFindings || seenMessage.has(key)) return;
    seenMessage.add(key);
    findings.push(f);
  };
  const walk = (v: unknown, path: string, depth: number): void => {
    if (++nodes > SECURITY_LIMITS.maxNodes) {
      add({ severity: "block", where: path || root, message: "is far too large to be a normal file" });
      return;
    }
    if (depth > SECURITY_LIMITS.maxDepth) {
      add({ severity: "block", where: path, message: `is nested more than ${SECURITY_LIMITS.maxDepth} levels deep` });
      return;
    }
    if (typeof v === "string") {
      for (const [re, message] of DANGEROUS) if (re.test(v)) add({ severity: "block", where: path, message });
      // The manifest's attribution and homepage are links by nature.
      const linkOk = /^manifest\.(attribution|homepage)$/.test(path);
      for (const [re, message] of SUSPICIOUS) if (re.test(v) && !(linkOk && /web link/.test(message))) add({ severity: "warn", where: path, message });
      return;
    }
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length && nodes <= SECURITY_LIMITS.maxNodes; i++) walk(v[i], `${path}[${i}]`, depth + 1);
      return;
    }
    if (v && typeof v === "object") {
      for (const key of Object.keys(v)) {
        if (BAD_KEYS.has(key)) {
          add({ severity: "block", where: path ? `${path}.${key}` : key, message: `uses the key "${key}", which attacks how programs copy objects` });
          continue;
        }
        walk((v as Record<string, unknown>)[key], path ? `${path}.${key}` : key, depth + 1);
      }
    }
  };
  walk(value, root, 0);
  return findings;
}

/** Ids official packs use. A downloaded pack must not take one, or it could stand in for the rules. */
const RESERVED_ID = /^srd-/;
const POSING = /\b(official|weaver team|wizards of the coast|wotc|verified|signed)\b/i;

/** Checks that need the parsed pack: size, ids, names that pose as official ones. */
export function scanPack(pack: Pack, opts: { bundled?: boolean } = {}): Finding[] {
  const out: Finding[] = [];
  const m = pack.manifest;
  if (!opts.bundled && RESERVED_ID.test(m.id)) out.push({ severity: "block", where: "manifest.id", message: `"${m.id}" is reserved for the official rules packs` });
  if (/^local-/.test(m.id) && !/private/i.test(m.license))
    out.push({ severity: "block", where: "manifest.id", message: `ids starting with "local-" are for packs made on this device from your own files` });
  if (pack.content.length > SECURITY_LIMITS.maxEntries)
    out.push({ severity: "block", where: "content", message: `holds ${pack.content.length} entries, more than the ${SECURITY_LIMITS.maxEntries} allowed` });
  if (!opts.bundled && (POSING.test(m.name) || POSING.test(m.description) || m.authors.some((a) => POSING.test(a))))
    out.push({ severity: "warn", where: "manifest", message: "describes itself as official or verified; only the Official badge, from a signature, can say that" });
  if (Object.keys(m.dependencies).length > 50) out.push({ severity: "warn", where: "manifest.dependencies", message: "depends on an unusually long list of other packs" });
  const seen = new Set<string>();
  let dup = 0;
  for (const e of pack.content) {
    const k = `${e.kind}:${e.id}`;
    if (seen.has(k)) dup++;
    seen.add(k);
  }
  if (dup) out.push({ severity: "warn", where: "content", message: `${dup} entries share an id with another entry of the same kind; only one of them is used` });
  return out;
}

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((x, i) => b[at + i] === x);

/** What the bytes say a picture is, or undefined when it's none of the allowed types. */
export function sniffImage(bytes: Uint8Array): "png" | "jpeg" | "webp" | undefined {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "webp";
  return undefined;
}

const SCRIPTLIKE = /<\s*(script|html|svg|iframe)\b|<\?php|javascript:/i;

/** Checks an image by what it really is, not what its name says. */
export function scanAsset(name: string, bytes: Uint8Array): Finding[] {
  const out: Finding[] = [];
  const ext = /\.(png|jpe?g|webp)$/i.exec(name)?.[1]?.toLowerCase().replace("jpg", "jpeg");
  const real = sniffImage(bytes);
  if (bytes.byteLength > SECURITY_LIMITS.maxAssetBytes) out.push({ severity: "block", where: name, message: `is larger than ${SECURITY_LIMITS.maxAssetBytes / 1024 / 1024} MB` });
  if (!real) out.push({ severity: "block", where: name, message: "is not a PNG, JPEG or WebP picture, whatever its name says" });
  else if (ext && real !== ext) out.push({ severity: "block", where: name, message: `is named .${ext} but is really a ${real} file` });
  // Pictures that carry a page or script inside (a "polyglot") are how a harmless-looking file smuggles code.
  const text = new TextDecoder("latin1").decode(bytes);
  if (SCRIPTLIKE.test(text)) out.push({ severity: "block", where: name, message: "hides script-like text inside the picture" });
  if (real === "png" && bytes.byteLength > 24) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const w = dv.getUint32(16);
    const h = dv.getUint32(20);
    if (w > SECURITY_LIMITS.maxImageSide || h > SECURITY_LIMITS.maxImageSide || w * h > 64_000_000)
      out.push({ severity: "block", where: name, message: `is ${w}×${h} pixels, far larger than any card or portrait needs` });
  }
  return out;
}

/** A picture embedded as a data URL (portraits, world maps): only real picture types, nothing else. */
export const SAFE_IMAGE_URL = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;

export const isSafeImageUrl = (s: string) => SAFE_IMAGE_URL.test(s);

/** Blocking findings as one error message, or undefined when nothing blocks. */
export function blockMessage(findings: Finding[], what = "This file"): string | undefined {
  const blocks = findings.filter((f) => f.severity === "block");
  if (!blocks.length) return undefined;
  return `${what} was not imported because it looks unsafe:\n${blocks
    .slice(0, 8)
    .map((f) => `• ${f.where}: ${f.message}`)
    .join("\n")}${blocks.length > 8 ? `\n…and ${blocks.length - 8} more` : ""}`;
}
