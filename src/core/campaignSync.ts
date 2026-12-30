/**
 * Keeping a campaign in step across the party's devices, through a shared channel the GM set up (a shared
 * folder or the GM's own Firebase; see CampaignLink). Weaver runs no server.
 *
 * Who writes what:
 * - The GM's device writes the shared campaign (rules and link only: never the party copies, session
 *   notes or key pins) and reads characters that changed, to keep the party view current.
 * - A player's device reads the shared campaign (rule changes arrive by themselves) and writes only the
 *   player's own characters in that campaign.
 *
 * Trust: every record is sealed (core/seal.ts): encrypted with the campaign key when the link has one,
 * and signed by the writer's identity. Players accept rules only when signed by the GM's key (from the
 * campaign file). The GM pins the key each character first arrived with and ignores copies signed by
 * anyone else, reporting them so the GM can accept them on purpose (a player's new device).
 *
 * Reads are kept low (Firebase's free plan counts them): the GM asks only for characters changed since
 * its last look, and a player writes a character only when it changed since it was last sent.
 */
import { trustedRulesSigner } from "./handover";
import { Character, CHARACTER_RECORD } from "./character";
import { isNewer, readAhead, type Format } from "./versions";
import { Campaign, CAMPAIGN_RECORD, joinCampaign, mergeParty, sharedCampaign, type LockedSection } from "./campaign";
import { seal, unseal, type Signer } from "./seal";
import type { SyncStore } from "./sync";

export interface CampaignTransport {
  /** The shared campaign as stored, or undefined when there's none yet. Throws NotApprovedError. */
  readCampaign(): Promise<string | undefined>;
  writeCampaign(text: string): Promise<void>;
  /** Characters changed after `since` (every one when undefined). `stamp` orders changes (server time). */
  listCharacters(since?: string): Promise<{ id: string; text: string; stamp?: string }[]>;
  /** Throws OwnedElsewhereError when another identity owns that record. */
  writeCharacter(id: string, text: string): Promise<void>;
  removeCharacter(id: string): Promise<void>;
  /**
   * A connection from device to device that's encrypted itself, and open for as long as the table is (core/tableHub.ts).
   * Records are only signed then, not sealed with the campaign's key too, and the campaign goes out only when something
   * in it that players see has changed.
   */
  live?: boolean;
}

/** The GM hasn't approved this device yet (or declined it). */
export class NotApprovedError extends Error {}
/** The record belongs to another identity: the GM has to release it first. */
export class OwnedElsewhereError extends Error {}

/** What this device remembers between rounds, per campaign. */
export interface CampaignCursor {
  /** GM: updatedAt of the campaign last written. */
  pushedAt?: string;
  /** GM: newest change stamp seen. */
  seenAt?: string;
  /** GM: a fingerprint of the party board last written (it changes with the party, not the campaign's updatedAt). */
  boardSig?: string;
  /** GM, live transports: a fingerprint of everything last shared. */
  sharedSig?: string;
  /** The format this Weaver knew when it read something newer without what it didn't know. Once it knows more, it's read again. */
  ahead?: number;
  /** Player: updatedAt of each character last sent. */
  sent: Record<string, string>;
}

export type Notice =
  | { kind: "rejected-rules" }
  /** Something in the shared storage was saved by a newer Weaver (a character, or the campaign itself): left alone. */
  | { kind: "newer"; name: string }
  | { kind: "rejected-character"; character: Character; signer?: string }
  | { kind: "blocked"; characterId: string; name: string }
  /** GM: a player's update changed decisions the GM locked; the GM's copy of those was kept. */
  | { kind: "lock-kept"; characterId: string; name: string; sections: LockedSection[] };

/** Reads someone else's record. One from a newer Weaver is read without what's new, where that's safe, and `ahead` is set. */
function readShared<T>(schema: { safeParse(raw: unknown): { success: true; data: T } | { success: false } }, format: Format, raw: unknown): { data?: T; ahead?: boolean } {
  const whole = schema.safeParse(raw);
  if (whole.success) return { data: whole.data };
  const cut = readAhead(format, raw);
  const partly = cut ? schema.safeParse(cut) : undefined;
  return partly?.success ? { data: partly.data, ahead: true } : {};
}

export interface CampaignSyncResult {
  /** The campaign to save on this device when something changed. */
  campaign?: Campaign;
  cursor: CampaignCursor;
  sent: number;
  received: number;
  notices: Notice[];
}

export async function syncCampaign(
  t: CampaignTransport,
  c: Campaign,
  opts: { signer: Signer; cursor?: CampaignCursor; mine?: Character[]; gone?: string[]; openSections?: (ch: Character) => Iterable<string> },
): Promise<CampaignSyncResult> {
  const cursor: CampaignCursor = { sent: {}, ...opts.cursor };
  cursor.sent = { ...cursor.sent };
  const out: CampaignSyncResult = { cursor, sent: 0, received: 0, notices: [] };
  const key = t.live ? undefined : c.link?.key;

  if (c.role === "dm") {
    // The campaign goes first when it changed: a new one has to exist before its characters can be read.
    const push = async (camp: Campaign) => {
      const shared = sharedCampaign(camp);
      const sig = t.live ? fingerprint(JSON.stringify({ ...shared, updatedAt: "" })) : undefined;
      if (sig && sig === cursor.sharedSig) {
        cursor.pushedAt = camp.updatedAt;
        return;
      }
      await t.writeCampaign(await seal(shared, { key, signer: opts.signer }));
      cursor.sharedSig = sig;
      cursor.pushedAt = camp.updatedAt;
      cursor.boardSig = fingerprint(JSON.stringify(shared.board));
      out.sent++;
    };
    if (!cursor.pushedAt || c.updatedAt > cursor.pushedAt) await push(c);
    const keys = { ...c.keys };
    const accepted: Character[] = [];
    const removedIds: string[] = [];
    // Updated since some were read without what was new in them: read them all once more.
    const again = !!cursor.ahead && cursor.ahead < CHARACTER_RECORD.current;
    if (again) delete cursor.ahead;
    for (const row of await t.listCharacters(again ? undefined : cursor.seenAt)) {
      if (row.stamp && (!cursor.seenAt || row.stamp > cursor.seenAt)) cursor.seenAt = row.stamp;
      const opened = await unseal(row.text, { key });
      const gone = opened?.value as { removed?: boolean; id?: string } | undefined;
      if (gone?.removed && gone.id === row.id) {
        // The player took this character out of the campaign (or deleted it).
        if (keys[row.id] && keys[row.id] === opened!.signer) removedIds.push(row.id);
        continue;
      }
      const read = readShared(Character, CHARACTER_RECORD, opened?.value);
      const ch = read.data;
      if (!ch && opened && isNewer(CHARACTER_RECORD, opened.value)) {
        out.notices.push({ kind: "newer", name: String((opened.value as { name?: unknown }).name ?? "") });
        continue;
      }
      if (!ch || ch.ruleset !== c.ruleset) continue;
      const pinned = keys[ch.id];
      if ((c.link?.dmKey && !opened!.signer) || (pinned && pinned !== opened!.signer)) {
        if (ch.updatedAt > (c.party.find((p) => p.id === ch.id)?.updatedAt ?? "")) out.notices.push({ kind: "rejected-character", character: ch, signer: opened!.signer });
        continue;
      }
      if (!pinned && opened!.signer) keys[ch.id] = opened!.signer;
      if (read.ahead) cursor.ahead = CHARACTER_RECORD.current;
      accepted.push(ch);
    }
    const m = mergeParty(c, accepted, opts.openSections, again);
    for (const k of m.kept) out.notices.push({ kind: "lock-kept", characterId: k.id, name: k.name, sections: k.sections });
    let merged = m.campaign;
    out.received = merged === c ? 0 : accepted.length;
    if (removedIds.length) {
      merged = { ...merged, party: merged.party.filter((p) => !removedIds.includes(p.id)), updatedAt: new Date().toISOString() };
      for (const id of removedIds) delete keys[id];
      out.received += removedIds.length;
    }
    const pinsChanged = JSON.stringify(keys) !== JSON.stringify(c.keys);
    if (out.received || pinsChanged) out.campaign = { ...merged, keys };
    // What the players sent each other (the party board) goes out in the same round it arrived.
    const final = out.campaign ?? c;
    if (final.updatedAt > (cursor.pushedAt ?? "") || fingerprint(JSON.stringify(sharedCampaign(final).board)) !== cursor.boardSig) await push(final);
    return out;
  }

  const text = await t.readCampaign();
  if (text !== undefined) {
    const opened = await unseal(text, { key });
    const read = readShared(Campaign, CAMPAIGN_RECORD, opened?.value);
    const remote = read.data;
    // The same campaign again, once this Weaver knows what it left out before.
    const again = !!cursor.ahead && cursor.ahead < CAMPAIGN_RECORD.current && remote?.updatedAt === c.updatedAt;
    if (!remote && opened && isNewer(CAMPAIGN_RECORD, opened.value)) out.notices.push({ kind: "newer", name: c.name });
    else if (!remote || remote.id !== c.id || !(await trustedRulesSigner(c.link, remote, opened!.signer))) out.notices.push({ kind: "rejected-rules" });
    else if (remote.updatedAt > c.updatedAt || again) {
      out.campaign = joinCampaign(c, remote);
      if (read.ahead) cursor.ahead = CAMPAIGN_RECORD.current;
      else delete cursor.ahead;
      // A hand-over we just verified: from now on the new GM's key is the one we trust.
      if (opened!.signer && out.campaign.link && opened!.signer !== c.link?.dmKey && !c.link?.coDmKeys?.includes(opened!.signer))
        out.campaign = { ...out.campaign, link: { ...out.campaign.link, dmKey: remote.link?.dmKey ?? opened!.signer } };
      out.received++;
    }
  }
  for (const ch of opts.mine ?? []) {
    if (cursor.sent[ch.id] && cursor.sent[ch.id] >= ch.updatedAt) continue;
    try {
      await t.writeCharacter(ch.id, await seal(ch, { key, signer: opts.signer }));
      cursor.sent[ch.id] = ch.updatedAt;
      out.sent++;
    } catch (e) {
      if (e instanceof OwnedElsewhereError) out.notices.push({ kind: "blocked", characterId: ch.id, name: ch.name });
      else throw e;
    }
  }
  // Left the campaign or deleted: a signed marker replaces the record, so the GM's party drops it too.
  for (const id of opts.gone ?? []) {
    try {
      await t.writeCharacter(id, await seal({ id, removed: true, updatedAt: new Date().toISOString() }, { key, signer: opts.signer }));
    } catch (e) {
      if (!(e instanceof OwnedElsewhereError)) throw e;
    }
    delete cursor.sent[id];
  }
  return out;
}

/** A shared folder: campaign.json plus characters/<id>.json. Reading the folder costs nothing, so no stamps. */
export function folderTransport(store: SyncStore): CampaignTransport {
  return {
    readCampaign: () => store.read("campaign.json"),
    writeCampaign: (text) => store.write("campaign.json", text),
    async listCharacters() {
      const out: { id: string; text: string }[] = [];
      for (const name of await store.list("characters")) {
        if (!name.endsWith(".json")) continue;
        const text = await store.read(`characters/${name}`);
        if (text !== undefined) out.push({ id: name.slice(0, -5), text });
      }
      return out;
    },
    writeCharacter: (id, text) => store.write(`characters/${id}.json`, text),
    removeCharacter: (id) => store.remove(`characters/${id}.json`),
  };
}

/** A short, stable fingerprint of a text (FNV-1a), to tell whether something changed. */
function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36) + text.length.toString(36);
}
