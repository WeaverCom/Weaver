/**
 * Updates. The desktop app updates itself in place with Tauri's updater: it downloads the new version
 * from the GitHub release, checks its signature against the key in tauri.conf.json and installs it over
 * this one. Your data lives in the app's data folder, not inside the app, so it stays as it is.
 * The portable file can't replace itself: it only says a new version is out and links to it.
 * The website is not handled here: it loads the newest version when it opens (see websiteUpdates.ts).
 *
 * Preferences and the time of the last check are per device (localStorage).
 */
import { isTauri } from "@tauri-apps/api/core";
import { useSyncExternalStore } from "react";
import { whatsNew } from "../core/releaseNotes";

export const RELEASES_URL = "https://github.com/WeaverCom/Weaver/releases/latest";
const LATEST_API = "https://api.github.com/repos/WeaverCom/Weaver/releases/latest";

/** How this copy of Weaver can be updated. */
export type UpdateKind = "desktop" | "portable" | "none";
export const updateKind = (): UpdateKind => (isTauri() ? "desktop" : globalThis.location?.protocol === "file:" ? "portable" : "none");

/** A week: after this long without a check (with automatic checks off), Weaver shows a small reminder. */
export const REMIND_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
/** Automatic checks run at most this often. */
const AUTO_EVERY_MS = 12 * 60 * 60 * 1000;

const AUTO_KEY = "weaver.updates.auto";
/** Offline and not checked for this long: worth a message, not only the quiet line. */
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

const LAST_KEY = "weaver.updates.lastCheck";

export type UpdateStatus =
  | { phase: "idle" }
  | { phase: "checking" }
  | { phase: "current" }
  | { phase: "downloading"; version: string; progress?: number }
  /** Desktop: installed on the next restart. Portable: download it from the release page. */
  | { phase: "ready"; version: string; notes?: string }
  | { phase: "error"; message: string };

interface State {
  auto: boolean;
  lastCheck: number | null;
  /** No internet, as far as this device can tell: an update may be out without Weaver knowing. */
  offline: boolean;
  status: UpdateStatus;
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: kept for this session only */
  }
}

let state: State = {
  auto: read(AUTO_KEY) !== "off",
  lastCheck: Number(read(LAST_KEY)) || null,
  offline: globalThis.navigator?.onLine === false,
  status: { phase: "idle" },
};
const listeners = new Set<() => void>();
function setState(patch: Partial<State>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

globalThis.addEventListener?.("offline", () => setState({ offline: true }));
globalThis.addEventListener?.("online", () => setState({ offline: false }));

/** The website looked for a new version (websiteUpdates.ts): whether it could reach the site. */
export function noteWebsiteCheck(reached: boolean) {
  if (!reached) return setState({ offline: true });
  const now = Date.now();
  write(LAST_KEY, String(now));
  setState({ offline: false, lastCheck: now });
}

/** Offline for long enough since the last check that others may well have a newer version. */
export const maybeOutdated = (s: Pick<State, "offline" | "lastCheck">, now = Date.now()): boolean => s.offline && s.lastCheck !== null && now - s.lastCheck >= STALE_AFTER_MS;

/** "0.3.0", and on the website also the day and commit it was built from: "0.3.0 (2026-12-25 bdaa3cf)". */
export function versionLabel(): string {
  const build = document.querySelector<HTMLMetaElement>('meta[name="weaver-build"]')?.content;
  return build ? `${__APP_VERSION__} (${build})` : __APP_VERSION__;
}

export function useUpdates(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

export function setAutoUpdates(on: boolean) {
  write(AUTO_KEY, on ? "on" : "off");
  setState({ auto: on });
}

/** Whether to show the weekly reminder: automatic checks are off and nobody has checked for a week. */
export function needsReminder(s: Pick<State, "auto" | "lastCheck">, now = Date.now()): boolean {
  return updateKind() !== "none" && !s.auto && (s.lastCheck === null || now - s.lastCheck >= REMIND_AFTER_MS);
}

/** "0.10.1" > "0.9.3"; a pre-release ("1.0.0-beta.1") counts as older than its release. */
export function newerVersion(latest: string, current: string): boolean {
  const parse = (v: string) => {
    const [core, pre] = v.replace(/^v/, "").split("-", 2);
    return { nums: core.split(".").map((n) => Number.parseInt(n, 10) || 0), pre };
  };
  const a = parse(latest);
  const b = parse(current);
  for (let i = 0; i < 3; i++) {
    const d = (a.nums[i] ?? 0) - (b.nums[i] ?? 0);
    if (d) return d > 0;
  }
  return !a.pre && !!b.pre;
}

/** The desktop update waiting to be installed (downloaded already). */
let pending: { install: () => Promise<void> } | null = null;

/**
 * Looks for a new version. On the desktop a new version is downloaded straight away, then waits for
 * a restart (`restartToUpdate`), so nothing closes while you're working.
 */
export async function checkForUpdates(): Promise<UpdateStatus> {
  const kind = updateKind();
  if (kind === "none") return state.status;
  if (state.status.phase === "checking" || state.status.phase === "downloading") return state.status;
  if (state.status.phase === "ready") return state.status;
  setState({ status: { phase: "checking" } });
  try {
    const status = kind === "desktop" ? await checkDesktop() : await checkPortable();
    const now = Date.now();
    write(LAST_KEY, String(now));
    setState({ status, lastCheck: now });
    return status;
  } catch (e) {
    const status: UpdateStatus = { phase: "error", message: e instanceof Error ? e.message : String(e) };
    setState({ status });
    return status;
  }
}

async function checkDesktop(): Promise<UpdateStatus> {
  const { check } = await import("@tauri-apps/plugin-updater");
  const update = await check();
  if (!update) return { phase: "current" };
  const version = update.version;
  setState({ status: { phase: "downloading", version } });
  let total = 0;
  let done = 0;
  await update.download((e) => {
    if (e.event === "Started") total = e.data.contentLength ?? 0;
    else if (e.event === "Progress") {
      done += e.data.chunkLength;
      if (total) setState({ status: { phase: "downloading", version, progress: Math.min(1, done / total) } });
    }
  });
  pending = { install: () => update.install() };
  return { phase: "ready", version, notes: update.body };
}

async function checkPortable(): Promise<UpdateStatus> {
  const r = await fetch(LATEST_API, { headers: { Accept: "application/vnd.github+json" } });
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  const release = (await r.json()) as { tag_name?: string; body?: string };
  const latest = release.tag_name?.replace(/^v/, "");
  if (!latest || !newerVersion(latest, __APP_VERSION__)) return { phase: "current" };
  return { phase: "ready", version: latest, notes: release.body && whatsNew(release.body) };
}

/** Desktop: installs the downloaded update and opens the new version. Your data is not touched. */
export async function restartToUpdate() {
  if (!pending) return;
  await pending.install();
  const { relaunch } = await import("@tauri-apps/plugin-process");
  await relaunch();
}

/** Startup: checks on its own when automatic checks are on and the last check is old enough. */
export function autoCheckDue(now = Date.now()): boolean {
  return updateKind() !== "none" && state.auto && (state.lastCheck === null || now - state.lastCheck >= AUTO_EVERY_MS);
}
