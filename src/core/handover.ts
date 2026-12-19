/**
 * Changing GM. The campaign's rules are trusted because they're signed with the GM's key, which every
 * player pinned when joining. Passing the campaign on therefore needs a proof the players can check:
 *
 * - Hand over: the old GM signs "campaign id + new GM's public key" with their own key. The transfer file
 *   carries the whole campaign (party, notes, lore, decisions, keys) and that proof. The new GM imports it
 *   and becomes the GM; their device then publishes the rules signed with the new key plus the proof, and
 *   players who trust the old key accept the new one. The old device steps down to a player.
 * - Co-GM: the GM adds a second public key to the link. Players accept rules signed by either key, and the
 *   co-GM gets a copy of the campaign. Both devices publish to the same place, so the newest save wins.
 *
 * The transfer file includes the campaign's encryption key: keep it between the two GMs.
 */
import { etc, signAsync, verifyAsync } from "@noble/ed25519";
import { z } from "zod";
import { Campaign, CAMPAIGN_RECORD, CampaignFileError, sharedCampaign, touch } from "./campaign";
import { defineFormat, isNewer, upgrade } from "./versions";
import type { Signer } from "./seal";
import { msg } from "../i18n";

export const TRANSFER_FORMAT = "weaver.campaign-transfer";
/** The transfer file's own format (core/versions.ts): the envelope; the campaign inside carries CAMPAIGN_RECORD. */
export const TRANSFER_FILE = defineFormat({ kind: "transfer file", field: "version", current: 1, steps: [] });
const utf8 = (s: string) => new TextEncoder().encode(s);
const message = (campaignId: string, to: string) => utf8(`weaver-handover|${campaignId}|${to}`);

export const isPublicKey = (k: string) => /^[0-9a-f]{64}$/.test(k.trim().toLowerCase());

export async function signHandover(campaignId: string, to: string, signer: Signer): Promise<NonNullable<Campaign["handover"]>> {
  return { from: signer.publicKey, to, sig: etc.bytesToHex(await signAsync(message(campaignId, to), etc.hexToBytes(signer.secretKey))) };
}

export async function verifyHandover(h: Campaign["handover"], campaignId: string): Promise<boolean> {
  if (!h) return false;
  try {
    return await verifyAsync(etc.hexToBytes(h.sig), message(campaignId, h.to), etc.hexToBytes(h.from));
  } catch {
    return false;
  }
}

/** May rules signed by `signer` be trusted by a player who pinned `link.dmKey`? Direct, co-GM, or a verified hand-over. */
export async function trustedRulesSigner(pinned: Campaign["link"], remote: Campaign, signer: string | undefined): Promise<boolean> {
  if (!pinned?.dmKey) return true;
  if (!signer) return false;
  if (signer === pinned.dmKey || pinned.coDmKeys?.includes(signer)) return true;
  return remote.handover?.from === pinned.dmKey && remote.handover.to === signer && (await verifyHandover(remote.handover, remote.id));
}

export type TransferMode = "handover" | "co-dm";

/** The file for the other GM. `signer` is the current GM's identity; `newKey` is the other GM's public key. */
export async function makeTransfer(campaign: Campaign, mode: TransferMode, newKey: string, signer: Signer): Promise<string> {
  const to = newKey.trim().toLowerCase();
  if (!isPublicKey(to)) throw new CampaignFileError(msg("That isn't a public key (64 letters and digits, 0-9 and a-f)."));
  if (campaign.role !== "dm") throw new CampaignFileError(msg("Only the GM can pass the campaign on."));
  if (campaign.link?.dmKey && campaign.link.dmKey !== signer.publicKey)
    throw new CampaignFileError(msg("This device isn't the GM who started the campaign, so it can't hand it over. A co-GM can still be added."));
  let next: Campaign;
  if (mode === "co-dm") {
    next = touch({ ...campaign, link: campaign.link ? { ...campaign.link, coDmKeys: [...new Set([...(campaign.link.coDmKeys ?? []), to])] } : campaign.link });
  } else {
    const handover = await signHandover(campaign.id, to, signer);
    next = touch({ ...campaign, handover, link: campaign.link ? { ...campaign.link, dmKey: to, coDmKeys: (campaign.link.coDmKeys ?? []).filter((k) => k !== to) } : campaign.link });
  }
  return JSON.stringify({ format: TRANSFER_FORMAT, version: TRANSFER_FILE.current, mode, exportedAt: new Date().toISOString(), campaign: next }, null, 2);
}

/** Reads a transfer file on the new GM's device: they become the GM, with the party and notes. */
export function acceptTransfer(text: string): { campaign: Campaign; mode: TransferMode } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new CampaignFileError(msg("This isn't a transfer file (not JSON)."));
  }
  if (isNewer(TRANSFER_FILE, raw) || isNewer(CAMPAIGN_RECORD, (raw as { campaign?: unknown } | null)?.campaign))
    throw new CampaignFileError(msg("This transfer file was made by a newer Weaver. Update Weaver to open it."));
  const env = z.object({ format: z.literal(TRANSFER_FORMAT), version: z.number().int(), mode: z.enum(["handover", "co-dm"]), campaign: z.unknown() }).safeParse(upgrade(TRANSFER_FILE, raw));
  if (!env.success) throw new CampaignFileError(msg("This isn't a Weaver transfer file."));
  const parsed = Campaign.safeParse(env.data.campaign);
  if (!parsed.success) throw new CampaignFileError(msg("The transfer file is damaged or incomplete."));
  return { campaign: { ...parsed.data, role: "dm" }, mode: env.data.mode };
}

/** After handing over, the old GM's device keeps the campaign as a player (rules only, no party or notes). */
export const stepDown = (campaign: Campaign): Campaign => ({ ...sharedCampaign(campaign), role: "player" });
