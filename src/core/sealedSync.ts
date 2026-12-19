/**
 * A sync folder (or the person's own Firebase) under password protection: every file is sealed with the data
 * key (core/vault.ts), and `vault.json` (the data key wrapped by the password) sits next to them, so another
 * device opens the folder with the same password and reads the same files.
 *
 * While a folder has a vault, files that aren't sealed are ignored: anyone able to drop files in the folder
 * can't slip in a character or an identity. A protected device seals a folder that isn't yet (rewriting
 * what's there, then adding the vault).
 */
import type { SyncStore } from "./sync";
import { isSealed, isVault, openText, sealText, type Vault } from "./vault";

export const VAULT_FILE = "vault.json";
/** The folders and files a personal sync folder holds (see core/sync.ts and the identity sync). */
const DIRS = ["characters", "campaigns"];
const FILES = ["deleted.json", "identity.json"];

const aad = (path: string) => `sync:${path}`;

/** The folder's vault: undefined when it has none; "damaged" when the file is there but unreadable. */
export async function readVault(store: SyncStore): Promise<Vault | "damaged" | undefined> {
  const text = await store.read(VAULT_FILE);
  if (text === undefined) return undefined;
  try {
    const v = JSON.parse(text);
    return isVault(v) ? v : "damaged";
  } catch {
    return "damaged";
  }
}

export const writeVault = (store: SyncStore, vault: Vault) => store.write(VAULT_FILE, JSON.stringify(vault, null, 2));

/** The same store, reading and writing sealed files. */
export function sealedStore(inner: SyncStore, key: CryptoKey): SyncStore {
  return {
    list: (dir) => inner.list(dir),
    remove: (path) => inner.remove(path),
    async read(path) {
      const text = await inner.read(path);
      if (text === undefined) return undefined;
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        return undefined;
      }
      // Not sealed: not trusted in a protected folder.
      if (!isSealed(parsed)) return undefined;
      return openText(key, parsed, aad(path));
    },
    async write(path, text) {
      await inner.write(path, JSON.stringify(await sealText(key, text, aad(path))));
    },
  };
}

/** Seals the files a folder already has (those not sealed yet), before its vault is written. */
export async function sealFolder(inner: SyncStore, key: CryptoKey): Promise<number> {
  const sealed = sealedStore(inner, key);
  const paths = [...FILES];
  for (const dir of DIRS) for (const name of await inner.list(dir)) paths.push(`${dir}/${name}`);
  let n = 0;
  for (const path of paths) {
    const text = await inner.read(path);
    if (text === undefined) continue;
    try {
      if (isSealed(JSON.parse(text))) continue;
    } catch {
      continue;
    }
    await sealed.write(path, text);
    n++;
  }
  return n;
}
