/**
 * Back up and restore everything on this device: characters, campaigns and the player's own packs. On the
 * website this is the only safe copy, because the browser can clear its storage.
 */
import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { BackupError, makeBackup, parseBackup, restorePlan } from "../core/backup";
import { db } from "../storage/db";
import { saveTextFile } from "../platform/files";
import { ask } from "./confirm";
import { Button, Note } from "./kit";
import { t, tn } from "@/i18n";

export function BackupSettings() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    try {
      const [characters, campaigns, packs] = await Promise.all([db.listCharacters(), db.listCampaigns(), db.listPacks()]);
      const backup = makeBackup(characters, campaigns, packs);
      const day = new Date().toISOString().slice(0, 10);
      if (await saveTextFile(`weaver-backup-${day}.json`, JSON.stringify(backup), { name: "Weaver backup", ext: "json", mime: "application/json" })) {
        localStorage.setItem("weaver.changesSinceBackup", "0");
        toast.success(
          t("Backup saved: {characters}, {campaigns}, {packs}.", {
            characters: tn(characters.length, "{n} character", "{n} characters"),
            campaigns: tn(campaigns.length, "{n} campaign", "{n} campaigns"),
            packs: tn(backup.packs.length, "{n} pack", "{n} packs"),
          }),
        );
      }
    } finally {
      setBusy(false);
    }
  }

  async function restore(file: File) {
    setError(null);
    try {
      const parsed = parseBackup(await file.text());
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
        toast(t("Everything in this backup is already on this device."));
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
    <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5 shadow-xs">
      <h3 className="font-serif text-xl font-bold">{t("Backup")}</h3>
      <p className="max-w-[72ch] text-sm text-ink-soft">
        {isTauri()
          ? t("One file with your characters, campaigns and the packs you made or added. Keep it somewhere safe, or use it to move to another device.")
          : t(
              "Everything is saved only in this browser, which can clear it (for example when you clear browsing data). Save a backup file now and then: it holds your characters, campaigns and the packs you made or added.",
            )}
      </p>
      <p className="max-w-[72ch] text-xs text-ink-soft">{t("API keys are never put in a backup. A backup can include private packs: don't share it.")}</p>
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
      {error && (
        <Note tone="error" title={t("Couldn't restore")} onDismiss={() => setError(null)}>
          {error}
        </Note>
      )}
    </section>
  );
}
