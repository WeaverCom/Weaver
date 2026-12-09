/**
 * Local-only persistence (IndexedDB inside the webview). Nothing leaves the
 * device. Everything is plain JSON, so export/import (or a sync tool the user
 * picks, e.g. Firebase) can be layered on top. Sync and data protection are
 * out of scope for Weaver itself.
 */
import { createStore, del, delMany, entries, get, keys, set, setMany } from "idb-keyval";
import type { EntryTranslation } from "../i18n/content";
import { Character } from "../core/character";
import { Pack } from "../core/schema";
import type { ProviderSettings } from "../agent/types";
import { Campaign } from "../core/campaign";
import { secretDelete, secretGet, secretSet } from "../platform/secrets";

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

export const db = {
  async listCharacters(): Promise<Character[]> {
    const rows = await entries<string, unknown>(characters);
    return rows.flatMap(([, v]) => {
      const r = Character.safeParse(v);
      return r.success ? [r.data] : [];
    });
  },
  saveCharacter: (c: Character) => set(c.id, c, characters),
  deleteCharacter: async (id: string) => {
    await del(id, characters);
    await del(id, chats);
    await set(id, new Date().toISOString(), tombstones);
  },

  async listCampaigns(): Promise<Campaign[]> {
    const rows = await entries<string, unknown>(campaigns);
    return rows.flatMap(([, v]) => {
      const r = Campaign.safeParse(v);
      return r.success ? [r.data] : [];
    });
  },
  saveCampaign: (c: Campaign) => set(c.id, c, campaigns),
  deleteCampaign: async (id: string) => {
    await del(id, campaigns);
    await set(id, new Date().toISOString(), tombstones);
  },
  listTombstones: async (): Promise<Record<string, string>> => Object.fromEntries(await entries<string, string>(tombstones)),
  saveTombstones: (rows: Record<string, string>) => setMany(Object.entries(rows), tombstones),
  getChat: (characterId: string) => get<StoredChat>(characterId, chats),
  saveChat: (characterId: string, chat: StoredChat) => set(characterId, chat, chats),
  deleteChat: (characterId: string) => del(characterId, chats),

  async listFlags(): Promise<Flag[]> {
    const rows = await entries<string, Flag>(flags);
    return rows.map(([, v]) => v).sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  },
  saveFlag: (f: Flag) => set(f.id, f, flags),
  deleteFlag: (id: string) => del(id, flags),
  clearFlags: async () => delMany(await keys(flags), flags),

  async listPacks(): Promise<StoredPack[]> {
    const rows = await entries<string, StoredPack>(packs);
    // Re-read every stored pack through the current schema: packs saved by an older version get the defaults
    // that newer fields have (empty lists, flags), so nothing downstream meets a missing field.
    return rows.flatMap(([, v]) => {
      const parsed = Pack.safeParse(v.pack);
      return parsed.success ? [{ ...v, pack: parsed.data }] : [];
    });
  },
  savePack: (p: StoredPack) => set(p.pack.manifest.id, p, packs),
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
    const s = await get<ProviderSettings & { keyInKeychain?: boolean }>("assistant", settings);
    if (!s?.keyInKeychain) return s;
    const { keyInKeychain: _k, ...rest } = s;
    void _k;
    return { ...rest, apiKey: (await secretGet(keyName(s.provider))) ?? "" };
  },
  /** Stores the key in the OS keychain when possible. Returns where the key went. */
  async saveAssistantSettings(s: ProviderSettings): Promise<"keychain" | "app-storage" | "none"> {
    if (!s.apiKey) {
      await secretDelete(keyName(s.provider));
      await set("assistant", s, settings);
      return "none";
    }
    if (await secretSet(keyName(s.provider), s.apiKey)) {
      await set("assistant", { ...s, apiKey: "", keyInKeychain: true }, settings);
      return "keychain";
    }
    await set("assistant", s, settings);
    return "app-storage";
  },
};
