/**
 * Sync folder: a folder the user picks and keeps in sync with their own tool (Dropbox, Google Drive,
 * OneDrive, Syncthing...). Desktop app: a normal path, through the Tauri fs plugin. Browser: the File
 * System Access API (Chrome and Edge), whose folder handle is kept in IndexedDB; the browser asks again
 * for permission after a restart, which needs a click ("Reconnect").
 *
 * The desktop app can only touch folders the user picked in a dialog (no blanket access to the home folder):
 * the dialog adds the picked folder to the fs scope and the persisted-scope plugin keeps it across restarts.
 * A folder saved before that (or whose grant was lost) shows as "needs-permission"; reconnecting opens the
 * picker on it again.
 */
import { isTauri } from "@tauri-apps/api/core";
import { get, set, del, createStore } from "idb-keyval";
import type { SyncStore } from "../core/sync";

const store = createStore("weaver-sync", "kv");
/** "folder" is the personal sync folder; "campaign:<id>" a campaign's shared folder. */
const KEY = "folder";

/** What's saved: a desktop path, or a browser folder handle. */
type Saved = { kind: "path"; path: string } | { kind: "handle"; handle: FileSystemDirectoryHandle; name: string };

export type FolderState = { status: "none" } | { status: "ready"; name: string; store: SyncStore } | { status: "needs-permission"; name: string } | { status: "unsupported" };

type DirHandle = FileSystemDirectoryHandle & {
  queryPermission(o: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission(o: { mode: "readwrite" }): Promise<PermissionState>;
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
};

export const folderSyncSupported = () => isTauri() || "showDirectoryPicker" in window;

function handleStore(root: FileSystemDirectoryHandle): SyncStore {
  async function dirOf(path: string, create: boolean): Promise<{ dir: FileSystemDirectoryHandle; name: string } | undefined> {
    const parts = path.split("/");
    const name = parts.pop()!;
    let dir = root;
    for (const p of parts) {
      try {
        dir = await dir.getDirectoryHandle(p, { create });
      } catch {
        return undefined;
      }
    }
    return { dir, name };
  }
  return {
    async list(path) {
      let dir: FileSystemDirectoryHandle;
      try {
        dir = await root.getDirectoryHandle(path);
      } catch {
        return [];
      }
      const out: string[] = [];
      for await (const [name, h] of (dir as DirHandle).entries()) if (h.kind === "file") out.push(name);
      return out;
    },
    async read(path) {
      const at = await dirOf(path, false);
      if (!at) return undefined;
      try {
        return await (await (await at.dir.getFileHandle(at.name)).getFile()).text();
      } catch {
        return undefined;
      }
    },
    async write(path, text) {
      const at = (await dirOf(path, true))!;
      const w = await (await at.dir.getFileHandle(at.name, { create: true })).createWritable();
      await w.write(text);
      await w.close();
    },
    async remove(path) {
      const at = await dirOf(path, false);
      try {
        await at?.dir.removeEntry(at.name);
      } catch {
        /* already gone */
      }
    },
  };
}

async function pathStore(root: string): Promise<SyncStore> {
  const fs = await import("@tauri-apps/plugin-fs");
  const full = (p: string) => `${root}/${p}`;
  return {
    async list(path) {
      if (!(await fs.exists(full(path)))) return [];
      return (await fs.readDir(full(path))).filter((e) => e.isFile).map((e) => e.name);
    },
    async read(path) {
      return (await fs.exists(full(path))) ? fs.readTextFile(full(path)) : undefined;
    },
    async write(path, text) {
      const dir = full(path).split("/").slice(0, -1).join("/");
      if (!(await fs.exists(dir))) await fs.mkdir(dir, { recursive: true });
      await fs.writeTextFile(full(path), text);
    },
    async remove(path) {
      if (await fs.exists(full(path))) await fs.remove(full(path));
    },
  };
}

/** Whether the desktop app may use this folder (the user picked it in a dialog). */
async function pathAllowed(path: string): Promise<boolean> {
  const fs = await import("@tauri-apps/plugin-fs");
  try {
    await fs.exists(path);
    return true;
  } catch {
    return false;
  }
}

/** Desktop: pick a folder in the system dialog, which also grants the app access to it. */
async function pickPath(key: string, title: string, defaultPath?: string): Promise<FolderState | undefined> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const path = await open({ directory: true, multiple: false, title, ...(defaultPath ? { defaultPath } : {}) });
  if (typeof path !== "string") return undefined;
  await set(key, { kind: "path", path } satisfies Saved, store);
  return loadFolder(key);
}

/** The saved folder, ready to use if permission is still granted. */
export async function loadFolder(key = KEY): Promise<FolderState> {
  if (!folderSyncSupported()) return { status: "unsupported" };
  const saved = await get<Saved>(key, store);
  if (!saved) return { status: "none" };
  if (saved.kind === "path") return (await pathAllowed(saved.path)) ? { status: "ready", name: saved.path, store: await pathStore(saved.path) } : { status: "needs-permission", name: saved.path };
  const h = saved.handle as DirHandle;
  return (await h.queryPermission({ mode: "readwrite" })) === "granted" ? { status: "ready", name: saved.name, store: handleStore(h) } : { status: "needs-permission", name: saved.name };
}

/** After a browser restart: ask for permission again (must run from a click). */
export async function reconnectFolder(key = KEY, title = "Weaver sync folder"): Promise<FolderState> {
  const saved = await get<Saved>(key, store);
  if (saved?.kind === "path") return (await pickPath(key, title, saved.path)) ?? loadFolder(key);
  if (saved?.kind !== "handle") return loadFolder(key);
  const h = saved.handle as DirHandle;
  return (await h.requestPermission({ mode: "readwrite" })) === "granted" ? { status: "ready", name: saved.name, store: handleStore(h) } : { status: "needs-permission", name: saved.name };
}

/** Let the user pick the folder (must run from a click). Returns undefined if they cancelled. */
export async function chooseFolder(key = KEY, title = "Weaver sync folder"): Promise<FolderState | undefined> {
  if (isTauri()) return pickPath(key, title);
  if (!("showDirectoryPicker" in window)) return { status: "unsupported" };
  try {
    const handle = await (window as unknown as { showDirectoryPicker(o: { mode: "readwrite"; id?: string }): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({
      mode: "readwrite",
      id: key === KEY ? "weaver-sync" : "weaver-campaign",
    });
    await set(key, { kind: "handle", handle, name: handle.name } satisfies Saved, store);
    return { status: "ready", name: handle.name, store: handleStore(handle) };
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return undefined;
    throw e;
  }
}

export async function forgetFolder(key = KEY): Promise<void> {
  await del(key, store);
}
