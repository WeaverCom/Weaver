/**
 * Local-only persistence (IndexedDB inside the webview). Nothing leaves the device. Records are JSON; when
 * the person protects Weaver with a password (storage/protection.ts), their personal records (characters,
 * campaigns, chats, flags, notifications, sound scenes, their own and private packs, the assistant settings) are stored sealed with the
 * data key (storage/keyring.ts). Bundled packs and translations are public and stay as they are.
 */
import type { NewerRecord } from "../core/sync";
import type { Box } from "../core/notifications";
import type { SoundBox } from "../core/soundscape";
import { createStore, del, delMany, entries, get, keys, set, setMany } from "idb-keyval";
import type { EntryTranslation } from "../i18n/content";
import { Character, CHARACTER_RECORD } from "../core/character";
import { isNewer } from "../core/versions";
import { Pack, PACK_FORMAT } from "../core/schema";
import type { ProviderSettings } from "../agent/types";
import { Campaign, CAMPAIGN_RECORD } from "../core/campaign";
import { secretDelete, secretGet, secretSet } from "../platform/secrets";
import { isVault, type Vault } from "../core/vault";
import { LockedError, protect, reveal } from "./keyring";

const keyName = (provider: string) => `assistant-api-key:${provider}`;

const characters = createStore("weaver-characters", "kv");
const packs = createStore("weaver-packs", "kv");
const settings = createStore("weaver-settings", "kv");
const chats = createStore("weaver-chats", "kv");
/** Translations of pack content, by "<language>:<entry ref>". */
const translations = createStore("weaver-translations", "kv");
const campaigns = createStore("weaver-campaigns", "kv");
/** Deleted characters and campaigns (id -> deletedAt), so a sync doesn't bring them back. */
const tombstones = createStore("weaver-tombstones", "kv");

/** Problems the player flagged on an entry or a character, to send to whoever maintains the content. */
const flags = createStore("weaver-flags", "kv");
/** The notifications of this device (ui/notifications.tsx), as one record. */
const notifications = createStore("weaver-notifications", "kv");
/** The sound scenes of this device (core/soundscape.ts), as one record. */
const sounds = createStore("weaver-sounds", "kv");
/** Audio files the person added, by id. Stored as they are; their names are in the record above. */
const audio = createStore("weaver-audio", "kv");

export interface Flag {
  id: string;
  createdAt: string;
  /** What was flagged: a pack entry (by ref) or a character (by id). */
  target: { kind: "entry" | "character"; ref: string; name: string; detail: string; ruleset?: string };
  note: string;
  /** For a character flag: the character as it was, so the problem can be reproduced. */
  snapshot?: unknown;
}

/** A saved assistant conversation for one character. */
export interface StoredChat {
  provider: string;
  /** Provider-native history (only reused with the same provider). */
  native: unknown;
  /** What the player saw, provider-neutral. */
  transcript: { role: "user" | "assistant" | "status" | "error"; text: string }[];
}

export interface StoredPack {
  pack: Pack;
  sha256: string;
  enabled: boolean;
  /** bundled = ships with Weaver; imported = from a file or registry; authored = made in the Workshop. */
  source: "bundled" | "imported" | "authored";
  /** Converted from files the user provided (the community data format). Never publishable. */
  private?: boolean;
  /** Where it was installed from, and the trusted key that signed it (Official) if any. */
  registry?: { url: string; name: string; verifiedBy?: string };
  importedAt: string;
}

type Store = ReturnType<typeof createStore>;

/** Every record of a store, opened. One that can't be opened (damaged) is left out; being locked is an error. */
async function openAll<T>(name: string, store: Store): Promise<[string, T][]> {
  const rows = await entries<string, unknown>(store);
  const out: [string, T][] = [];
  for (const [id, raw] of rows) {
    try {
      out.push([id, await reveal<T>(name, id, raw)]);
    } catch (e) {
      if (e instanceof LockedError) throw e;
      console.warn(`Couldn't open ${name}/${id}`, e);
    }
  }
  return out;
}

const put = async (name: string, store: Store, id: string, value: unknown) => set(id, await protect(name, id, value), store);
const getOne = async <T>(name: string, store: Store, id: string): Promise<T | undefined> => {
  const raw = await get<unknown>(id, store);
  return raw === undefined ? undefined : reveal<T>(name, id, raw);
};

/** Packs that are the person's own (made in the Workshop, or converted from their files) are sealed; the rest are public. */
const personalPack = (p: StoredPack) => !!p.private || p.source === "authored";

/** The personal stores, by the name their seals carry. */
const PERSONAL: [string, Store][] = [
  ["characters", characters],
  ["campaigns", campaigns],
  ["chats", chats],
  ["flags", flags],
  ["notifications", notifications],
  ["sounds", sounds],
];

export const db = {
  async listCharacters(): Promise<Character[]> {
    return (await openAll("characters", characters)).flatMap(([, v]) => {
      const r = Character.safeParse(v);
      return r.success ? [r.data] : [];
    });
  },
  saveCharacter: (c: Character) => put("characters", characters, c.id, c),
  deleteCharacter: async (id: string) => {
    await del(id, characters);
    await del(id, chats);
    await set(id, new Date().toISOString(), tombstones);
  },

  async listCampaigns(): Promise<Campaign[]> {
    return (await openAll("campaigns", campaigns)).flatMap(([, v]) => {
      const r = Campaign.safeParse(v);
      return r.success ? [r.data] : [];
    });
  },
  saveCampaign: (c: Campaign) => put("campaigns", campaigns, c.id, c),
  deleteCampaign: async (id: string) => {
    await del(id, campaigns);
    await set(id, new Date().toISOString(), tombstones);
  },
  listTombstones: async (): Promise<Record<string, string>> => Object.fromEntries(await entries<string, string>(tombstones)),
  saveTombstones: (rows: Record<string, string>) => setMany(Object.entries(rows), tombstones),
  getChat: (characterId: string) => getOne<StoredChat>("chats", chats, characterId),
  saveChat: (characterId: string, chat: StoredChat) => put("chats", chats, characterId, chat),
  deleteChat: (characterId: string) => del(characterId, chats),

  getNotifications: () => getOne<Box>("notifications", notifications, "box"),
  saveNotifications: (box: Box) => put("notifications", notifications, "box", box),

  /** As it was saved: SoundBox reads it (and refuses one from a newer Weaver). */
  getSounds: () => getOne<unknown>("sounds", sounds, "box"),
  saveSounds: (box: SoundBox) => put("sounds", sounds, "box", box),
  /** Kept as plain bytes: Safari's private windows can't keep a Blob, as Weaver did until 0.5.2. */
  async getAudio(id: string): Promise<Blob | undefined> {
    const kept = await get<Blob | { type: string; bytes: ArrayBuffer }>(id, audio);
    return kept && !(kept instanceof Blob) ? new Blob([kept.bytes], { type: kept.type }) : kept;
  },
  saveAudio: async (id: string, file: Blob) => set(id, { type: file.type, bytes: await file.arrayBuffer() }, audio),
  deleteAudio: (id: string) => del(id, audio),

  async listFlags(): Promise<Flag[]> {
    const rows = await openAll<Flag>("flags", flags);
    return rows.map(([, v]) => v).sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  },
  saveFlag: (f: Flag) => put("flags", flags, f.id, f),
  deleteFlag: (id: string) => del(id, flags),
  clearFlags: async () => delMany(await keys(flags), flags),

  async listPacks(): Promise<StoredPack[]> {
    const rows = await openAll<StoredPack>("packs", packs);
    // Re-read every stored pack through the current schema: packs saved by an older version get the defaults
    // that newer fields have (empty lists, flags), so nothing downstream meets a missing field.
    return rows.flatMap(([, v]) => {
      const parsed = Pack.safeParse(v.pack);
      return parsed.success ? [{ ...v, pack: parsed.data }] : [];
    });
  },
  savePack: (p: StoredPack) => (personalPack(p) ? put("packs", packs, p.pack.manifest.id, p) : set(p.pack.manifest.id, p, packs)),
  deletePack: (id: string) => del(id, packs),

  async listTranslations(locale: string): Promise<[string, EntryTranslation][]> {
    const rows = await entries<string, EntryTranslation>(translations);
    return rows.filter(([k]) => k.startsWith(`${locale}:`)).map(([k, v]) => [k.slice(locale.length + 1), v]);
  },
  saveTranslations: (locale: string, rows: [string, EntryTranslation][]) =>
    setMany(
      rows.map(([ref, v]) => [`${locale}:${ref}`, v]),
      translations,
    ),
  async clearTranslations(locale: string) {
    const all = await keys<string>(translations);
    await delMany(
      all.filter((k) => k.startsWith(`${locale}:`)),
      translations,
    );
  },

  getRegistries: async () => (await get<string[]>("registries", settings)) ?? [],
  saveRegistries: (urls: string[]) => set("registries", urls, settings),
  /** Settings with the key filled in from the keychain when it's stored there. */
  async getAssistantSettings(): Promise<ProviderSettings | undefined> {
    const s = await getOne<ProviderSettings & { keyInKeychain?: boolean }>("settings", settings, "assistant");
    if (!s?.keyInKeychain) return s;
    const { keyInKeychain: _k, ...rest } = s;
    void _k;
    return { ...rest, apiKey: (await secretGet(keyName(s.provider))) ?? "" };
  },
  /** Stores the key in the OS keychain when possible. Returns where the key went. */
  async saveAssistantSettings(s: ProviderSettings): Promise<"keychain" | "app-storage" | "none"> {
    if (!s.apiKey) {
      await secretDelete(keyName(s.provider));
      await put("settings", settings, "assistant", s);
      return "none";
    }
    if (await secretSet(keyName(s.provider), s.apiKey)) {
      await put("settings", settings, "assistant", { ...s, apiKey: "", keyInKeychain: true });
      return "keychain";
    }
    await put("settings", settings, "assistant", s);
    return "app-storage";
  },

  /** Characters, campaigns and packs on this device from a newer Weaver (after going back to an older one): kept untouched. */
  async listNewer(): Promise<NewerRecord[]> {
    const out: NewerRecord[] = [];
    for (const [name, store, format, kind] of [
      ["characters", characters, CHARACTER_RECORD, "character"],
      ["campaigns", campaigns, CAMPAIGN_RECORD, "campaign"],
    ] as const)
      for (const [id, raw] of await openAll<unknown>(name, store)) if (isNewer(format, raw)) out.push({ kind, id, name: String((raw as { name?: unknown }).name ?? "") });
    for (const [id, p] of await openAll<StoredPack>("packs", packs)) if (isNewer(PACK_FORMAT, p?.pack)) out.push({ kind: "pack", id, name: String(p.pack?.manifest?.name ?? "") });
    return out;
  },

  /** The password vault (core/vault.ts), when Weaver is protected. Stored as it is: it's what opens the rest. */
  async getVault(): Promise<Vault | undefined> {
    const v = await get<unknown>("vault", settings);
    return isVault(v) ? v : undefined;
  },
  saveVault: (v: Vault | undefined) => (v ? set("vault", v, settings) : del("vault", settings)),

  /**
   * Re-stores every personal record opened with `from` and sealed with `to` (either may be none): turning
   * protection on or off, or moving to another vault's key. All records are read first, then written.
   */
  async reseal(from: CryptoKey | undefined, to: CryptoKey | undefined): Promise<void> {
    const plan: [Store, [string, unknown][]][] = [];
    for (const [name, store] of PERSONAL) {
      const rows: [string, unknown][] = [];
      for (const [id, raw] of await entries<string, unknown>(store)) rows.push([id, await protect(name, id, await reveal(name, id, raw, from ?? null), to ?? null)]);
      plan.push([store, rows]);
    }
    const packRows: [string, unknown][] = [];
    for (const [id, raw] of await entries<string, unknown>(packs)) {
      const p = await reveal<StoredPack>("packs", id, raw, from ?? null);
      if (personalPack(p)) packRows.push([id, await protect("packs", id, p, to ?? null)]);
    }
    plan.push([packs, packRows]);
    const assistant = await get<unknown>("assistant", settings);
    if (assistant !== undefined) plan.push([settings, [["assistant", await protect("settings", "assistant", await reveal("settings", "assistant", assistant, from ?? null), to ?? null)]]]);
    for (const [store, rows] of plan) if (rows.length) await setMany(rows, store);
  },
};
