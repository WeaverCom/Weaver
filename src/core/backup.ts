/**
 * One file with everything a player keeps on this device: characters, campaigns and the packs they made or
 * added (not the bundled core). The website keeps data in the browser, which can be cleared, so this is the way
 * to keep it safe or move it to another device. API keys and other secrets are never included.
 *
 * A backup file is treated as untrusted on restore (it may come from someone else): every part is checked with
 * the same schema and security scan as a character file or a pack.
 */
import { Character, CHARACTER_RECORD } from "./character";
import { Campaign, CAMPAIGN_RECORD } from "./campaign";
import { defineFormat, isNewer, upgrade } from "./versions";
import { Scene } from "./soundscape";
import { parsePackJson, PackImportError } from "./importPack";
import { blockMessage, scanValue } from "./packSecurity";
import type { Pack } from "./schema";

export const BACKUP_FORMAT = "weaver-backup";
/** The backup file's own format (core/versions.ts): the envelope; characters and campaigns inside carry theirs. */
export const BACKUP_FILE = defineFormat({ kind: "backup", field: "version", current: 1, steps: [] });
export const BACKUP_VERSION = BACKUP_FILE.current;

/** The packs a backup carries: everything except the bundled ones, which every copy of Weaver has. */
export interface BackupPack {
  pack: Pack;
  enabled: boolean;
  source: "imported" | "authored";
  private?: boolean;
}

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  createdAt: string;
  characters: Character[];
  campaigns: Campaign[];
  packs: BackupPack[];
  /** The GM's sound scenes, without audio files of their own. Backups from before them have none. */
  scenes?: Scene[];
}

export class BackupError extends Error {}

export function makeBackup(characters: Character[], campaigns: Campaign[], packs: { pack: Pack; enabled: boolean; source: string; private?: boolean }[], scenes: Scene[] = []): Backup {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    characters,
    campaigns,
    packs: packs.filter((p) => p.source !== "bundled").map((p) => ({ pack: p.pack, enabled: p.enabled, source: p.source as BackupPack["source"], ...(p.private ? { private: true } : {}) })),
    ...(scenes.length ? { scenes } : {}),
  };
}

export interface ParsedBackup {
  createdAt: string;
  characters: Character[];
  campaigns: Campaign[];
  packs: BackupPack[];
  scenes: Scene[];
  /** Parts that couldn't be read, by name, so the player knows what's missing. */
  skipped: string[];
  /** Characters and campaigns saved by a newer Weaver (by name), left out until Weaver is updated. */
  newer: string[];
}

export function parseBackup(text: string): ParsedBackup {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError("This file isn't valid JSON.");
  }
  if (!raw || typeof raw !== "object" || raw.format !== BACKUP_FORMAT) throw new BackupError("This file isn't a Weaver backup.");
  if (isNewer(BACKUP_FILE, raw)) throw new BackupError("This backup was made by a newer version of Weaver. Update Weaver to restore it.");
  raw = upgrade(BACKUP_FILE, raw) as Record<string, unknown>;
  const list = (k: string) => (Array.isArray(raw[k]) ? (raw[k] as unknown[]) : []);
  const skipped: string[] = [];
  const name = (x: unknown) => String((x as { name?: unknown; manifest?: { name?: unknown } })?.name ?? (x as { pack?: { manifest?: { name?: unknown } } })?.pack?.manifest?.name ?? "unnamed");

  // Characters and campaigns: the same scan as a character file, then the schema.
  const people = { characters: list("characters"), campaigns: list("campaigns"), scenes: list("scenes") };
  const unsafe = blockMessage(scanValue(people), "This backup");
  if (unsafe) throw new BackupError(unsafe);
  // Records from a newer Weaver are left out (and listed): read here they'd lose what this version doesn't know.
  const newer: string[] = [];
  const characters: Character[] = [];
  for (const c of people.characters) {
    const r = Character.safeParse(c);
    if (r.success) characters.push(r.data);
    else (isNewer(CHARACTER_RECORD, c) ? newer : skipped).push(name(c));
  }
  const campaigns: Campaign[] = [];
  for (const c of people.campaigns) {
    const r = Campaign.safeParse(c);
    if (r.success) campaigns.push(r.data);
    else (isNewer(CAMPAIGN_RECORD, c) ? newer : skipped).push(name(c));
  }

  const scenes: Scene[] = [];
  for (const s of people.scenes) {
    const r = Scene.safeParse(s);
    if (r.success) scenes.push(r.data);
    else skipped.push(name(s));
  }

  // Packs: exactly like importing a pack file.
  const packs: BackupPack[] = [];
  for (const p of list("packs")) {
    const entry = p as Partial<BackupPack>;
    try {
      const { pack } = parsePackJson(new TextEncoder().encode(JSON.stringify(entry.pack)));
      packs.push({ pack, enabled: entry.enabled !== false, source: entry.source === "authored" ? "authored" : "imported", ...(entry.private ? { private: true } : {}) });
    } catch (e) {
      skipped.push(`${name(p)}${e instanceof PackImportError ? ` (${e.message})` : ""}`);
    }
  }
  return { createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "", characters, campaigns, packs, scenes, skipped, newer };
}

/** What a restore changes: things the device doesn't have, and things the backup has a newer copy of. */
export function restorePlan<T extends { id: string; updatedAt: string }>(incoming: T[], current: T[]): T[] {
  const byId = new Map(current.map((x) => [x.id, x]));
  return incoming.filter((x) => {
    const have = byId.get(x.id);
    return !have || x.updatedAt > have.updatedAt;
  });
}
