/** Settings > Updates, the startup check, and the small update notice in the side rail. */
import { useEffect } from "react";
import { toast } from "sonner";
import { isTauri } from "@tauri-apps/api/core";
import { ArrowUpCircle, BellOff, CloudOff, RefreshCw } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { t, tn } from "@/i18n";
import {
  autoCheckDue,
  checkForUpdates,
  maybeOutdated,
  needsReminder,
  RELEASES_URL,
  restartToUpdate,
  setAutoUpdates,
  updateKind,
  type UpdateStatus,
  useUpdates,
  versionLabel,
} from "../platform/updates";
import { reloadToUpdate, useWebsiteUpdate } from "../platform/websiteUpdates";
import { InstallSettings } from "./InstallApp";
import { Button, cx, Note } from "./kit";

function openReleases() {
  if (isTauri()) void import("@tauri-apps/plugin-opener").then((o) => o.openUrl(RELEASES_URL));
  else window.open(RELEASES_URL, "_blank", "noopener");
}

async function restart() {
  try {
    await restartToUpdate();
  } catch (e) {
    toast.error(t("The update couldn't be installed: {error}", { error: e instanceof Error ? e.message : String(e) }), {
      action: { label: t("Download it"), onClick: openReleases },
    });
  }
}

/** Tells the person about a new version once, right after it is found. */
function announce(s: UpdateStatus) {
  if (s.phase !== "ready") return;
  if (updateKind() === "desktop")
    toast(t("Weaver {version} is ready", { version: s.version }), {
      id: "update",
      description: t("Restart to finish. Your data stays."),
      duration: 20000,
      action: { label: t("Restart now"), onClick: () => void restart() },
    });
  else
    toast(t("Weaver {version} is out", { version: s.version }), {
      id: "update",
      description: t("Download the new file from the release page."),
      duration: 20000,
      action: { label: t("Download it"), onClick: openReleases },
    });
}

async function checkAndAnnounce() {
  announce(await checkForUpdates());
}

const OUTDATED_TOAST = "outdated";

/** What being offline means for the version in use. */
const offlineRisk = () => t("Without internet, Weaver can't look for updates. Files from people with a newer version may not open here until you're back online.");

/** App root: checks on startup and every few hours while open, when automatic checks are on. */
export function useUpdateWatcher() {
  const website = useWebsiteUpdate();
  useEffect(() => {
    if (!website) return;
    toast(t("A new version of Weaver is ready"), {
      id: "update",
      description: t("Reload when it suits you. Your data stays."),
      duration: 20000,
      action: { label: t("Reload"), onClick: reloadToUpdate },
    });
  }, [website]);
  const outdated = maybeOutdated(useUpdates());
  useEffect(() => {
    if (!outdated) return;
    toast.warning(t("This version of Weaver may be out of date"), { id: OUTDATED_TOAST, description: offlineRisk(), duration: 20000 });
    return () => void toast.dismiss(OUTDATED_TOAST);
  }, [outdated]);
  useEffect(() => {
    if (updateKind() === "none") return;
    const tick = () => {
      if (autoCheckDue()) void checkAndAnnounce();
    };
    const first = setTimeout(tick, 5000);
    const every = setInterval(tick, 60 * 60 * 1000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, []);
}

const daysSince = (ms: number) => Math.floor((Date.now() - ms) / (24 * 60 * 60 * 1000));

/** Side rail: "update ready", or, with automatic checks off, a quiet weekly reminder to check. */
export function UpdateNotice({ onOpenSettings }: { onOpenSettings: () => void }) {
  const u = useUpdates();
  const website = useWebsiteUpdate();
  const s = u.status;
  if (website)
    return (
      <button type="button" onClick={reloadToUpdate} className="flex h-8 items-center justify-center gap-1.5 rounded-lg border border-gold/70 text-sm text-rail-ink hover:bg-rail-raised">
        <ArrowUpCircle className="size-3.5" />
        {t("Reload to update")}
      </button>
    );
  if (s.phase === "ready")
    return (
      <button
        type="button"
        onClick={() => (updateKind() === "desktop" ? void restart() : openReleases())}
        className="flex h-8 items-center justify-center gap-1.5 rounded-lg border border-gold/70 text-sm text-rail-ink hover:bg-rail-raised"
      >
        <ArrowUpCircle className="size-3.5" />
        {updateKind() === "desktop" ? t("Restart to update to {version}", { version: s.version }) : t("Weaver {version} is out", { version: s.version })}
      </button>
    );
  if (u.offline)
    return (
      <button type="button" onClick={onOpenSettings} title={offlineRisk()} className="flex items-center justify-center gap-1.5 px-1 text-xs text-rail-soft hover:text-rail-ink">
        <CloudOff className="size-3" />
        {t("Offline: may be out of date")}
      </button>
    );
  if (!needsReminder(u)) return null;
  return (
    <button type="button" onClick={onOpenSettings} title={t("Open Settings to check now.")} className="flex items-center justify-center gap-1.5 px-1 text-xs text-rail-soft hover:text-rail-ink">
      <BellOff className="size-3" />
      {u.lastCheck === null ? t("Updates never checked") : tn(daysSince(u.lastCheck), "Updates not checked for {n} day", "Updates not checked for {n} days")}
    </button>
  );
}

function StatusLine({ s }: { s: UpdateStatus }) {
  switch (s.phase) {
    case "checking":
      return <p className="text-sm text-ink-soft">{t("Checking…")}</p>;
    case "current":
      return <p className="text-sm text-ink-soft">{t("You have the newest version.")}</p>;
    case "downloading":
      return (
        <p className="text-sm text-ink-soft">
          {s.progress === undefined
            ? t("Downloading Weaver {version}…", { version: s.version })
            : t("Downloading Weaver {version}… {percent}%", { version: s.version, percent: Math.round(s.progress * 100) })}
        </p>
      );
    case "error":
      return (
        <Note tone="error">
          {t("Couldn't check for updates: {error}", { error: s.message })}{" "}
          <button type="button" className="underline" onClick={openReleases}>
            {t("Open the release page")}
          </button>
        </Note>
      );
    default:
      return null;
  }
}

/** Settings > Updates. */
export function UpdateSettings() {
  const u = useUpdates();
  const website = useWebsiteUpdate();
  const kind = updateKind();
  const s = u.status;
  const busy = s.phase === "checking" || s.phase === "downloading";

  const version = (
    <span className="text-sm text-ink-soft">
      {t("Version {version}", { version: versionLabel() })}
      {u.lastCheck !== null && <>. {t("Last checked {when}", { when: new Date(u.lastCheck).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) })}</>}
    </span>
  );

  return (
    <>
      <section className="flex flex-col gap-3 stitched rounded-xl border border-line bg-surface p-5 shadow-xs">
        <h3 className="font-serif text-xl font-bold">{t("Updates")}</h3>
        {u.offline && (
          <Note tone="warn" title={t("This version of Weaver may be out of date")}>
            {offlineRisk()}
          </Note>
        )}
        {kind === "none" ? (
          <>
            {(website || !u.offline) && (
              <p className="max-w-[72ch] text-sm text-ink-soft">{website ? t("A new version of Weaver is ready") : t("The website gets the newest version each time it opens.")}</p>
            )}
            {version}
            {website && (
              <Button variant="primary" className="self-start" onClick={reloadToUpdate}>
                <ArrowUpCircle /> {t("Reload to update")}
              </Button>
            )}
          </>
        ) : (
          <>
            <p className="max-w-[72ch] text-sm text-ink-soft">
              {kind === "desktop"
                ? t("New versions download in the background and install when you restart. Your data stays.")
                : t("This file can't update itself; Weaver tells you when a new one is out. Back up before switching.")}
            </p>
            <label className="flex cursor-pointer items-start gap-3">
              <Switch className="mt-0.5" checked={u.auto} onCheckedChange={setAutoUpdates} />
              <span>
                <span className="font-medium">{t("Check for updates automatically")}</span>
                <span className="block text-sm text-ink-soft">{t("Recommended.")}</span>
              </span>
            </label>
            {!u.auto && (
              <Note tone="warn" title={t("Not recommended")}>
                <p className="max-w-[72ch] text-sm">{t("You won't be told about new versions. Old versions can cause unpredictable, unexpected errors.")}</p>
              </Note>
            )}
            <div className="flex flex-wrap items-center gap-3">
              {s.phase === "ready" ? (
                kind === "desktop" ? (
                  <Button variant="primary" onClick={() => void restart()}>
                    <ArrowUpCircle /> {t("Restart to update to {version}", { version: s.version })}
                  </Button>
                ) : (
                  <Button variant="primary" onClick={openReleases}>
                    <ArrowUpCircle /> {t("Download Weaver {version}", { version: s.version })}
                  </Button>
                )
              ) : (
                <Button disabled={busy} onClick={() => void checkAndAnnounce()}>
                  <RefreshCw className={cx(busy && "animate-spin")} /> {t("Check for updates")}
                </Button>
              )}
              {version}
            </div>
            <StatusLine s={s} />
            {s.phase === "ready" && s.notes && (
              <details className="text-sm">
                <summary className="cursor-pointer text-ink-soft">{t("What's new")}</summary>
                <p lang="en" className="mt-1 max-w-[72ch] whitespace-pre-wrap">
                  {s.notes}
                </p>
              </details>
            )}
          </>
        )}
      </section>
      <InstallSettings />
    </>
  );
}
