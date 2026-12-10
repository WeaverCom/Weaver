/**
 * Folder sync: the controller App registers with (`registerSync`), the Settings section, and the small
 * status shown in the sidebar. See core/sync.ts for what syncs and how conflicts resolve.
 */
import { useState, useSyncExternalStore } from "react";
import { Copy, FolderSync, KeyRound, RefreshCw, Unplug } from "lucide-react";
import { toast } from "sonner";
import { syncWith, type LocalData, type SyncResult, type SyncStore } from "../core/sync";
import { Identity, identityCode, parseIdentityCode } from "../core/identity";
import { getIdentity, mergeInIdentity, replaceIdentity } from "../platform/identityStore";
import { chooseFolder, folderSyncSupported, forgetFolder, loadFolder, reconnectFolder, type FolderState } from "../platform/syncFolder";
import { Button, cx, inputClass, Note } from "./kit";
import { ask } from "./confirm";
import { t } from "@/i18n";

interface State {
  folder: FolderState;
  busy: boolean;
  lastSync?: Date;
  error?: string;
}
let state: State = { folder: { status: "none" }, busy: false };
const listeners = new Set<() => void>();
const setState = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
export const useSyncState = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );

interface Handlers {
  getLocal: () => Promise<LocalData>;
  apply: (r: SyncResult) => Promise<void>;
}
let handlers: Handlers | null = null;
let again = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** App calls this once loaded. Starts syncing if a folder is set up and usable. */
export async function registerSync(h: Handlers) {
  handlers = h;
  try {
    setState({ folder: await loadFolder() });
  } catch (e) {
    setState({ error: String(e) });
  }
  void syncNow();
}

export async function syncNow(): Promise<void> {
  if (!handlers || state.folder.status !== "ready") return;
  if (state.busy) {
    again = true;
    return;
  }
  const store = state.folder.store;
  setState({ busy: true, error: undefined });
  try {
    const result = await syncWith(store, await handlers.getLocal());
    await handlers.apply(result);
    await syncIdentity(store);
    setState({ lastSync: new Date() });
    if (result.skipped.length) console.warn("Sync skipped unreadable files", result.skipped);
  } catch (e) {
    setState({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    setState({ busy: false });
  }
  if (again) {
    again = false;
    void syncNow();
  }
}

/**
 * Your identity (signing key and campaign sign-ins) travels to your other devices through this folder,
 * as identity.json. For each part the older copy wins, so all devices settle on the same identity.
 */
async function syncIdentity(store: SyncStore) {
  let theirs: Identity | undefined;
  try {
    const text = await store.read("identity.json");
    const r = text ? Identity.safeParse(JSON.parse(text)) : undefined;
    theirs = r?.success ? r.data : undefined;
  } catch {
    /* damaged: rewritten below */
  }
  const merged = theirs ? await mergeInIdentity(theirs) : await getIdentity();
  if (JSON.stringify(merged) !== JSON.stringify(theirs)) await store.write("identity.json", JSON.stringify(merged, null, 2));
}

/** After a local change: sync a few seconds later, once the player pauses. */
export function scheduleSync() {
  if (state.folder.status !== "ready") return;
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), 3000);
}

async function choose() {
  try {
    const f = await chooseFolder();
    if (!f) return;
    setState({ folder: f });
    await syncNow();
    if (!state.error) toast.success(t("Sync folder connected."));
  } catch (e) {
    setState({ error: e instanceof Error ? e.message : String(e) });
  }
}

async function reconnect() {
  try {
    setState({ folder: await reconnectFolder() });
    await syncNow();
  } catch (e) {
    setState({ error: e instanceof Error ? e.message : String(e) });
  }
}

async function forget() {
  if (!(await ask({ title: t("Stop syncing?"), body: t("Your characters stay on this device, and the files stay in the folder. Nothing is deleted."), action: t("Stop syncing") }))) return;
  await forgetFolder();
  setState({ folder: { status: "none" }, lastSync: undefined, error: undefined });
}

const time = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** Settings > Sync between devices. */
export function SyncSettings() {
  const s = useSyncState();
  const f = s.folder;
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 shadow-xs">
      <div>
        <h3 className="font-serif text-2xl font-bold">{t("Sync between devices")}</h3>
        <p className="mt-1 max-w-[68ch] text-ink-soft">
          {t(
            "Pick a folder that your own sync app keeps up to date on all your devices (Dropbox, Google Drive, OneDrive, Syncthing…). Weaver saves your characters and campaigns there as files and reads changes made on your other devices.",
          )}
        </p>
        <p className="mt-2 max-w-[68ch] text-sm text-ink-soft">
          {t("Weaver has no server and stores nothing: the folder and the service that syncs it are yours, under that service's terms. Packs, settings and API keys never sync.")}
        </p>
        <p className="mt-2 max-w-[68ch] text-sm font-medium">
          {t("This folder is for your own devices only: don't share it with other players. To play with others, connect the party on the Campaigns page.")}
        </p>
      </div>
      {f.status === "unsupported" || !folderSyncSupported() ? (
        <Note tone="info">{t("This browser can't use a sync folder. Use Chrome or Edge, or the desktop app. You can still move characters with Export all and Import file.")}</Note>
      ) : f.status === "none" ? (
        <div>
          <Button variant="primary" onClick={choose}>
            <FolderSync /> {t("Choose a sync folder…")}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p>
            {t("Folder: {name}", { name: f.name })}
            {f.status === "ready" && (
              <span className="text-ink-soft">
                {" · "}
                {s.busy ? t("Syncing…") : s.lastSync ? t("Last synced at {time}", { time: time(s.lastSync) }) : t("Not synced yet")}
              </span>
            )}
          </p>
          {f.status === "needs-permission" && <Note tone="warn">{t("The browser needs your permission again to use this folder.")}</Note>}
          <div className="flex flex-wrap gap-2">
            {f.status === "needs-permission" ? (
              <Button variant="primary" onClick={reconnect}>
                <FolderSync /> {t("Reconnect")}
              </Button>
            ) : (
              <Button variant="primary" disabled={s.busy} onClick={() => void syncNow()}>
                <RefreshCw className={cx(s.busy && "animate-spin")} /> {t("Sync now")}
              </Button>
            )}
            <Button onClick={choose}>{t("Change folder…")}</Button>
            <Button onClick={forget}>
              <Unplug /> {t("Stop syncing")}
            </Button>
          </div>
        </div>
      )}
      {s.error && <Note tone="error">{t("Sync failed: {error}", { error: s.error })}</Note>}
    </section>
  );
}

/** Sidebar: a quiet status, or a button when the browser needs permission again. */
export function SyncStatus() {
  const s = useSyncState();
  const f = s.folder;
  if (f.status === "needs-permission")
    return (
      <button type="button" onClick={reconnect} className="flex h-8 items-center justify-center gap-1.5 rounded-lg border border-gold/70 text-sm text-rail-ink hover:bg-rail-raised">
        <FolderSync className="size-3.5" /> {t("Reconnect sync folder")}
      </button>
    );
  if (f.status !== "ready") return null;
  return (
    <button type="button" onClick={() => void syncNow()} title={t("Sync now")} className="flex items-center justify-center gap-1.5 px-1 text-xs text-rail-soft hover:text-rail-ink">
      <RefreshCw className={cx("size-3", s.busy && "animate-spin")} />
      {s.error ? t("Sync failed") : s.busy ? t("Syncing…") : s.lastSync ? t("Synced at {time}", { time: time(s.lastSync) }) : t("Sync folder connected")}
    </button>
  );
}

/** Settings: move your identity to another device by hand (when you don't use a sync folder). */
export function IdentitySettings() {
  const [code, setCode] = useState("");
  const [shown, setShown] = useState<string | null>(null);
  async function use() {
    const i = parseIdentityCode(code);
    if (!i) {
      toast.error(t("That isn't a Weaver transfer code."));
      return;
    }
    if (
      !(await ask({ title: t("Use this transfer code here?"), body: t("This device will act as you in your campaigns. Only do this with a code from your own device."), action: t("Use this code") }))
    )
      return;
    await replaceIdentity(i);
    setCode("");
    toast.success(t("Done. This device now acts as you in your campaigns."));
  }
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5 shadow-xs">
      <div>
        <h3 className="font-serif text-2xl font-bold">{t("Using your campaigns on another device")}</h3>
        <p className="mt-1 max-w-[68ch] text-ink-soft">
          {t(
            "When your campaigns are connected, Weaver marks what you send so your GM knows it's really you. Another computer or phone needs the same mark: a sync folder takes it there by itself; otherwise copy this code and paste it on the other device.",
          )}
        </p>
      </div>
      <Note tone="warn">{t("Anyone with this code can act as you in your campaigns. Only paste it on your own devices, and never send it to anyone.")}</Note>
      <div className="flex flex-wrap gap-2">
        {shown === null ? (
          <Button onClick={async () => setShown(identityCode(await getIdentity()))}>
            <KeyRound /> {t("Show my transfer code")}
          </Button>
        ) : (
          <>
            <input readOnly aria-label={t("Transfer code")} className={cx(inputClass, "min-w-[16rem] flex-1 font-mono text-xs")} value={shown} onFocus={(e) => e.target.select()} />
            <Button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(shown);
                  toast.success(t("Copied."));
                } catch {
                  toast.error(t("Couldn't copy. Select the text and copy it by hand."));
                }
              }}
            >
              <Copy /> {t("Copy")}
            </Button>
            <Button onClick={() => setShown(null)}>{t("Hide")}</Button>
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          aria-label={t("Paste a code from your other device")}
          placeholder={t("Paste a code from your other device")}
          className={cx(inputClass, "min-w-[16rem] flex-1 font-mono text-xs")}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <Button disabled={!code.trim()} onClick={use}>
          {t("Use this code")}
        </Button>
      </div>
    </section>
  );
}
