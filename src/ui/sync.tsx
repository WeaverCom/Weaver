/**
 * Sync between one person's devices, through a folder and/or their own Firebase: the controller App registers with (`registerSync`), the Settings section, and the small
 * status shown in the menu. See core/sync.ts for what syncs and how conflicts resolve.
 */
import { useState, useSyncExternalStore } from "react";
import { Copy, FolderSync, KeyRound, RefreshCw, Unplug } from "lucide-react";
import { toast } from "sonner";
import { isTauri } from "@tauri-apps/api/core";
import { syncWith, type LocalData, type NewerRecord, type SyncResult, type SyncStore } from "../core/sync";
import { Identity, identityCode, parseIdentityCode, type PersonalSync } from "../core/identity";
import { newCampaignKey } from "../core/seal";
import { readVault, sealedStore, sealFolder, writeVault } from "../core/sealedSync";
import { WrongPassword, type Vault } from "../core/vault";
import { dataKey } from "../storage/keyring";
import { db } from "../storage/db";
import { adoptVault, takeNewerVault } from "../storage/protection";
import { getIdentity, mergeInIdentity, replaceIdentity, saveIdentity } from "../platform/identityStore";
import { claimProject, parseFirebaseConfig, personalStore, WrongKeyError, type PersonalStore, type ProjectOwner } from "../platform/firebase";
import { chooseFolder, folderSyncSupported, forgetFolder, loadFolder, reconnectFolder, type FolderState } from "../platform/syncFolder";
import { Button, ChoiceCard, cx, inputClass, Note } from "./kit";
import { ask } from "./confirm";
import { askIfTaken } from "./firebaseOwner";
import { ConnectWizard } from "./guide/ConnectWizard";
import { t } from "@/i18n";

interface State {
  folder: FolderState;
  /** The person's own Firebase project, when connected (the link lives in their identity). */
  cloud?: { projectId: string };
  busy: boolean;
  /** False until the saved folder and Firebase link have been looked up. */
  loaded: boolean;
  lastSync?: Date;
  error?: string;
  /** The error is Firebase data this device can't open (sealed with a key it doesn't have). */
  wrongKey?: boolean;
  /** The folder (or Firebase) is protected with a password this device doesn't use yet: its vault, to open. */
  locked?: Vault;
  /** Records there saved by a newer Weaver: left alone until this one is updated. */
  newer?: NewerRecord[];
}
let state: State = { folder: { status: "none" }, busy: false, loaded: false };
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
let cloud: { link: PersonalSync; store: PersonalStore } | undefined;

export const namesOf = (list: NewerRecord[]) => list.map((x) => x.name).join(", ");
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const connected = () => state.folder.status === "ready" || !!cloud;

/** Follows the link in the identity: connects, switches project, or disconnects. */
async function loadCloud() {
  const link = (await getIdentity()).personalSync;
  if (JSON.stringify(link) === JSON.stringify(cloud?.link)) return;
  cloud = link && { link, store: personalStore(link) };
  setState({ cloud: link && { projectId: link.projectId } });
}

/** How often to look for changes from other devices while Weaver is on screen. */
const POLL_MS = 30_000;
function startPolling() {
  const visible = () => document.visibilityState === "visible";
  setInterval(() => visible() && void syncNow(), POLL_MS);
  document.addEventListener("visibilitychange", () => visible() && void syncNow());
  window.addEventListener("online", () => void syncNow());
}

/** App calls this once loaded. Starts syncing if a folder or Firebase is set up and usable. */
export async function registerSync(h: Handlers) {
  const first = !handlers;
  handlers = h;
  try {
    setState({ folder: await loadFolder() });
    await loadCloud();
  } catch (e) {
    setState({ error: errorText(e) });
  }
  setState({ loaded: true });
  if (first) startPolling();
  void syncNow();
}

export async function syncNow(): Promise<void> {
  if (!handlers || !connected()) return;
  if (state.busy) {
    again = true;
    return;
  }
  setState({ busy: true, error: undefined, wrongKey: false });
  try {
    const stores: SyncStore[] = [];
    if (state.folder.status === "ready") stores.push(state.folder.store);
    if (cloud) {
      await cloud.store.refresh();
      void claimProject(cloud.link); // connected before Weaver kept who set a project up
      stores.push(cloud.store);
    }
    const newer = new Map<string, NewerRecord>();
    for (const raw of stores) {
      const store = await underPassword(raw);
      if (!store) continue;
      const result = await syncWith(store, await handlers.getLocal());
      await handlers.apply(result);
      await syncIdentity(store);
      if (result.skipped.length) console.warn("Sync skipped unreadable files", result.skipped);
      for (const n of result.newer) newer.set(`${n.kind}:${n.id}`, n);
    }
    await loadCloud(); // another device may have connected or moved the Firebase link
    const list = [...newer.values()].sort((a, b) => a.name.localeCompare(b.name));
    if (JSON.stringify(list) !== JSON.stringify(state.newer ?? []) && list.length)
      toast.warning(t("Saved by a newer version of Weaver: {list}. Update Weaver to get it; until then it's left as it is.", { list: namesOf(list) }));
    setState({ lastSync: new Date(), newer: list });
  } catch (e) {
    setState({ error: errorText(e), wrongKey: e instanceof WrongKeyError });
  } finally {
    setState({ busy: false });
  }
  if (again) {
    again = false;
    void syncNow();
  }
}

/**
 * The store to sync through, under password protection (core/sealedSync.ts):
 * - neither this device nor the store protected: as it is;
 * - this device protected, the store not yet: the store is sealed (its files, then its vault);
 * - both, with the same data key: sealed; the newer password (vault) wins on both sides;
 * - the store protected, this device not (or with another key): nothing syncs until the store's password
 *   is typed here (`locked`), which moves this device onto that vault.
 */
async function underPassword(store: SyncStore): Promise<SyncStore | undefined> {
  const remote = await readVault(store);
  if (remote === "damaged") throw new Error(t("The sync folder's vault.json is damaged. Restore it from a device that syncs, or from the folder's history."));
  const key = dataKey();
  const mine = await db.getVault();
  if (!remote) {
    if (!key || !mine) return store;
    await sealFolder(store, key);
    await writeVault(store, mine);
    return sealedStore(store, key);
  }
  if (key && mine && mine.keyId === remote.keyId) {
    if (remote.changedAt > mine.changedAt) await takeNewerVault(remote);
    else if (mine.changedAt > remote.changedAt) await writeVault(store, mine);
    setState({ locked: undefined });
    return sealedStore(store, key);
  }
  setState({ locked: remote });
  return undefined;
}

/** Opens a protected sync folder with its password: this device then uses that password too. */
export async function openLockedSync(password: string): Promise<boolean> {
  if (!state.locked) return true;
  try {
    await adoptVault(state.locked, password);
  } catch (e) {
    toast.error(e instanceof WrongPassword ? t("That password isn't right.") : errorText(e));
    return false;
  }
  setState({ locked: undefined });
  await syncNow();
  return true;
}

/**
 * Your identity (signing key, campaign sign-ins, Firebase link) travels to your other devices this way,
 * as identity.json. See mergeIdentity for which copy wins.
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
  if (!connected()) return;
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), 3000);
}

/** After a transfer code replaced the identity: it may carry a Firebase link. */
async function identityChanged() {
  await loadCloud();
  void syncNow();
}

/** Connects the person's own Firebase project from the settings Firebase shows. True when connected. */
async function connectCloud(config: string): Promise<boolean> {
  const parsed = parseFirebaseConfig(config);
  if (!parsed) {
    toast.error(t('That doesn\'t look like the Firebase code. Copy everything from "const firebaseConfig" to the closing "};" and paste it again.'));
    return false;
  }
  // Connecting a project this identity used before: reuse its key, so what's there can still be read.
  const me = await getIdentity();
  const known = me.personalSync?.projectId === parsed.projectId ? me.personalSync.key : me.firebase[parsed.projectId]?.syncKey;
  const link: PersonalSync = { apiKey: parsed.apiKey, projectId: parsed.projectId, key: known ?? newCampaignKey(), createdAt: new Date().toISOString() };
  let owner: ProjectOwner | undefined;
  try {
    owner = await askIfTaken(link);
    if (!owner) return false;
  } catch (e) {
    toast.error(errorText(e));
    return false;
  }
  try {
    await personalStore(link).refresh(); // signs in and reads: checks sign-in, database and rules
  } catch (e) {
    if (!(e instanceof WrongKeyError && (await startOver(link)))) {
      if (!(e instanceof WrongKeyError)) toast.error(errorText(e));
      return false;
    }
  }
  await claimProject(link, { over: owner === "taken" });
  await saveIdentity({ ...(await getIdentity()), personalSync: link });
  await loadCloud();
  await syncNow();
  if (state.error) return false;
  toast.success(t("Connected. Your devices now stay in sync."));
  return true;
}

/**
 * The data in the person's Firebase was sealed with a key this device doesn't have: from before they last
 * stopped syncing on a device that no longer has it, or from another device's connection. Offers to replace
 * it with this device's data. True when it was replaced.
 */
async function startOver(link: PersonalSync): Promise<boolean> {
  const ok = await ask({
    title: t("Your Firebase has data this device can't open"),
    body: t(
      "It was saved with another key: from an earlier connection, or by another device. If another device still syncs, copy its transfer code here instead (Settings → Sync between devices). Otherwise, replace it with what's on this device: what's in Firebase now is deleted, and this device's characters and campaigns are sent again.",
    ),
    action: t("Replace with this device's data"),
    danger: true,
  });
  if (!ok) return false;
  try {
    await personalStore(link).clear();
    return true;
  } catch (e) {
    toast.error(errorText(e));
    return false;
  }
}

/** From the sync panel, after a sync failed on data this device can't open. */
async function replaceCloudData() {
  if (!cloud || !(await startOver(cloud.link))) return;
  cloud = { link: cloud.link, store: personalStore(cloud.link) };
  await syncNow();
  if (!state.error) toast.success(t("Your Firebase now holds this device's data."));
}

async function disconnectCloud() {
  if (!(await ask({ title: t("Stop syncing?"), body: t("Your characters stay on this device and in Firebase. Nothing is deleted."), action: t("Stop syncing") }))) return;
  const { personalSync: link, ...rest } = await getIdentity();
  // Keep the key with the project's sign-in: connecting again later can still read what's in Firebase.
  const signIn = link && rest.firebase[link.projectId];
  await saveIdentity(signIn ? { ...rest, firebase: { ...rest.firebase, [link.projectId]: { ...signIn, syncKey: link.key } } } : rest);
  await loadCloud();
  setState({ lastSync: undefined, error: undefined, newer: undefined });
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
  setState({ folder: { status: "none" }, lastSync: undefined, error: undefined, newer: undefined });
}

const time = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** True once a folder or Firebase keeps this device in sync (even if the folder needs a click again). */
export const isSyncSetUp = (s: State) => !!s.cloud || s.folder.status === "ready" || s.folder.status === "needs-permission";

/** Settings > Sync between devices. */
export function SyncSettings() {
  const s = useSyncState();
  const f = s.folder;
  const [wizard, setWizard] = useState(false);
  const canFolder = folderSyncSupported() && f.status !== "unsupported";
  const status = (
    <span className="text-ink-soft">
      {". "}
      {s.busy ? t("Syncing…") : s.lastSync ? t("Last synced at {time}", { time: time(s.lastSync) }) : t("Not synced yet")}
    </span>
  );
  const syncButton = (
    <Button variant="primary" disabled={s.busy} onClick={() => void syncNow()}>
      <RefreshCw className={cx(s.busy && "animate-spin")} /> {t("Sync now")}
    </Button>
  );
  return (
    <section className="flex flex-col gap-4 stitched rounded-xl border border-line bg-surface p-5 shadow-xs">
      <div>
        <h3 className="font-serif text-2xl font-bold">{t("Sync between devices")}</h3>
        <p className="mt-1 max-w-[68ch] text-ink-soft">{t("Keep your characters and campaigns the same on all your devices.")}</p>
        <p className="mt-2 max-w-[68ch] text-sm text-ink-soft">{t("Packs, settings and API keys never sync.")}</p>
        <p className="mt-2 max-w-[68ch] text-sm font-medium">{t("Only for your own devices. To play with others, use Campaigns.")}</p>
      </div>
      {s.cloud && (
        <div className="flex flex-col gap-3">
          <p>
            {t("Firebase project {name}", { name: s.cloud.projectId })}
            {status}
          </p>
          <div className="flex flex-wrap gap-2">
            {syncButton}
            <Button onClick={disconnectCloud}>
              <Unplug /> {t("Stop syncing")}
            </Button>
          </div>
          <p className="max-w-[68ch] text-sm text-ink-soft">{t("To add a device, paste this device's transfer code there (below).")}</p>
        </div>
      )}
      {f.status === "ready" || f.status === "needs-permission" ? (
        <div className="flex flex-col gap-3">
          <p>
            {t("Folder: {name}", { name: f.name })}
            {f.status === "ready" && !s.cloud && status}
          </p>
          {f.status === "needs-permission" && (
            <Note tone="warn">{isTauri() ? t("Pick this folder again so Weaver can use it.") : t("The browser needs your permission again to use this folder.")}</Note>
          )}
          <div className="flex flex-wrap gap-2">
            {f.status === "needs-permission" ? (
              <Button variant="primary" onClick={reconnect}>
                <FolderSync /> {t("Reconnect")}
              </Button>
            ) : (
              !s.cloud && syncButton
            )}
            <Button onClick={choose}>{t("Change folder…")}</Button>
            <Button onClick={forget}>
              <Unplug /> {t("Stop syncing")}
            </Button>
          </div>
        </div>
      ) : (
        !s.cloud && (
          <div className="flex flex-col gap-3">
            {canFolder && <p className="text-sm font-medium">{t("Pick one:")}</p>}
            <div className="flex flex-col gap-3 md:flex-row">
              <ChoiceCard
                title={t("Firebase")}
                lines={[t("Any browser, phones too"), t("About 10 minutes, once"), t("Free, with your Google account")]}
                cta={t("Start the step-by-step guide")}
                recommended
                onClick={() => setWizard(true)}
              />
              {canFolder && (
                <ChoiceCard
                  title={t("Sync folder")}
                  lines={[t("A folder your sync app keeps (Dropbox, Syncthing…)"), t("Only Chrome, Edge or the desktop app")]}
                  cta={t("Choose the folder")}
                  onClick={() => void choose()}
                />
              )}
            </div>
            <Note tone="info">{t("Already syncing on another device? Paste its transfer code below instead.")}</Note>
          </div>
        )
      )}
      {s.locked && <LockedSync />}
      {!!s.newer?.length && <Note tone="warn">{t("Saved by a newer version of Weaver: {list}. Update Weaver to get it; until then it's left as it is.", { list: namesOf(s.newer) })}</Note>}
      {s.error && <Note tone="error">{t("Sync failed: {error}", { error: s.error })}</Note>}
      {s.wrongKey && s.cloud && (
        <div>
          <Button variant="danger" onClick={() => void replaceCloudData()}>
            {t("Replace with this device's data…")}
          </Button>
        </div>
      )}
      <ConnectWizard kind={wizard ? "personal" : null} onClose={() => setWizard(false)} onChooseFolder={async () => false} onConnectFirebase={connectCloud} onShareFile={async () => {}} />
    </section>
  );
}

/** The sync folder is protected with a password this device doesn't use: type it to join. */
function LockedSync() {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Note tone="warn" title={t("Your synced data is protected with a password")}>
      <form
        className="flex flex-col gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          if (await openLockedSync(password)) setPassword("");
          setBusy(false);
        }}
      >
        <span>{t("Type the password you use on your other devices. This device will use it too: Weaver will ask for it each time it opens, and your data here is stored encrypted.")}</span>
        <span className="flex flex-wrap gap-2">
          <input type="password" autoComplete="current-password" aria-label={t("Password")} className={cx(inputClass, "max-w-xs")} value={password} onChange={(e) => setPassword(e.target.value)} />
          <Button type="submit" variant="primary" disabled={!password || busy}>
            <KeyRound /> {busy ? t("Opening…") : t("Use this password")}
          </Button>
        </span>
      </form>
    </Note>
  );
}

/** In the menu: a quiet status, or a button when the browser needs permission again. */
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
  if (s.locked)
    return (
      <span className="flex items-center justify-center gap-1.5 px-1 text-xs text-rail-soft">
        <KeyRound className="size-3" /> {t("Sync needs your password (Settings)")}
      </span>
    );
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
    await identityChanged();
    toast.success(t("Done. This device now acts as you in your campaigns."));
  }
  return (
    <section className="flex flex-col gap-3 stitched rounded-xl border border-line bg-surface p-5 shadow-xs">
      <div>
        <h3 className="font-serif text-2xl font-bold">{t("Using your campaigns on another device")}</h3>
        <p className="mt-1 max-w-[68ch] text-ink-soft">{t("Paste this code on your other devices to connect them to your Firebase sync and your campaigns.")}</p>
      </div>
      <Note tone="warn">{t("Anyone with this code can act as you. Never share it.")}</Note>
      <div className="flex flex-wrap gap-2">
        {shown === null ? (
          <Button onClick={async () => setShown(identityCode(await getIdentity()))}>
            <KeyRound /> {t("Show my transfer code")}
          </Button>
        ) : (
          <>
            <input readOnly aria-label={t("Transfer code")} className={cx(inputClass, "min-w-[min(16rem,100%)] flex-1 font-mono text-xs")} value={shown} onFocus={(e) => e.target.select()} />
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
          className={cx(inputClass, "min-w-[min(16rem,100%)] flex-1 font-mono text-xs placeholder:font-sans")}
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
