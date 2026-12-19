/**
 * Character export/import.
 *
 * File format (JSON): { format: "weaver.characters", version, exportedAt, characters: [...], packs: [...] }
 * - One file holds one or many characters (single export or a full backup).
 * - `packs` lists the packs the characters use (id, name, version) so the importer can say what's
 *   missing. Pack CONTENT is never included: private packs stay on the device that converted them.
 * - `version` + MIGRATIONS keep old files loading after the format changes: each migration upgrades
 *   the raw file by one version, then the result is validated against the current Character schema
 *   (whose defaults fill in fields added since).
 */
import { blockMessage, scanValue } from "./packSecurity";
import { z } from "zod";
import { Character, CHARACTER_RECORD } from "./character";
import { defineFormat, isNewer, upgrade } from "./versions";
import type { PackManifest } from "./schema";

export const FILE_FORMAT = "weaver.characters";
export const FILE_VERSION = 1;

export interface PackReference {
  id: string;
  name: string;
  version: string;
  private: boolean;
}

export interface CharacterFile {
  format: typeof FILE_FORMAT;
  version: number;
  exportedAt: string;
  characters: Character[];
  packs: PackReference[];
}

type Raw = Record<string, unknown>;

/**
 * The character file's format (core/versions.ts): the envelope; the characters inside carry their own. The
 * earliest builds saved a bare character with no envelope: it's wrapped into one first, then upgraded.
 */
export const CHARACTER_FILE = defineFormat({ kind: "character file", field: "version", current: FILE_VERSION, steps: [] });
const wrapBare = (raw: Raw): Raw => ({ format: FILE_FORMAT, version: 1, exportedAt: new Date().toISOString(), characters: [raw], packs: [] });

const REF = /^([a-z0-9][a-z0-9-]*):[a-z0-9][a-z0-9-]*$/;

/** Every pack id the character points at, found by scanning all `pack:id` strings. */
export function packsUsed(c: Character): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === "string") {
      const m = v.match(REF);
      if (m) out.add(m[1]);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(c);
  return out;
}

export function exportCharacters(characters: Character[], installed: { manifest: PackManifest; private?: boolean }[]): CharacterFile {
  const used = new Set(characters.flatMap((c) => [...packsUsed(c)]));
  return {
    format: FILE_FORMAT,
    version: FILE_VERSION,
    exportedAt: new Date().toISOString(),
    characters,
    packs: installed.filter((p) => used.has(p.manifest.id)).map((p) => ({ id: p.manifest.id, name: p.manifest.name, version: p.manifest.version, private: !!p.private })),
  };
}

export class ImportError extends Error {}

export interface ParsedImport {
  characters: Character[];
  /** Packs the file says it needs that aren't installed (or that the characters reference but the file doesn't list). */
  missingPacks: PackReference[];
  /** Installed packs older than what the file was made with. */
  olderPacks: { id: string; installed: string; needed: string }[];
  /** Characters that failed validation (by name), skipped. */
  skipped: string[];
  /** Characters saved by a newer Weaver (by name), left out: this version can't read them without losing parts. */
  newer: string[];
}

const versionCmp = (a: string, b: string) => {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
};

const Envelope = z.object({ format: z.literal(FILE_FORMAT), version: z.number().int(), characters: z.array(z.unknown()), packs: z.array(z.unknown()).default([]) });

export function parseCharacterFile(text: string, installed: PackManifest[]): ParsedImport {
  let raw: Raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ImportError("This file isn't valid JSON.");
  }
  if (!raw || typeof raw !== "object") throw new ImportError("This file isn't a Weaver character file.");
  // Character files come from other people: stop anything that attacks objects or carries script-like markup.
  const unsafe = blockMessage(scanValue(raw), "This character file");
  if (unsafe) throw new ImportError(unsafe);

  // A bare character (no envelope, from the earliest builds) is wrapped into one.
  if (raw.format !== FILE_FORMAT) {
    if (!("abilityScores" in raw)) throw new ImportError("This file isn't a Weaver character file.");
    raw = wrapBare(raw);
  }
  if (isNewer(CHARACTER_FILE, raw)) throw new ImportError("This file was made by a newer version of Weaver. Update Weaver to open it.");
  raw = upgrade(CHARACTER_FILE, raw) as Raw;

  const env = Envelope.safeParse(raw);
  if (!env.success) throw new ImportError("The file is damaged or incomplete.");
  const characters: Character[] = [];
  const skipped: string[] = [];
  const newer: string[] = [];
  for (const c of env.data.characters) {
    const r = Character.safeParse(c);
    if (r.success) characters.push(r.data);
    else (isNewer(CHARACTER_RECORD, c) ? newer : skipped).push(String((c as Raw)?.name ?? "unnamed"));
  }
  if (characters.length === 0)
    throw new ImportError(
      newer.length && !skipped.length
        ? "This file was made by a newer version of Weaver. Update Weaver to open it."
        : skipped.length || newer.length
          ? "None of the characters in this file could be read."
          : "No characters in this file.",
    );

  const listed = env.data.packs.filter((p): p is PackReference => !!p && typeof p === "object" && typeof (p as Raw).id === "string");
  const installedById = new Map(installed.map((m) => [m.id, m]));
  const needed = new Map(listed.map((p) => [p.id, p]));
  for (const c of characters) for (const id of packsUsed(c)) if (!needed.has(id)) needed.set(id, { id, name: id, version: "0.0.0", private: false });

  return {
    characters,
    skipped,
    newer,
    missingPacks: [...needed.values()].filter((p) => !installedById.has(p.id)),
    olderPacks: [...needed.values()]
      .filter((p) => installedById.has(p.id) && versionCmp(installedById.get(p.id)!.version, p.version) < 0)
      .map((p) => ({ id: p.id, installed: installedById.get(p.id)!.version, needed: p.version })),
  };
}

/** Gives an imported character a fresh id (for "keep both"). */
export function asCopy(c: Character): Character {
  return { ...c, id: crypto.randomUUID(), name: `${c.name} (imported)`, updatedAt: new Date().toISOString() };
}

export const fileNameFor = (characters: Character[]) => `${characters.length === 1 ? characters[0].name.replace(/[^\w\- ]+/g, "").trim() || "character" : "weaver-characters"}.weaver.json`;
