/**
 * Tonight's table, as this device sees it: holding one (the GM) or sitting at one (a player). The codes and the
 * encryption are in core/tableCode.ts and core/tableWire.ts; what's exchanged in core/tableHub.ts; the connection
 * itself in platform/table.ts.
 *
 * It lasts while Weaver stays open: closing or reloading it ends the table on this device, and what everyone has is
 * already saved on theirs.
 */
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Campaign, CampaignLink, touch } from "../../core/campaign";
import type { Character } from "../../core/character";
import { verifyHandover } from "../../core/handover";
import { invitedCampaign } from "../../core/invite";
import type { ContentRegistry } from "../../core/registry";
import { newCampaignKey, type Signer } from "../../core/seal";
import { newTableSecret, readAnswer, readOffer, TableCodeError, type TableOffer, writeAnswer, writeOffer } from "../../core/tableCode";
import { freeHeroes, type Guest, type HeroCard, heroCard, TableHub, TableSeat, type Welcome } from "../../core/tableHub";
import { shake, type Wire } from "../../core/tableWire";
import { getIdentity } from "../../platform/identityStore";
import { offerSeat, takeSeat } from "../../platform/table";
import { rememberName, setTable, syncTableNow } from "../campaignSync";
import { isTauri } from "@tauri-apps/api/core";
import { WEBSITE } from "../../core/invite";
import { t } from "@/i18n";

export interface HostState {
  campaignId: string;
  /** The link in the code on screen. */
  code?: string;
  /** Someone's code was just read, and their device is being reached. */
  joining?: string;
  guests: Guest[];
  offersHeroes: boolean;
  /** What the GM chose about the camera; nothing until they do. */
  camera?: boolean;
  problem?: string;
}
export interface SeatState {
  campaignId: string;
  campaign: string;
  name: string;
  status: "code" | "here" | "lost" | "over";
  /** This device's code, for the GM's camera. */
  code?: string;
  heroes: HeroCard[];
  problem?: string;
}
interface State {
  host?: HostState;
  seat?: SeatState;
  /** Which of its dialogs is open. */
  view?: "host" | "seat" | "join";
}

let state: State = {};
const listeners = new Set<() => void>();
const set = (p: Partial<State>) => {
  state = { ...state, ...p };
  for (const l of listeners) l();
};
const setHost = (p: Partial<HostState>) => state.host && set({ host: { ...state.host, ...p } });
const setSeat = (p: Partial<SeatState>) => state.seat && set({ seat: { ...state.seat, ...p } });
export const useTonight = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
export const showTable = (view: State["view"]) => set({ view });

/** What the table needs from the app. */
export interface TableHandlers {
  getCampaigns: () => Promise<Campaign[]>;
  getCharacters: () => Promise<Character[]>;
  saveCampaign: (c: Campaign) => Promise<void>;
  saveCharacter: (c: Character) => Promise<void>;
  registryFor: (ruleset: string) => ContentRegistry;
  /** At the table: show the campaign, or the character that was just taken. */
  onSeated: (campaignId: string) => void;
  onHero: (c: Character) => void;
}
let app: TableHandlers | undefined;
export const registerTable = (h: TableHandlers) => {
  app = h;
};

/** This website's own address, so a copy of Weaver served elsewhere opens itself. */
const here = () => (!isTauri() && location.protocol.startsWith("http") ? location.origin + location.pathname : WEBSITE);
const unreachable = () => t("Their device couldn't be reached. Check that both are on the same Wi-Fi. Guest networks often keep devices apart: a phone's hotspot works too.");
const unread = () => t("This table's campaign couldn't be read. Update Weaver on both devices.");
const message = (e: unknown) => (e instanceof TableCodeError ? t(e.message) : unreachable());

/** Leaving the page ends the table, so it asks first. */
const beforeLeaving = (e: BeforeUnloadEvent) => {
  if (state.host?.guests.length || state.seat?.status === "here") e.preventDefault();
};
if (typeof window !== "undefined") window.addEventListener("beforeunload", beforeLeaving);

// ---- the GM's side ------------------------------------------------------------------------------------------------

let hub: TableHub | undefined;
let pending: { offer: TableOffer; end: Awaited<ReturnType<typeof offerSeat>> } | undefined;
let me: Signer | undefined;
function dropCode() {
  pending?.end.close();
  pending = undefined;
}

/** Opens a table for this campaign, or shows the one that's open. */
export async function openTable(c: Campaign, onSave: (c: Campaign) => Promise<void> | void) {
  if (state.host?.campaignId === c.id) return showTable("host");
  closeTable();
  if (state.seat) leaveTable();
  me = (await getIdentity()).signing;
  let campaign = c;
  if (!c.link) {
    // The key the party trusts from now on: next time, their devices know it's the same GM.
    campaign = touch({ ...c, link: { kind: "table", key: newCampaignKey(), dmKey: me.publicKey } });
    await onSave(campaign);
  }
  hub = new TableHub(welcomeOf(campaign), {
    onNews: () => syncTableNow(c.id),
    onGuests: (guests) => {
      const was = state.host?.guests ?? [];
      setHost({ guests });
      for (const g of was) if (!guests.some((x) => x.player === g.player)) toast.info(t("{name} left the table.", { name: g.name }));
    },
    onTake: takeHero,
  });
  set({ host: { campaignId: c.id, guests: [], offersHeroes: true }, view: "host" });
  setTable(c.id, hub);
}

const welcomeOf = (c: Campaign): Welcome => ({ link: c.link!, ...(c.handover ? { handover: c.handover } : {}) });

/** A new code for the next device: each one lets in one. Also asked for when the camera is allowed, which gives a better address. */
export async function newCode() {
  const c = (await app?.getCampaigns())?.find((x) => x.id === state.host?.campaignId);
  if (!c || !me) return;
  dropCode();
  try {
    const end = await offerSeat();
    if (state.host?.campaignId !== c.id) return end.close();
    const offer: TableOffer = { campaignId: c.id, campaign: c.name, ruleset: c.ruleset, gm: me.publicKey, secret: newTableSecret(), ends: end.ends };
    const code = writeOffer(offer, here());
    dropCode();
    pending = { offer, end };
    setHost({ code, problem: undefined });
  } catch (e) {
    setHost({ code: undefined, problem: e instanceof TableCodeError ? t(e.message) : t("This device can't open a table: its browser doesn't let devices connect to each other.") });
  }
}

let reading = false;
/** A player's code was scanned (or pasted): that device comes in. True when the code was theirs to use. */
export async function letIn(text: string): Promise<boolean> {
  if (!pending || !hub || !me || reading) return false;
  reading = true;
  const { offer, end } = pending;
  const table = hub;
  try {
    const answer = await readAnswer(text, offer);
    const name = answer.name.trim() || t("A player");
    // Used up: the next device gets a code of its own, while this one is being reached.
    pending = undefined;
    setHost({ joining: name, problem: undefined, code: undefined });
    void connect(table, offer, end, answer, name, me);
    await newCode();
    return true;
  } catch (e) {
    setHost({ problem: message(e) });
    return false;
  } finally {
    reading = false;
  }
}

async function connect(table: TableHub, offer: TableOffer, end: Awaited<ReturnType<typeof offerSeat>>, answer: Awaited<ReturnType<typeof readAnswer>>, name: string, signer: Signer) {
  const late = new Promise<never>((_, fail) => setTimeout(() => fail(new Error("late")), 20_000));
  try {
    const port = await Promise.race([end.connect(answer.ends), late]);
    const wire = await shake(port, "gm", offer, answer, signer);
    if (hub !== table) return wire.close();
    table.seat(wire, { player: answer.player, name });
    toast.success(t("{name} is at the table.", { name }));
    syncTableNow(offer.campaignId);
    setHost({ joining: undefined });
  } catch {
    end.close();
    if (hub === table) setHost({ joining: undefined, problem: unreachable() });
  }
}

/** Before each round: who's free to take, and how to reach the campaign when the table is over. */
export function prepareRound(c: Campaign, own: ReadonlySet<string>, whole: boolean) {
  if (!hub || state.host?.campaignId !== c.id || !app) return;
  hub.again = whole ? new Set(c.party.map((p) => p.id)) : undefined;
  if (c.link) hub.setWelcome(welcomeOf(c));
  const registry = app.registryFor(c.ruleset);
  hub.showHeroes(
    state.host.offersHeroes
      ? freeHeroes(c)
          .filter((h) => !own.has(h.id))
          .map((h) => heroCard(h, registry))
      : [],
  );
}

export function offerHeroes(on: boolean) {
  setHost({ offersHeroes: on });
  if (state.host) syncTableNow(state.host.campaignId);
}

/** One at a time, so two players can't take the same hero. */
let taking: Promise<unknown> = Promise.resolve();
function takeHero(hero: string, guest: Guest): Promise<Character | undefined> {
  const next = taking.then(async () => {
    const [campaigns, mine] = await Promise.all([app!.getCampaigns(), app!.getCharacters()]);
    const c = campaigns.find((x) => x.id === state.host?.campaignId);
    const ch = c && state.host?.offersHeroes && !mine.some((x) => x.id === hero) ? freeHeroes(c).find((p) => p.id === hero) : undefined;
    if (!c || !ch) return undefined;
    // From now on only that player's device can change them.
    await app!.saveCampaign(touch({ ...c, keys: { ...c.keys, [hero]: guest.player } }));
    toast.success(t("{name} plays {hero}.", { name: guest.name, hero: ch.name }));
    return ch;
  });
  taking = next.catch(() => undefined);
  return next.catch(() => undefined);
}

export const chooseCamera = (camera: boolean) => setHost({ camera });
export const removeGuest = (player: string) => hub?.remove(player);

export function closeTable() {
  const id = state.host?.campaignId;
  if (!id) return;
  hub?.close();
  hub = undefined;
  dropCode();
  setTable(id, undefined);
  set({ host: undefined, view: undefined });
}

// ---- a player's side ----------------------------------------------------------------------------------------------

let seat: TableSeat | undefined;
let coming: { close: () => void } | undefined;
/** Which attempt is on: an older one's news is ignored. */
let attempt = 0;

/** Reads the GM's code and shows this device's own. Throws TableCodeError with a message for people. */
export async function sitDown(text: string, name: string) {
  const offer = readOffer(text);
  const known = (await app!.getCampaigns()).find((c) => c.id === offer.campaignId);
  if (known?.role === "dm") throw new TableCodeError(t("This is your own campaign."));
  if (state.host) closeTable();
  leaveTable();
  const signer = (await getIdentity()).signing;
  const called = name.trim() || t("A player");
  const n = ++attempt;
  set({ seat: { campaignId: offer.campaignId, campaign: offer.campaign, name: called, status: "code", heroes: [] }, view: "seat" });
  rememberName(offer.campaignId, called);
  while (n === attempt) {
    let end: Awaited<ReturnType<typeof takeSeat>>;
    let code: string;
    const about = { player: signer.publicKey, name: called };
    try {
      end = await takeSeat(offer.ends);
      if (n !== attempt) return end.close();
      coming = end;
      code = await writeAnswer({ ...about, ends: end.ends }, offer);
    } catch (e) {
      if (n === attempt)
        setSeat({ status: "over", problem: e instanceof TableCodeError ? t(e.message) : t("This browser doesn't let devices connect to each other. Try Chrome, Edge, Firefox or Safari.") });
      return;
    }
    const answer = { ...about, ends: end.ends };
    setSeat({ code });
    let wire: Wire;
    try {
      const port = await end.port;
      if (n !== attempt) return port.close();
      wire = await shake(port, "player", offer, answer, signer);
    } catch {
      end.close();
      // The browser stops looking after a while. Until the GM scans it, a new code takes the old one's place.
      await new Promise((r) => setTimeout(r, 500));
      continue;
    }
    if (n !== attempt) return wire.close();
    seated(wire, offer, n);
    return;
  }
}

function seated(wire: Wire, offer: TableOffer, n: number) {
  const id = offer.campaignId;
  let welcomed = false;
  const mine: TableSeat = new TableSeat(wire, {
    onWelcome: (w) => {
      void arrive(w, offer).then((problem) => {
        if (n !== attempt) return;
        if (problem) {
          wire.close();
          return setSeat({ status: "over", problem });
        }
        setTable(id, mine);
        syncTableNow(id);
        if (welcomed) return;
        welcomed = true;
        setSeat({ status: "here", code: undefined });
        void app!.getCharacters().then((all) => {
          const own = all.filter((c) => c.campaignId === id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
          if (!own) return app!.onSeated(id);
          // Back again, or with a character already: straight to it.
          toast.success(t("You're at the table."));
          showTable(undefined);
          app!.onHero(own);
        });
      });
    },
    onNews: () => syncTableNow(id),
    onHeroes: (heroes) => n === attempt && setSeat({ heroes }),
    onHero: (ch) => {
      const own = { ...ch, campaignId: id, updatedAt: new Date().toISOString() };
      void app!.getCharacters().then(async (all) => {
        // Never over a character that's already here.
        if (all.some((c) => c.id === own.id)) return toast.info(t("{name} is already among your characters.", { name: own.name }));
        await app!.saveCharacter(own);
        toast.success(t("You're {name} now.", { name: own.name }));
        showTable(undefined);
        app!.onHero(own);
      });
    },
    onTaken: () => toast.info(t("Someone was faster. Choose another hero.")),
    onEnd: (asked) => {
      if (n !== attempt || state.seat?.status === "over") return;
      seat = undefined;
      setTable(id, undefined);
      if (asked) toast.info(t("The table is closed. Everything is saved on this device."));
      else toast.warning(t("You lost the table. Scan your GM's code to come back."));
      set({ seat: asked ? undefined : { ...state.seat!, status: "lost", code: undefined, heroes: [] }, ...(asked ? { view: undefined } : {}) });
    },
  });
  seat = mine;
}

/** Keeps what's needed to follow the campaign. Says what's wrong when this isn't the GM this device knows. */
async function arrive(w: Welcome, offer: TableOffer): Promise<string | undefined> {
  const read = CampaignLink.safeParse(w.link);
  // Whoever holds the table has to be one of the campaign's GMs, and the players' devices then trust the GM's own key.
  if (!read.success || !(read.data.dmKey === offer.gm || read.data.coDmKeys?.includes(offer.gm))) return unread();
  const link = read.data;
  const known = (await app!.getCampaigns()).find((c) => c.id === offer.campaignId);
  if (!known) {
    const made = Campaign.safeParse(invitedCampaign({ id: offer.campaignId, name: offer.campaign, ruleset: offer.ruleset, link: link as never }));
    if (!made.success) return unread();
    await app!.saveCampaign(made.data);
    return undefined;
  }
  const trusted = known.link?.dmKey;
  const same =
    !trusted || trusted === offer.gm || known.link?.coDmKeys?.includes(offer.gm) || (w.handover?.from === trusted && w.handover.to === offer.gm && (await verifyHandover(w.handover, known.id)));
  if (!same) return t("This isn't the GM you know in this campaign, so this device stays out. Ask your GM about it.");
  if (JSON.stringify(known.link) !== JSON.stringify(link)) await app!.saveCampaign({ ...known, link });
  return undefined;
}

export const takeThisHero = (id: string) => seat?.take(id);

export function leaveTable() {
  attempt++;
  coming?.close();
  coming = undefined;
  const id = state.seat?.campaignId;
  if (id && seat) setTable(id, undefined);
  seat?.leave();
  seat = undefined;
  if (state.seat) set({ seat: undefined, view: undefined });
}
