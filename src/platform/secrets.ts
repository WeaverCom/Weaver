/**
 * Secrets (API keys): the OS keychain in the desktop app. Returns false when the keychain isn't
 * available (e.g. no Secret Service on a Linux desktop, or running in a browser), so the caller can
 * fall back to app storage and tell the user.
 */
import { invoke, isTauri } from "@tauri-apps/api/core";

export async function secretSet(name: string, value: string): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    await invoke("secret_set", { name, value });
    return true;
  } catch {
    return false;
  }
}

export async function secretGet(name: string): Promise<string | undefined> {
  if (!isTauri()) return undefined;
  try {
    return (await invoke<string | null>("secret_get", { name })) ?? undefined;
  } catch {
    return undefined;
  }
}

export async function secretDelete(name: string): Promise<void> {
  if (!isTauri()) return;
  try {
    await invoke("secret_delete", { name });
  } catch {
    // nothing stored
  }
}
