/**
 * Campaign links: the controller that keeps each linked campaign in step with the party (see
 * core/campaignSync.ts), and the panel on the campaign page where the GM connects the party, approves
 * devices and handles anything that needs a decision, and where a player connects their device.
 */
import { useState, useSyncExternalStore } from "react";
import { Armchair, Copy, ExternalLink, FolderSync, RefreshCw, Unplug, UserCheck, UserX } from "lucide-react";
import { toast } from "sonner";
import { joinCampaign, linkedOnline, mergeParty, touch, type Campaign, type LockedSection } from "../core/campaign";
import type { Character } from "../core/character";
import { folderTransport, NotApprovedError, syncCampaign, type CampaignCursor, type CampaignSyncResult, type CampaignTransport, type Notice } from "../core/campaignSync";
import { stillWaiting } from "../core/invite";
import { newCampaignKey } from "../core/seal";
import { chooseFolder, folderSyncSupported, forgetFolder, loadFolder, reconnectFolder } from "../platform/syncFolder";
import { claimProject, FIRESTORE_RULES, firebaseTransport, parseFirebaseConfig, UnreachableError, type FirebaseTransport, type Member } from "../platform/firebase";
import { getIdentity } from "../platform/identityStore";
import { tableSupported } from "../platform/table";
import { Button, ChoiceCard, cx, inputClass, Note } from "./kit";
import type { WizardKind } from "./guide/ConnectWizard";
import { ConnectWizard } from "./screens";
import { useSyncState } from "./sync";
import { ask } from "./confirm";
import { InviteButton } from "./Invite";
import { askIfTaken } from "./firebaseOwner";
import { notify } from "./notifications";
import { openTable, prepareRound } from "./table/tonight";
import { t } from "@/i18n";

type Status = "ready" | "needs-folder" | "needs-permission" | "needs-name" | "pending" | "declined";
interface LinkState {
  status: Status;
  busy?: boolean;
  lastSync?: Date;
  error?: string;
  notices: Notice[];
  /** GM, Firebase: devices waiting for approval. */
  requests: Member[];
}

let states: Record<string, LinkState> = {};
const listeners = new Set<() => void>();
const patch = (id: string, p: Partial<LinkState>) => {
  const base: LinkState = states[id] ?? { status: "ready", notices: [], requests: [] };
  states = { ...states, [id]: { ...base, ...p } };
  listeners.forEach((l) => l());
};
const useLinkState = (id: string) =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => states[id],
  );

/** Rounds in a row that got no answer, by campaign. One alone may be a hiccup; it's tried again soon. */
const misses = new Map<string, number>();
let online = navigator.onLine;
function setMisses(id: string, n: number) {
  if ((misses.get(id) ?? 0) === n) return;
  misses.set(id, n);
  listeners.forEach((l) => l());
  if (n === 1) setTimeout(() => void syncCampaignsNow(id), 5000);
}
const connection = (): "ok" | "offline" | "unreachable" => (!online ? "offline" : [...misses.values()].some((n) => n > 1) ? "unreachable" : "ok");
/** Can campaign updates travel? The device may be offline, or have a network that doesn't lead anywhere. */
export const useCampaignConnection = () =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, connection);

interface Handlers {
  getCampaigns: () => Promise<Campaign[]>;
  getCharacters: () => Promise<Character[]>;
  /** Save a campaign that a sync round changed (no new round is scheduled for it). */
  applyCampaign: (c: Campaign) => Promise<void>;
  /** GM: the builder steps where a party member still has a choice open (the lock leaves those open). */
  openSections?: (c: Campaign, ch: Character) => Iterable<string>;
}
let handlers: Handlers | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;
let again = false;
let lastRound = 0;
// ---- tonight's table (ui/table/tonight.ts) ----

interface OpenTable {
  transport: CampaignTransport;
  cursor: CampaignCursor;
  /** Last time everything there was gone over again. */
  whole: number;
  running?: boolean;
  again?: boolean;
  timer?: ReturnType<typeof setTimeout>;
}
const tables = new Map<string, OpenTable>();
/** Going over everything again, for what a change made in the same instant may have covered. */
const WHOLE_MS = 5000;

/** The connection to the devices at the table, while there is one. */
export function setTable(campaignId: string, transport: CampaignTransport | undefined) {
  const old = tables.get(campaignId);
  clearTimeout(old?.timer);
  if (transport) {
    if (old?.transport === transport) return;
    tables.set(campaignId, { transport, cursor: { sent: {} }, whole: 0 });
  } else tables.delete(campaignId);
}

/** A round with the devices at the table: right away, and once more if something changed meanwhile. */
export function syncTableNow(id: string) {
  const table = tables.get(id);
  if (!table) return;
  if (table.running) {
    table.again = true;
    return;
  }
  table.running = true;
  void tableRound(id, table)
    .catch((e) => console.error("table round failed", e))
    .finally(() => {
      table.running = false;
      if (table.again) {
        table.again = false;
        syncTableNow(id);
      }
    });
}

async function tableRound(id: string, table: OpenTable) {
  if (!handlers) return;
  const [campaigns, characters] = await Promise.all([handlers.getCampaigns(), handlers.getCharacters()]);
  const c = campaigns.find((x) => x.id === id);
  if (!c?.link) return;
  const whole = Date.now() - table.whole > WHOLE_MS;
  if (whole) table.whole = Date.now();
  else {
    clearTimeout(table.timer);
    table.timer = setTimeout(() => syncTableNow(id), WHOLE_MS);
  }
  if (c.role === "dm") prepareRound(c, new Set(characters.map((x) => x.id)), whole);
  const r = await round(c, characters, table.transport, table.cursor);
  if (!r) {
    table.again = true;
    return;
  }
  table.cursor = r.cursor;
  const news = r.notices.filter((n) => n.kind !== "newer");
  if (news.length) patch(id, { notices: [...news, ...(states[id]?.notices ?? []).filter((n) => !news.some((x) => JSON.stringify(x) === JSON.stringify(n)))].slice(0, 20) });
}

/** What was saved here while a round was under way isn't undone by what the round brings. */
let saving: Promise<unknown> = Promise.resolve();

/**
 * One round through one transport, and what it changed saved. Undefined when this device changed the same things
 * meanwhile: the round is to be done again, from what's here now.
 */
async function round(c: Campaign, characters: Character[], tr: CampaignTransport, cursor: CampaignCursor | undefined): Promise<CampaignSyncResult | undefined> {
  const me = await getIdentity();
  const mine = c.role === "player" ? characters.filter((x) => x.campaignId === c.id) : [];
  const gone = Object.keys(cursor?.sent ?? {}).filter((id) => !mine.some((x) => x.id === id));
  const openSections = handlers?.openSections && ((ch: Character) => handlers!.openSections!(c, ch));
  const r = await syncCampaign(tr, c, { signer: me.signing, cursor, mine, gone, openSections });
  if (!r.campaign) return r;
  const brought = r.campaign;
  const save = saving.then(async () => {
    const now = (await handlers!.getCampaigns()).find((x) => x.id === c.id);
    // Deleted meanwhile: it stays deleted.
    if (!now) return true;
    if (now.updatedAt === c.updatedAt) await handlers!.applyCampaign(brought);
    else if (c.role === "player") await handlers!.applyCampaign(joinCampaign(now, brought));
    else if (JSON.stringify([now.party, now.keys, now.ledger]) === JSON.stringify([c.party, c.keys, c.ledger]))
      await handlers!.applyCampaign(touch({ ...now, party: brought.party, keys: brought.keys, ledger: brought.ledger }));
    else return false;
    return true;
  });
  saving = save.catch(() => undefined);
  return (await save) ? r : undefined;
}

/** While the Campaigns page is open, look for changes often; otherwise rarely (Firebase's free quota). */
let fast = false;
export const setCampaignPageOpen = (open: boolean) => {
  fast = open;
  if (open) void syncCampaignsNow();
};

/** While a map is shown, a fight is on or the GM waits for answers, look for changes every few seconds. */
let live = 0;
let liveTimer: ReturnType<typeof setInterval> | undefined;
export function setLiveSync(on: boolean) {
  live = Math.max(0, live + (on ? 1 : -1));
  if (live && !liveTimer) {
    void syncCampaignsNow();
    liveTimer = setInterval(() => {
      if (document.visibilityState === "visible" && !running) void syncCampaignsNow();
    }, 5000);
  } else if (!live && liveTimer) {
    clearInterval(liveTimer);
    liveTimer = undefined;
  }
}

const folderKey = (id: string) => `campaign:${id}`;
const cursorKey = (id: string) => `weaver.campaignCursor.${id}`;
const nameKey = (id: string) => `weaver.campaignName.${id}`;
const store = {
  get<T>(k: string): T | undefined {
    try {
      const v = localStorage.getItem(k);
      return v ? (JSON.parse(v) as T) : undefined;
    } catch {
      return undefined;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* ignore */
    }
  },
};

/** Player: the name their GM sees when they ask to join. */
export const rememberName = (campaignId: string, name: string) => store.set(nameKey(campaignId), name.trim() || t("A player"));

async function transportFor(c: Campaign): Promise<CampaignTransport | undefined> {
  // A table has its own rounds, while it's open.
  if (!c.link || c.link.kind === "table") return undefined;
  if (c.link.kind === "firebase") return firebaseTransport(c.link, c.id);
  const f = await loadFolder(folderKey(c.id));
  if (f.status === "ready") return folderTransport(f.store);
  patch(c.id, { status: f.status === "needs-permission" ? "needs-permission" : "needs-folder" });
  return undefined;
}

async function syncOne(c: Campaign, characters: Character[]) {
  // Nothing to reach; the round runs when the connection is back.
  if (!online && c.link?.kind === "firebase") return;
  const tr = await transportFor(c);
  if (!tr) return;
  patch(c.id, { busy: true, error: undefined });
  try {
    const r = await round(c, characters, tr, store.get<CampaignCursor>(cursorKey(c.id)));
    setMisses(c.id, 0);
    if (!r) {
      again = true;
      return;
    }
    store.set(cursorKey(c.id), r.cursor);
    if (c.role === "dm" && c.link?.kind === "firebase") void claimProject(c.link); // connected before Weaver kept who set a project up
    const requests = c.role === "dm" && c.link?.kind === "firebase" ? await (tr as FirebaseTransport).pendingMembers() : [];
    void notify(
      requests.map((m) => ({
        id: `device:${c.id}:${m.uid}:${m.requestedAt}`,
        kind: "device" as const,
        at: new Date().toISOString(),
        campaignId: c.id,
        campaign: c.name,
        who: m.name || t("A player"),
      })),
    );
    // Kept locked decisions stay on screen until the GM dismisses them; other notices are this round's.
    // One per character: a newer one replaces the old.
    const fresh = new Set(r.notices.flatMap((n) => (n.kind === "lock-kept" ? [n.characterId] : [])));
    const kept = (states[c.id]?.notices ?? []).filter((n) => n.kind === "lock-kept" && !fresh.has(n.characterId));
    patch(c.id, { status: "ready", lastSync: new Date(), notices: [...r.notices, ...kept], requests });
  } catch (e) {
    setMisses(c.id, e instanceof UnreachableError ? (misses.get(c.id) ?? 0) + 1 : 0);
    if (e instanceof NotApprovedError && c.link?.kind === "firebase") {
      const ft = tr as FirebaseTransport;
      const joined = await ft.joinStatus().catch(() => "none" as const);
      const name = store.get<string>(nameKey(c.id));
      if (joined === "none" && name) {
        await ft.requestJoin(name).catch(() => undefined);
        patch(c.id, { status: "pending" });
      } else patch(c.id, { status: joined === "none" ? "needs-name" : joined === "declined" ? "declined" : "pending" });
    } else patch(c.id, { error: e instanceof Error ? t(e.message) : String(e) });
  } finally {
    patch(c.id, { busy: false });
  }
}

/** One round for every linked campaign (or just `only`). */
export async function syncCampaignsNow(only?: string): Promise<void> {
  if (!handlers) return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  lastRound = Date.now();
  try {
    const [campaigns, characters] = await Promise.all([handlers.getCampaigns(), handlers.getCharacters()]);
    // A campaign disconnected or deleted since has nothing left to reach.
    for (const id of [...misses.keys()]) if (!campaigns.some((c) => c.id === id && c.link)) setMisses(id, 0);
    for (const c of campaigns) if (c.link && (!only || c.id === only)) await syncOne(c, characters);
  } finally {
    running = false;
  }
  if (again) {
    again = false;
    void syncCampaignsNow();
  }
}

export function scheduleCampaignSync() {
  // At the table a change is on every screen at once: only so much later that a word being typed goes as one.
  for (const [id, table] of tables) {
    clearTimeout(table.timer);
    table.timer = setTimeout(() => syncTableNow(id), 150);
  }
  clearTimeout(timer);
  timer = setTimeout(() => void syncCampaignsNow(), 3000);
}

/** App calls this once loaded: a first round now; then every 30 s on the Campaigns page, else every 5 min. */
export function registerCampaignSync(h: Handlers) {
  handlers = h;
  void syncCampaignsNow();
  const network = () => {
    online = navigator.onLine;
    misses.clear();
    listeners.forEach((l) => l());
    if (online) void syncCampaignsNow();
  };
  window.addEventListener("online", network);
  window.addEventListener("offline", network);
  if (online !== navigator.onLine) network();
  window.addEventListener("focus", () => {
    if (Date.now() - lastRound > 30_000) void syncCampaignsNow();
  });
  setInterval(() => {
    if (document.visibilityState !== "visible") return;
    if (fast || Date.now() - lastRound > 5 * 60_000) void syncCampaignsNow();
  }, 30_000);
}

const time = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** GM: let a player's character be sent again from another identity (new device, reset browser). */
export async function releaseCharacter(c: Campaign, characterId: string, onSave: (c: Campaign) => Promise<void> | void) {
  const keys = { ...c.keys };
  delete keys[characterId];
  if (c.link?.kind === "firebase") await firebaseTransport(c.link, c.id).removeCharacter(characterId);
  await onSave(touch({ ...c, keys }));
  patch(c.id, { notices: (states[c.id]?.notices ?? []).filter((n) => !(n.kind === "rejected-character" && n.character.id === characterId)) });
  void syncCampaignsNow(c.id);
}

/** The builder steps a lock covers, named as the builder names them. */
const LOCKED_SECTION_NAMES: Record<LockedSection, () => string> = {
  basics: () => t("Species"),
  background: () => t("Background"),
  abilities: () => t("Ability scores"),
  classes: () => t("Class"),
  options: () => t("Class options"),
  feats: () => t("Feats"),
  skills: () => t("Skills"),
  languages: () => t("Languages"),
  hp: () => t("Hit points"),
  customize: () => t("Adjustments"),
};
export const lockedSectionNames = (sections: readonly LockedSection[]) => sections.map((x) => LOCKED_SECTION_NAMES[x]()).join(", ");

/** On the campaign page: connect the party (GM), connect this device (player), approvals and notices. */
export function CampaignLinkPanel({ campaign: c, onSave, onShare }: { campaign: Campaign; onSave: (c: Campaign) => Promise<void> | void; onShare: () => Promise<void> }) {
  const s = useLinkState(c.id);
  const reach = useCampaignConnection();
  const connected = reach === "ok";
  const dm = c.role === "dm";
  const [name, setName] = useState("");
  const [wizard, setWizard] = useState<WizardKind | null>(null);

  async function security() {
    const me = await getIdentity();
    return { key: newCampaignKey(), dmKey: me.signing.publicKey };
  }

  async function linkFolder(): Promise<boolean> {
    try {
      const f = await chooseFolder(folderKey(c.id), t("Shared campaign folder"));
      if (f?.status !== "ready") return false;
      if (dm) await onSave(touch({ ...c, link: { kind: "folder", name: f.name, ...(await security()) } }));
      await syncCampaignsNow(c.id);
      toast.success(dm ? t("Folder connected.") : t("Connected. Your characters in this campaign now reach your GM by themselves."));
      return true;
    } catch (e) {
      toast.error(String(e));
      return false;
    }
  }

  async function linkFirebase(config: string): Promise<boolean> {
    const parsed = parseFirebaseConfig(config);
    if (!parsed) {
      toast.error(t('That doesn\'t look like the Firebase code. Copy everything from "const firebaseConfig" to the closing "};" and paste it again.'));
      return false;
    }
    return linkProject(parsed);
  }

  /** The GM's own sync project (Settings > Sync between devices), reused for the party: no setup. */
  async function linkOwnProject() {
    const own = (await getIdentity()).personalSync;
    if (own) await linkProject({ kind: "firebase", apiKey: own.apiKey, projectId: own.projectId });
  }

  async function linkProject(parsed: { kind: "firebase"; apiKey: string; projectId: string }): Promise<boolean> {
    try {
      const link = { ...parsed, ...(await security()) };
      const owner = await askIfTaken(link); // signs in: checks anonymous sign-in is on
      if (!owner) return false;
      const place = await firebaseTransport(link, c.id).reserve();
      if (place === "taken") {
        toast.error(t("Someone else already connected this campaign in this Firebase. Only they can change it: use their device, or paste its transfer code here (Settings) if it's yours."));
        return false;
      }
      if (
        place === "mine" &&
        !(await ask({
          title: t("Replace the campaign in Firebase?"),
          body: t(
            "You connected this campaign to this Firebase before. This device's copy replaces the one there, and players stop getting updates until they open the new campaign file you send them.",
          ),
          action: t("Replace"),
          danger: true,
        }))
      )
        return false;
      await claimProject(link, { over: owner === "taken" });
      await onSave(touch({ ...c, link }));
      await syncCampaignsNow(c.id);
      toast.success(t("Firebase connected."));
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? t(e.message) : String(e));
      return false;
    }
  }

  async function unlink() {
    if (
      !(await ask({
        title: t("Disconnect the party?"),
        body: t("Nothing is deleted. Players keep the last rules they received; you add their character files by hand again."),
        action: t("Disconnect"),
      }))
    )
      return;
    await forgetFolder(folderKey(c.id));
    await onSave(touch({ ...c, link: undefined }));
  }

  async function decide(m: Member, status: "approved" | "declined") {
    if (c.link?.kind !== "firebase") return;
    try {
      await firebaseTransport(c.link, c.id).setMember(m.uid, status);
      patch(c.id, { requests: (s?.requests ?? []).filter((r) => r.uid !== m.uid) });
      void syncCampaignsNow(c.id);
    } catch (e) {
      toast.error(e instanceof Error ? t(e.message) : String(e));
    }
  }

  async function sendRequest() {
    rememberName(c.id, name);
    await syncCampaignsNow(c.id);
  }

  async function acceptAnyway(n: Extract<Notice, { kind: "rejected-character" }>) {
    if (
      !(await ask({
        title: t("Accept {name} from this device?", { name: n.character.name }),
        body: t("Do this when the player told you they use a new device or reset their browser. From now on, only that device can update this character."),
        action: t("Accept"),
      }))
    )
      return;
    const merged = mergeParty({ ...c, keys: { ...c.keys, [n.character.id]: n.signer ?? "" } }, [n.character], handlers?.openSections && ((ch) => handlers!.openSections!(c, ch))).campaign;
    await onSave(touch({ ...merged, keys: { ...c.keys, [n.character.id]: n.signer ?? "" } }));
    patch(c.id, { notices: (s?.notices ?? []).filter((x) => x !== n) });
  }

  const assistant = <ConnectWizard kind={wizard} onClose={() => setWizard(null)} onChooseFolder={linkFolder} onConnectFirebase={linkFirebase} onShareFile={onShare} campaign={c} />;
  const canFolders = folderSyncSupported();
  const sync = useSyncState();

  if (!linkedOnline(c.link)) {
    if (!dm) return c.link ? <Note>{t("Your GM's table connects this campaign: scan their code when you play.")}</Note> : null;
    return (
      <>
        <section className="flex flex-col gap-3 rounded-lg border border-gold/60 bg-gold-wash/40 p-4">
          <div>
            <h4 className="font-serif text-xl font-bold">{t("Connect the party")}</h4>
            <p className="max-w-[68ch] text-ink-soft max-md:hidden">{t("Your players' characters appear here by themselves, and your changes reach them. Only you set it up. Pick one:")}</p>
          </div>
          <div className="flex flex-col gap-3 md:flex-row">
            {tableSupported() && (
              <ChoiceCard
                title={t("Tonight's table")}
                lines={[t("About a minute"), t("Everyone in the same room, on the same Wi-Fi"), t("No account, and nothing online in between")]}
                cta={t("Open the table")}
                recommended={!sync.cloud}
                onClick={() => void openTable(c, onSave)}
              />
            )}
            {sync.cloud ? (
              <ChoiceCard
                title={t("Your Firebase")}
                lines={[t("Already set up: project {name}", { name: sync.cloud.projectId }), t("Players use any browser and set up nothing")]}
                cta={t("Connect now")}
                recommended
                onClick={() => void linkOwnProject()}
              />
            ) : (
              <ChoiceCard
                title={t("Firebase")}
                lines={[t("About 10 to 15 minutes"), t("Free, with your Google account"), t("Players use any browser and set up nothing")]}
                cta={t("Start the step-by-step guide")}
                recommended={!tableSupported()}
                onClick={() => setWizard("firebase")}
              />
            )}
            {canFolders && (
              <ChoiceCard
                title={t("Shared folder")}
                lines={[t("About 5 minutes"), t("Uses Google Drive, Dropbox or OneDrive"), t("Everyone needs Chrome or Edge")]}
                cta={t("Start the step-by-step guide")}
                onClick={() => setWizard("folder")}
              />
            )}
          </div>
          <p className="text-sm text-ink-soft">{t("Not now? You can still send files by hand. Help explains both ways.")}</p>
        </section>
        {assistant}
      </>
    );
  }

  const via = c.link.kind === "firebase" ? t("Firebase project {name}", { name: c.link.projectId }) : t("the shared folder “{name}”", { name: c.link.name });
  const rejected = (s?.notices ?? []).filter((n): n is Extract<Notice, { kind: "rejected-character" }> => n.kind === "rejected-character");
  const blocked = (s?.notices ?? []).filter((n): n is Extract<Notice, { kind: "blocked" }> => n.kind === "blocked");
  const kept = (s?.notices ?? []).filter((n): n is Extract<Notice, { kind: "lock-kept" }> => n.kind === "lock-kept");
  return (
    <>
      <section className="flex flex-col gap-2 rounded-lg border border-line bg-sunken/40 p-3">
        <p className="text-sm">
          {t("Party connected through {via}.", { via })}{" "}
          {s?.status === "ready" && <span className="text-ink-soft">{s.busy ? t("Syncing…") : s.lastSync ? t("Last synced at {time}", { time: time(s.lastSync) }) : ""}</span>}
        </p>

        {s?.status === "needs-folder" && c.link.kind === "folder" && (
          <Note tone="warn" title={dm ? t("Choose the shared folder on this device") : t("Connect this device")}>
            <p>
              {t(
                "This campaign is shared through a folder named “{name}”. Make sure it's on this device (shared with you on Google Drive, Dropbox or OneDrive, with its app installed), then choose it.",
                { name: c.link.name },
              )}
            </p>
            {folderSyncSupported() ? (
              <Button variant="primary" className="mt-2" onClick={linkFolder}>
                <FolderSync /> {t("Choose the folder “{name}”…", { name: c.link.name })}
              </Button>
            ) : (
              <p className="mt-1">{t("This browser can't use folders. Use Chrome or Edge, or the desktop app.")}</p>
            )}
          </Note>
        )}
        {s?.status === "needs-permission" && (
          <div>
            <Button
              variant="primary"
              onClick={async () => {
                await reconnectFolder(folderKey(c.id), t("Shared campaign folder"));
                await syncCampaignsNow(c.id);
              }}
            >
              <FolderSync /> {t("Reconnect")}
            </Button>
          </div>
        )}
        {s?.status === "needs-name" && (
          <Note tone="warn" title={t("Ask to join")}>
            <p>{t("Your GM approves each device. Tell them who you are:")}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                className={cx(inputClass, "w-56")}
                aria-label={t("Your name")}
                placeholder={t("Your name")}
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void sendRequest()}
              />
              <Button variant="primary" disabled={!name.trim()} onClick={sendRequest}>
                {t("Ask to join")}
              </Button>
            </div>
          </Note>
        )}
        {s?.status === "pending" && (
          <Note tone="info">
            {t("Waiting for your GM to approve this device. This page checks again by itself.")}
            {stillWaiting(c) && ` ${t("Their rules arrive then, so wait before making a character.")}`}
          </Note>
        )}
        {s?.status === "declined" && <Note tone="error">{t("Your GM declined this device. Talk to them if that's a mistake.")}</Note>}

        {dm && (s?.requests.length ?? 0) > 0 && (
          <Note tone="warn" title={t("Devices asking to join")}>
            <ul className="flex flex-col gap-1.5">
              {s!.requests.map((m) => (
                <li key={m.uid} className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{m.name || t("A player")}</span>
                  <span className="text-xs text-ink-soft">{m.requestedAt.slice(0, 16).replace("T", " ")}</span>
                  <Button size="sm" variant="primary" onClick={() => decide(m, "approved")}>
                    <UserCheck /> {t("Approve")}
                  </Button>
                  <Button size="sm" onClick={() => decide(m, "declined")}>
                    <UserX /> {t("Decline")}
                  </Button>
                </li>
              ))}
            </ul>
          </Note>
        )}
        {dm &&
          rejected.map((n) => (
            <Note key={n.character.id} tone="warn" title={t("{name} was changed from another device", { name: n.character.name })}>
              <p>{t("You kept your copy. If the player uses a new device or reset their browser, accept the change.")}</p>
              <div className="mt-2 flex gap-2">
                <Button size="sm" onClick={() => acceptAnyway(n)}>
                  {t("Accept this change")}
                </Button>
              </div>
            </Note>
          ))}
        {!dm &&
          blocked.map((n) => (
            <Note key={n.characterId} tone="warn">
              {t("{name} was first sent from another device. Ask your GM to unlock it (Party tab, the key icon on its row), or copy your transfer code from your other device (Settings).", {
                name: n.name,
              })}
            </Note>
          ))}
        {dm &&
          kept.map((n) => (
            <Note key={`kept:${n.characterId}`} tone="warn" onDismiss={() => patch(c.id, { notices: (states[c.id]?.notices ?? []).filter((x) => x !== n) })}>
              {t("{name} changed choices you locked ({what}). Weaver kept your copy of those.", { name: n.name, what: lockedSectionNames(n.sections) })}
            </Note>
          ))}
        {!dm && s?.notices.some((n) => n.kind === "rejected-rules") && <Note tone="error">{t("The rules in the shared storage weren't from your GM, so Weaver ignored them.")}</Note>}
        {(() => {
          const names = [...new Set((s?.notices ?? []).flatMap((n) => (n.kind === "newer" ? [n.name] : [])))].filter(Boolean);
          return (s?.notices ?? []).some((n) => n.kind === "newer") ? (
            <Note tone="warn">
              {t("Saved by a newer version of Weaver: {list}. Update Weaver to get it; until then it's left as it is.", { list: names.join(", ") || t("part of this campaign") })}
            </Note>
          ) : null;
        })()}
        {s?.error && connected && <Note tone="error">{t("Sync failed: {error}", { error: s.error })}</Note>}

        <div className="flex flex-wrap gap-2">
          {s?.status === "ready" && (
            <Button size="sm" disabled={s.busy || (reach === "offline" && c.link.kind === "firebase")} onClick={() => void syncCampaignsNow(c.id)}>
              <RefreshCw className={cx(s.busy && "animate-spin")} /> {t("Sync now")}
            </Button>
          )}
          {dm && tableSupported() && (
            <Button size="sm" onClick={() => void openTable(c, onSave)}>
              <Armchair /> {t("Open tonight's table")}
            </Button>
          )}
          {dm && <InviteButton size="sm" campaign={c} />}
          {dm && c.link.kind === "firebase" && <MembersButton campaign={c} />}
          {dm && c.link.kind === "firebase" && <RulesButtons projectId={c.link.projectId} />}
          {dm && (
            <Button size="sm" onClick={unlink}>
              <Unplug /> {t("Disconnect")}
            </Button>
          )}
        </div>
      </section>
      {assistant}
    </>
  );
}

/** GM, Firebase: the security rules to publish again when Weaver's change (and where to paste them). */
function RulesButtons({ projectId }: { projectId: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(FIRESTORE_RULES);
      toast.success(t("Rules copied. Now paste them in Firebase."));
    } catch {
      toast.error(t("Couldn't copy the rules."));
    }
  };
  return (
    <>
      <Button size="sm" onClick={() => void copy()}>
        <Copy /> {t("Copy the security rules")}
      </Button>
      <Button size="sm" variant="quiet" onClick={() => window.open(`https://console.firebase.google.com/project/${encodeURIComponent(projectId)}/firestore/rules`, "_blank", "noopener")}>
        <ExternalLink /> {t("Open the rules in Firebase")}
      </Button>
    </>
  );
}

/** GM, Firebase: the devices with access, loaded only when asked (reads count against the free plan). */
function MembersButton({ campaign: c }: { campaign: Campaign }) {
  const [list, setList] = useState<Member[] | null>(null);
  if (c.link?.kind !== "firebase") return null;
  const tr = firebaseTransport(c.link, c.id);
  const load = async () => {
    try {
      setList(await tr.members());
    } catch (e) {
      toast.error(e instanceof Error ? t(e.message) : String(e));
    }
  };
  if (!list)
    return (
      <Button size="sm" onClick={load}>
        {t("Devices with access…")}
      </Button>
    );
  return (
    <div className="w-full rounded-md border border-line p-2 text-sm">
      {list.length === 0 && <p className="text-ink-soft">{t("No devices yet.")}</p>}
      <ul className="flex flex-col gap-1">
        {list.map((m) => (
          <li key={m.uid} className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{m.name || t("A player")}</span>
            <span className="text-xs text-ink-soft">{m.status === "approved" ? t("approved") : m.status === "declined" ? t("declined") : t("waiting")}</span>
            <Button
              size="sm"
              onClick={async () => {
                if (
                  !(await ask({
                    title: t("Remove {name}'s access?", { name: m.name || t("A player") }),
                    body: t("That device stops seeing the campaign. Their characters stay in your party."),
                    action: t("Remove access"),
                    danger: true,
                  }))
                )
                  return;
                await tr.removeMember(m.uid);
                await load();
              }}
            >
              {t("Remove access")}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
