/**
 * Saving files: native save dialog in the desktop app (Tauri), a normal download in a browser.
 * Opening files uses a plain <input type="file"> everywhere, so it needs nothing here.
 */
import { isTauri } from "@tauri-apps/api/core";

/** Returns false if the user cancelled the save dialog. */
export async function saveTextFile(
  fileName: string,
  text: string,
  kind: { name: string; ext: string; mime: string } = { name: "Weaver characters", ext: "json", mime: "application/json" },
): Promise<boolean> {
  if (isTauri()) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const { writeTextFile } = await import("@tauri-apps/plugin-fs");
    const path = await save({ defaultPath: fileName, filters: [{ name: kind.name, extensions: [kind.ext] }] });
    if (!path) return false;
    await writeTextFile(path, text);
    return true;
  }
  const url = URL.createObjectURL(new Blob([text], { type: kind.mime }));
  const a = Object.assign(document.createElement("a"), { href: url, download: fileName });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
