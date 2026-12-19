/**
 * Back up and restore everything on this device: characters, campaigns and the player's own packs. On the
 * website this is the only safe copy, because the browser can clear its storage. When Weaver is password
 * protected, the backup file is sealed with the same password (core/vault.ts); restoring it asks for it.
 */
import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { BackupError, makeBackup, parseBackup, restorePlan } from "../core/backup";
import { db } from "../storage/db";
import { saveTextFile } from "../platform/files";
import { ask } from "./confirm";
import { Button, cx, inputClass, Note } from "./kit";
import { isSealedFile, openFile, sealFile, WrongPassword, type SealedFile } from "../core/vault";
import { dataKey } from "../storage/keyring";
import { t, tn } from "@/i18n";

/**
 * Saves a backup file of everything (sealed with the password when Weaver is protected). True when saved.
 * Also used before turning protection on, so there's a copy if the password is ever lost.
 */
export async function saveBackup(): Promise<boolean> {
  const [characters, campaigns, packs] = await Promise.all([db.listCharacters(), db.listCampaigns(), db.listPacks()]);
  const backup = makeBackup(characters, campaigns, packs);
  const day = new Date().toISOString().slice(0, 10);
  const key = dataKey();
  const vault = key && (await db.getVault());
  const text = key && vault ? JSON.stringify(await sealFile(key, vault, "weaver-backup", JSON.stringify(backup))) : JSON.stringify(backup);
  if (!(await saveTextFile(`weaver-backup-${day}.json`, text, { name: "Weaver backup", ext: "json", mime: "application/json" }))) return false;
  localStorage.setItem("weaver.changesSinceBackup", "0");
  toast.success(
    t("Backup saved: {characters}, {campaigns}, {packs}.", {
      characters: tn(characters.length, "{n} character", "{n} characters"),
      campaigns: tn(campaigns.length, "{n} campaign", "{n} campaigns"),
      packs: tn(backup.packs.length, "{n} pack", "{n} packs"),
    }),
  );
  return true;
}

export function BackupSettings() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** A sealed backup waiting for its password. */
  const [sealed, setSealed] = useState<SealedFile | null>(null);
  const [password, setPassword] = useState("");

  async function save() {
    setBusy(true);
    try {
      await saveBackup();
    } finally {
      setBusy(false);
    }
  }

  async function restore(file: File) {
    setError(null);
    const text = await file.text();
    try {
      const f = JSON.parse(text);
      if (isSealedFile(f)) {
        setSealed(f);
        return;
      }
    } catch {
      /* not JSON: parseBackup says so below */
    }
    await restoreText(text);
  }

  async function openSealed() {
    if (!sealed) return;
    setBusy(true);
    try {
      const text = await openFile(sealed, password);
      setSealed(null);
      setPassword("");
      await restoreText(text);
    } catch (e) {
      setError(e instanceof WrongPassword ? t("That password isn't right.") : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function restoreText(text: string) {
    setError(null);
    try {
      const parsed = parseBackup(text);
      const [characters, campaigns, packs] = await Promise.all([db.listCharacters(), db.listCampaigns(), db.listPacks()]);
      const newCharacters = restorePlan(parsed.characters, characters);
      const newCampaigns = restorePlan(parsed.campaigns, campaigns);
      const installed = new Map(packs.map((p) => [p.pack.manifest.id, p]));
      // A pack is restored when it's missing or the backup has a newer version; bundled packs are never replaced.
      const newPacks = parsed.packs.filter((p) => {
        const have = installed.get(p.pack.manifest.id);
        return !have || (have.source !== "bundled" && have.pack.manifest.version !== p.pack.manifest.version);
      });
      const total = newCharacters.length + newCampaigns.length + newPacks.length;
      if (!total) {
        toast(
          parsed.newer.length
            ? t("Saved by a newer version of Weaver, so left out until you update: {list}", { list: parsed.newer.join(", ") })
            : t("Everything in this backup is already on this device."),
        );
        return;
      }
      const ok = await ask({
        title: t("Restore this backup?"),
        body: [
          t("It adds or updates {characters}, {campaigns} and {packs}. Newer copies already on this device are kept.", {
            characters: tn(newCharacters.length, "{n} character", "{n} characters"),
            campaigns: tn(newCampaigns.length, "{n} campaign", "{n} campaigns"),
            packs: tn(newPacks.length, "{n} pack", "{n} packs"),
          }),
          parsed.skipped.length ? t("Some parts can't be read and are left out: {list}", { list: parsed.skipped.join(", ") }) : "",
          parsed.newer.length ? t("Saved by a newer version of Weaver, so left out until you update: {list}", { list: parsed.newer.join(", ") }) : "",
        ]
          .filter(Boolean)
          .join(" "),
        action: t("Restore"),
      });
      if (!ok) return;
      for (const c of newCharacters) await db.saveCharacter(c);
      for (const c of newCampaigns) await db.saveCampaign(c);
      for (const p of newPacks)
        await db.savePack({
          pack: p.pack,
          enabled: p.enabled,
          source: p.source,
          ...(p.private ? { private: true } : {}),
          sha256: p.source === "authored" ? "authored" : "restored",
          importedAt: new Date().toISOString(),
        });
      toast.success(t("Backup restored. Reloading…"));
      setTimeout(() => window.location.reload(), 800);
    } catch (e) {
      setError(e instanceof BackupError ? t(e.message) : String(e));
    }
  }

  return (
    <section className="flex flex-col gap-3 stitched rounded-xl border border-line bg-surface p-5 shadow-xs">
      <h3 className="font-serif text-xl font-bold">{t("Backup")}</h3>
      <p className="max-w-[72ch] text-sm text-ink-soft">
        {isTauri() ? t("One file with your characters, campaigns and packs.") : t("Data lives only in this browser and can be cleared. Save a backup now and then.")}
      </p>
      <p className="max-w-[72ch] text-xs text-ink-soft">
        {dataKey() ? t("No API keys. Sealed with your password: it opens only with it.") : t("No API keys. May hold private packs: don't share it.")}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={busy} onClick={save}>
          <Download /> {t("Save a backup")}
        </Button>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-line px-3.5 py-1.5 font-medium hover:bg-sunken">
          <Upload className="size-4" /> {t("Restore a backup…")}
          <input
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void restore(f);
            }}
          />
        </label>
      </div>
      {sealed && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void openSealed();
          }}
        >
          <label className="flex flex-col gap-1 text-sm">
            {t("This backup is sealed with a password. Type it to restore:")}
            <input autoFocus type="password" autoComplete="current-password" className={cx(inputClass, "max-w-xs")} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <Button type="submit" variant="primary" disabled={!password || busy}>
            {t("Open backup")}
          </Button>
          <Button type="button" variant="quiet" onClick={() => (setSealed(null), setPassword(""))}>
            {t("Cancel")}
          </Button>
        </form>
      )}
      {error && (
        <Note tone="error" title={t("Couldn't restore")} onDismiss={() => setError(null)}>
          {error}
        </Note>
      )}
    </section>
  );
}
