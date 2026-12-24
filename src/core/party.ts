/**
 * The party among themselves: nicknames, how each character feels about the others, and what they send each
 * other (notes, items, gold, healing, Heroic Inspiration, the Help action).
 *
 * Each player writes only their own character, and only the GM's device reads every character. So a
 * character keeps what it thinks of the others (`party.bonds`) and what it sends (`party.outbox`), and the
 * GM's device, when it shares the campaign, puts on the campaign's `board` what may travel:
 * - A nickname or relationship kept "only me and the GM" never leaves the GM's device: other players can't
 *   find it, even in the raw data.
 * - "Them" goes to the party member it's about. Like the world's entries kept for some characters, it travels
 *   in the shared campaign (encrypted, but readable by anyone in the group who digs into the data); Weaver
 *   shows it only to them.
 * - Offers travel the same way, each for the character it's addressed to.
 *
 * Handing over can't duplicate or lose anything: an item or gold leaves the sender's inventory when offered
 * and is held in the offer. The receiver takes it or turns it down (`answer`), noting the answer in its own
 * character; when the sender's device sees the answer on the board, it drops the offer and, if it was turned
 * down, takes the item or gold back (`settle`). Item and gold offers can't be called back, since the answer
 * may already be on its way; anything else can.
 */
import type { Campaign, PartyBoard } from "./campaign";
import type { Bond, Character, Offer, PartyShare } from "./character";
import type { ContentRegistry } from "./registry";
import { heal } from "./play";

const touch = (c: Character, patch: Partial<Character>): Character => ({ ...c, ...patch, updatedAt: new Date().toISOString() });

/** "Blair Noctum" or "Blair Noctum “Crow”". */
export const nameWithNickname = (c: { name: string; nickname?: string }) => (c.nickname?.trim() ? `${c.name} “${c.nickname.trim()}”` : c.name);

/** What the character keeps about a party member (an empty bond when nothing yet). */
export function bondOf(c: Character, otherId: string): Bond {
  return c.party.bonds.find((b) => b.characterId === otherId) ?? { characterId: otherId, nickname: "", nicknameShare: "gm", label: "", note: "", share: "gm" };
}

/** Changes what the character keeps about a party member; an emptied bond is dropped. */
export function setBond(c: Character, otherId: string, patch: Partial<Omit<Bond, "characterId">>): Character {
  const next = { ...bondOf(c, otherId), ...patch };
  const empty = !next.nickname.trim() && !next.label.trim() && !next.note.trim();
  const rest = c.party.bonds.filter((b) => b.characterId !== otherId);
  return touch(c, { party: { ...c.party, bonds: empty ? rest : [...rest, next] } });
}

const shared = (s: PartyShare) => (s === "gm" ? undefined : s);

/**
 * GM: what goes on the shared campaign's board, from the GM's copies of the party. Nicknames and
 * relationships kept "only me and the GM" stay out.
 */
export function partyBoard(party: Character[]): PartyBoard {
  const ids = new Set(party.map((p) => p.id));
  return {
    members: party.map((p) => ({ id: p.id, name: p.name, nickname: p.nickname })),
    bonds: party.flatMap((p) =>
      p.party.bonds.flatMap((b) => {
        if (!ids.has(b.characterId)) return [];
        const nick = b.nickname.trim() ? shared(b.nicknameShare) : undefined;
        const rel = b.label.trim() || b.note.trim() ? shared(b.share) : undefined;
        if (!nick && !rel) return [];
        return [
          {
            from: p.id,
            to: b.characterId,
            ...(nick ? { nickname: { text: b.nickname, audience: nick } } : {}),
            ...(rel ? { bond: { label: b.label, note: b.note, audience: rel } } : {}),
          },
        ];
      }),
    ),
    offers: party.flatMap((p) => p.party.outbox.filter((o) => ids.has(o.to)).map((o) => ({ ...o, from: p.id }))),
    answered: party.flatMap((p) => p.party.answered.map((a) => ({ by: p.id, ...a }))),
    replies: party.flatMap((p) => p.replies.map((r) => ({ by: p.id, ...r }))),
    sold: party.flatMap((p) => p.purchases.map((x) => ({ id: x.id, item: x.item, quantity: x.quantity }))),
    // Added only while the GM shares rolls (campaign.ts `sharedCampaign`).
    rolls: [],
  };
}

/** The board this device goes by: the GM works it out from the party; a player has the shared one. */
export const boardOf = (c: Campaign): PartyBoard => (c.role === "dm" ? partyBoard(c.party) : c.board);

/** One character's view of another, as far as `viewer` may see it. */
export interface Tie {
  from: string;
  to: string;
  nickname?: string;
  label?: string;
  note?: string;
  /** Kept "only me and the GM" (seen by its writer and the GM). */
  secret?: boolean;
}

const sees = (audience: PartyShare, from: string, to: string, viewer: ReadonlySet<string> | "dm") =>
  viewer === "dm" || audience === "party" || viewer.has(from) || (audience === "them" && viewer.has(to));

/**
 * The ties between party members `viewer` may see: "dm" sees all of them (the GM's party copies); a set of
 * character ids sees what's shared with the party, what's shared with them, and everything their own
 * characters wrote. `mine` are the viewer's own characters, current on this device.
 */
export function visibleTies(source: { party?: Character[]; board?: PartyBoard; mine?: Character[] }, viewer: ReadonlySet<string> | "dm"): Tie[] {
  const out: Tie[] = [];
  const add = (from: string, to: string, nick: { text: string; audience: PartyShare } | undefined, rel: { label: string; note: string; audience: PartyShare } | undefined) => {
    const n = nick?.text.trim() && sees(nick.audience, from, to, viewer) ? nick : undefined;
    const r = rel && (rel.label.trim() || rel.note.trim()) && sees(rel.audience, from, to, viewer) ? rel : undefined;
    if (!n && !r) return;
    out.push({
      from,
      to,
      ...(n ? { nickname: n.text } : {}),
      ...(r ? { label: r.label, note: r.note } : {}),
      ...((n?.audience ?? "party") === "gm" || (r?.audience ?? "party") === "gm" ? { secret: true } : {}),
    });
  };
  const mine = new Set((source.mine ?? []).map((c) => c.id));
  const fromCharacters = [...(source.party ?? []).filter((p) => !mine.has(p.id)), ...(source.mine ?? [])];
  for (const p of fromCharacters) for (const b of p.party.bonds) add(p.id, b.characterId, { text: b.nickname, audience: b.nicknameShare }, { label: b.label, note: b.note, audience: b.share });
  for (const b of source.board?.bonds ?? []) {
    if (fromCharacters.some((p) => p.id === b.from)) continue;
    add(b.from, b.to, b.nickname, b.bond);
  }
  return out;
}

/** Offers waiting for this character on the board, oldest first. */
export function inbox(c: Character, board: PartyBoard): (Offer & { from: string })[] {
  const done = new Set(c.party.answered.map((a) => a.id));
  return board.offers.filter((o) => o.to === c.id && !done.has(o.id)).sort((a, b) => a.at.localeCompare(b.at));
}

export type NewOffer = Pick<Offer, "to" | "kind"> &
  Partial<Pick<Offer, "text" | "gp" | "amount">> & {
    itemId?: string;
    quantity?: number;
    /** The item's name from its pack, kept on it so a receiver without that pack still sees what it is. */
    itemName?: string;
  };

/**
 * Sends something to a party member. An item (some or all of a stack) or gold leaves the inventory now and
 * is held in the offer. Returns the character unchanged when there isn't that much to give.
 */
export function send(c: Character, o: NewOffer, now = new Date().toISOString()): Character {
  const base: Offer = { id: crypto.randomUUID(), to: o.to, at: now, kind: o.kind, text: o.text ?? "" };
  let { inventory, coins } = c;
  if (o.kind === "item") {
    const entry = inventory.find((e) => e.id === o.itemId);
    const quantity = Math.min(entry?.quantity ?? 0, Math.max(1, o.quantity ?? 1));
    if (!entry || quantity < 1) return c;
    base.item = { ...entry, name: entry.name || o.itemName || "", quantity, equipped: false, attuned: false, inside: undefined };
    inventory =
      quantity >= entry.quantity
        ? inventory.filter((e) => e.id !== entry.id).map((e) => (e.inside === entry.id ? { ...e, inside: undefined } : e))
        : inventory.map((e) => (e.id === entry.id ? { ...e, quantity: e.quantity - quantity } : e));
  } else if (o.kind === "gold") {
    const gp = Math.floor(o.gp ?? 0);
    if (gp < 1 || gp > coins.gp) return c;
    base.gp = gp;
    coins = { ...coins, gp: coins.gp - gp };
  } else if (o.kind === "heal") {
    const amount = Math.floor(o.amount ?? 0);
    if (amount < 1) return c;
    base.amount = amount;
  }
  return touch(c, { inventory, coins, party: { ...c.party, outbox: [...c.party.outbox, base] } });
}

/** Whether an offer can still be called back: anything but items and gold, whose answer may be on its way. */
export const canRecall = (o: Offer) => o.kind !== "item" && o.kind !== "gold";

export function recall(c: Character, offerId: string): Character {
  const o = c.party.outbox.find((x) => x.id === offerId);
  if (!o || !canRecall(o)) return c;
  return touch(c, { party: { ...c.party, outbox: c.party.outbox.filter((x) => x.id !== offerId) } });
}

/** Takes (or turns down) an offer from a party member: the item, gold, healing or inspiration arrives here. */
export function answer(c: Character, o: Offer, accepted: boolean, reg: ContentRegistry): Character {
  if (c.party.answered.some((a) => a.id === o.id)) return c;
  let next = c;
  if (accepted) {
    if (o.kind === "item" && o.item) next = { ...next, inventory: [...next.inventory, { ...o.item, id: crypto.randomUUID(), equipped: false, attuned: false, inside: undefined }] };
    if (o.kind === "gold" && o.gp) next = { ...next, coins: { ...next.coins, gp: next.coins.gp + o.gp } };
    if (o.kind === "heal" && o.amount) next = heal(next, o.amount, reg);
    if (o.kind === "inspiration") next = { ...next, play: { ...next.play, heroicInspiration: true } };
  }
  const answered = [...next.party.answered, { id: o.id, accepted }].slice(-1000);
  return touch(next, { party: { ...next.party, answered } });
}

/**
 * Settles what this character sent, from the answers on the board: answered offers go, and an item or gold
 * turned down comes back. Unchanged when there's nothing to settle.
 */
export function settle(c: Character, board: PartyBoard): Character {
  if (!c.party.outbox.length) return c;
  const answers = new Map(board.answered.map((a) => [`${a.by}|${a.id}`, a.accepted]));
  let inventory = c.inventory;
  let gp = c.coins.gp;
  const outbox = c.party.outbox.filter((o) => {
    const accepted = answers.get(`${o.to}|${o.id}`);
    if (accepted === undefined) return true;
    if (!accepted && o.item) inventory = [...inventory, { ...o.item, id: crypto.randomUUID() }];
    if (!accepted && o.gp) gp += o.gp;
    return false;
  });
  if (outbox.length === c.party.outbox.length) return c;
  return touch(c, { inventory, coins: { ...c.coins, gp }, party: { ...c.party, outbox } });
}
