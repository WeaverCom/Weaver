/**
 * Pack import for the current platform: in the desktop app, zips are unpacked in Rust with streaming
 * size limits; in a browser, by fflate in memory (with declared-size checks). Validation is the same.
 */
import { invoke, isTauri } from "@tauri-apps/api/core";
import { importPack, type ImportedPack, type Unzip } from "../core/importPack";

const rustUnzip: Unzip = async (bytes) => {
  const r = await invoke<{ packJson: string; assets: Record<string, string> }>("unpack_pack_zip", bytes);
  const files: Record<string, Uint8Array> = { "pack.json": new TextEncoder().encode(r.packJson) };
  for (const [path, b64] of Object.entries(r.assets)) files[path] = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
  return files;
};

export function importPackFile(bytes: Uint8Array, fileName: string): Promise<ImportedPack> {
  return importPack(bytes, fileName, isTauri() ? { unzip: rustUnzip } : {});
}
