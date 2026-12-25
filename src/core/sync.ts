/**
 * Bring-your-own sync. Weaver runs no server: it reads and writes plain JSON files in storage the user
 * picks and controls (a folder that Dropbox, Google Drive, OneDrive or Syncthing keeps in sync, and
 * later other providers). The user is responsible for that storage.
 *
 * Only characters and campaigns sync. Packs never do (private packs must stay on the device), nor do
 * settings, API keys, chats or flags.
 *
 * Layout inside the chosen folder:
 *   characters/<id>.json   one character
 *   campaigns/<id>.json    one campaign
 *   deleted.json           { "<id>": "<deletedAt>" } so deletions spread instead of coming back
 *
 * Merge rule: per record, the newest `updatedAt` wins; a deletion wins over any older edit.
 */
import { Character, CHARACTER_RECORD } from "./character";
import { Campaign, CAMPAIGN_RECORD } from "./campaign";
import { isNewer, type Format } from "./versions";
import type { ZodType } from "zod";

/** What a sync provider must do. Paths use "/" and are relative to the provider's root. */
export interface SyncStore {
  /** File names (not paths) directly inside `dir`; [] when the folder doesn't exist yet. */
  list(dir: string): Promise<string[]>;
  /** File text, or undefined when it doesn't exist. */
  read(path: string): Promise<string | undefined>;
  /** Creates parent folders as needed. */
  write(path: string, text: string): Promise<void>;
  remove(path: string): Promise<void>;
}

export interface LocalData {
  characters: Character[];
  campaigns: Campaign[];
  tombstones: Record<string, string>;
}

/** A record saved by a newer Weaver, which this one can name but not open. */
export interface NewerRecord {
  kind: "character" | "campaign" | "pack";
  id: string;
  name: string;
}

export interface SyncResult {
  /** Records to save on this device (newer elsewhere). */
  save: { characters: Character[]; campaigns: Campaign[] };
  /** Ids to delete on this device (deleted elsewhere). */
  remove: { characters: string[]; campaigns: string[] };
  tombstones: Record<string, string>;
  sent: number;
  received: number;
  /** Files in the folder that couldn't be read (damaged, or from a newer Weaver). Left untouched. */
  skipped: string[];
  /**
   * Records saved by a newer Weaver. Left untouched, and never overwritten from this device, even
   * by an older copy of the same record here: that would replace them with a cut-down copy.
   */
  newer: NewerRecord[];
}

async function readJson(store: SyncStore, path: string): Promise<unknown> {
  const text = await store.read(path);
  return text === undefined ? undefined : JSON.parse(text);
}

const newest = (a: string | undefined, b: string | undefined) => (!a ? b : !b ? a : a > b ? a : b);

export async function syncWith(store: SyncStore, local: LocalData): Promise<SyncResult> {
  const result: SyncResult = { save: { characters: [], campaigns: [] }, remove: { characters: [], campaigns: [] }, tombstones: { ...local.tombstones }, sent: 0, received: 0, skipped: [], newer: [] };

  let remoteTombs: Record<string, string> = {};
  try {
    const raw = await readJson(store, "deleted.json");
    if (raw && typeof raw === "object") remoteTombs = Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  } catch {
    result.skipped.push("deleted.json");
  }
  for (const [id, at] of Object.entries(remoteTombs)) result.tombstones[id] = newest(result.tombstones[id], at)!;

  async function one<T extends { id: string; updatedAt: string }>(dir: string, schema: ZodType<T>, format: Format, local: T[], save: T[], remove: string[]) {
    const remote = new Map<string, T>();
    /** Ids of records from a newer Weaver: hands off. */
    const held = new Set<string>();
    for (const name of await store.list(dir)) {
      if (!name.endsWith(".json")) continue;
      try {
        const raw = await readJson(store, `${dir}/${name}`);
        const r = schema.safeParse(raw);
        if (r.success) remote.set(r.data.id, r.data);
        else if (isNewer(format, raw)) {
          const x = raw as { id?: unknown; name?: unknown };
          const id = typeof x.id === "string" ? x.id : name.replace(/\.json$/, "");
          held.add(id);
          result.newer.push({ kind: dir === "campaigns" ? "campaign" : "character", id, name: typeof x.name === "string" ? x.name : name });
        } else result.skipped.push(`${dir}/${name}`);
      } catch {
        result.skipped.push(`${dir}/${name}`);
      }
    }
    const localById = new Map(local.map((x) => [x.id, x]));
    for (const id of new Set([...localById.keys(), ...remote.keys()])) {
      if (held.has(id)) continue;
      const l = localById.get(id);
      const r = remote.get(id);
      const deletedAt = result.tombstones[id];
      const latest = newest(l?.updatedAt, r?.updatedAt);
      if (deletedAt && latest && deletedAt >= latest) {
        if (l) remove.push(id);
        if (r) await store.remove(`${dir}/${id}.json`);
        continue;
      }
      if (r && (!l || r.updatedAt > l.updatedAt)) {
        save.push(r);
        result.received++;
      } else if (l && (!r || l.updatedAt > r.updatedAt)) {
        await store.write(`${dir}/${id}.json`, JSON.stringify(l, null, 2));
        result.sent++;
      }
    }
  }

  await one("characters", Character as unknown as ZodType<Character>, CHARACTER_RECORD, local.characters, result.save.characters, result.remove.characters);
  await one("campaigns", Campaign as unknown as ZodType<Campaign>, CAMPAIGN_RECORD, local.campaigns, result.save.campaigns, result.remove.campaigns);

  const changed = Object.keys(result.tombstones).some((id) => remoteTombs[id] !== result.tombstones[id]);
  if (changed) await store.write("deleted.json", JSON.stringify(result.tombstones, null, 2));
  return result;
}

/** An in-memory store, for tests and previews. */
export function memoryStore(files: Record<string, string> = {}): SyncStore & { files: Record<string, string> } {
  return {
    files,
    async list(dir) {
      const prefix = `${dir}/`;
      return Object.keys(files)
        .filter((p) => p.startsWith(prefix) && !p.slice(prefix.length).includes("/"))
        .map((p) => p.slice(prefix.length));
    },
    async read(path) {
      return files[path];
    },
    async write(path, text) {
      files[path] = text;
    },
    async remove(path) {
      delete files[path];
    },
  };
}
