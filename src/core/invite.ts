/**
 * Invitations to a campaign, as a link: what a player's device needs to reach the campaign, and nothing about it.
 * The rules, the world and everything else arrive once the GM approves the device.
 *
 * It's all after the "#", which browsers never send to a server: not to the website, nor to whoever serves a chat's
 * link previews. It holds the campaign's key, like the campaign file does, so it's for the players only.
 */
import { Campaign, CampaignLink, newCampaign } from "./campaign";
import { msg } from "../i18n";

/** Where Weaver lives, for the apps that aren't a website themselves. */
export const WEBSITE = "https://weavercom.github.io/";
const MARK = "#join=";
/** The way it's written: raised when an older Weaver couldn't read it. */
const VERSION = 1;

type Online = Extract<CampaignLink, { kind: "firebase" }>;
export interface Invite {
  id: string;
  name: string;
  ruleset: string;
  link: Online;
}

export class InviteError extends Error {}

const toBase64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const fromBase64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (x) => x.charCodeAt(0));
const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (x) => Number.parseInt(x, 16));

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/**
 * One part of the link, as short as it goes, because a shorter link makes a QR code that's easier to scan. The first letter
 * says how it's written: u an id and h a hex key (both as bytes), b a base64 key, t as it is, s any other text.
 */
function pack(s: string): string {
  if (UUID.test(s)) return `u${toBase64(fromHex(s.replace(/-/g, "")))}`;
  if (/^([0-9a-f]{2}){8,}$/.test(s)) return `h${toBase64(fromHex(s))}`;
  if (/^[\w-]*$/.test(s)) return `t${s}`;
  if (/^[A-Za-z0-9+/]{43}=$/.test(s)) return `b${s.slice(0, 43).replace(/\+/g, "-").replace(/\//g, "_")}`;
  return `s${toBase64(new TextEncoder().encode(s))}`;
}
function unpack(part: string): string {
  const rest = part.slice(1);
  switch (part[0]) {
    case "u":
      return toHex(fromBase64(rest)).replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
    case "h":
      if (!rest) throw new Error("cut short");
      return toHex(fromBase64(rest));
    case "b":
      return `${rest.replace(/-/g, "+").replace(/_/g, "/")}=`;
    case "t":
      return rest;
    case "s":
      return new TextDecoder("utf-8", { fatal: true }).decode(fromBase64(rest));
    default:
      throw new Error("unknown part");
  }
}

/** The link to join a campaign, on the website at `base`. Undefined while nothing online connects its party. */
export function inviteLink(c: Pick<Campaign, "id" | "name" | "ruleset" | "link">, base = WEBSITE): string | undefined {
  if (c.link?.kind !== "firebase") return undefined;
  const { apiKey, projectId, key, dmKey, coDmKeys } = c.link;
  const parts = [c.id, c.name, c.ruleset, apiKey, projectId, key ?? "", dmKey ?? "", ...(coDmKeys ?? [])];
  return `${base.replace(/[?#].*$/, "")}${MARK}${[VERSION, ...parts.map(pack)].join(".")}`;
}

/** Does this text hold an invitation, readable or not? */
export const holdsInvite = (text: string) => text.includes(MARK);

/** Reads an invitation from a link, wherever it points. Throws InviteError with a message for people. */
export function readInvite(text: string): Invite {
  const at = text.indexOf(MARK);
  const code = /^[\w.-]+/.exec(at < 0 ? "" : text.slice(at + MARK.length))?.[0];
  if (!code) throw new InviteError(msg("That isn't an invitation to a campaign. Copy the whole link your GM sent you."));
  // A full stop after the link, in a sentence, isn't part of it.
  const [version, ...packed] = code.replace(/\.+$/, "").split(".");
  if (Number(version) > VERSION) throw new InviteError(msg("This link was made by a newer Weaver. Update Weaver to use it."));
  let parts: string[];
  try {
    // Cut short, it would lose the key that proves who the GM is.
    if (packed.length < 7) throw new Error("cut short");
    parts = packed.map(unpack);
  } catch {
    throw new InviteError(msg("This link is incomplete. Ask your GM to send it again."));
  }
  const [id, name, ruleset, apiKey, projectId, key, dmKey, ...coDmKeys] = parts;
  const read = Campaign.safeParse({
    ...newCampaign("?", "5e-2024"),
    id,
    name,
    ruleset,
    link: { kind: "firebase", apiKey, projectId, ...(key ? { key } : {}), ...(dmKey ? { dmKey } : {}), ...(coDmKeys.length ? { coDmKeys } : {}) },
  });
  if (!read.success) throw new InviteError(msg("This link is incomplete. Ask your GM to send it again."));
  return { id: read.data.id, name: read.data.name, ruleset: read.data.ruleset, link: read.data.link as Online };
}

/** When nothing has arrived from the GM yet, the player's copy is from before everything. */
const NEVER = "1970-01-01T00:00:00.000Z";

/** The player's copy of the campaign, empty until the first round brings what the GM shares. */
export const invitedCampaign = (i: Invite): Campaign => ({ ...newCampaign(i.name, i.ruleset), id: i.id, role: "player", link: i.link, createdAt: NEVER, updatedAt: NEVER });

/** Joined by link, and the GM's rules aren't here yet. */
export const stillWaiting = (c: Pick<Campaign, "role" | "updatedAt">) => c.role === "player" && c.updatedAt === NEVER;
