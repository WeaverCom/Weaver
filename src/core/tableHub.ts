/**
 * Tonight's table: the campaign's sync (core/campaignSync.ts) between devices connected to each other.
 *
 * The GM's device is the shared storage while the table is open: players send it their characters, and it sends them the
 * campaign, each time either changes. The rules of the sync stay the same (records are signed, the GM pins who each
 * character first came from, locks hold), so nothing here decides who may change what. What's new is only that a change
 * arrives at once, and that a player without a character can take a hero the GM has ready.
 */
import type { Campaign, CampaignLink } from "./campaign";
import type { CampaignTransport } from "./campaignSync";
import { Character, totalLevel } from "./character";
import { isSafeImageUrl } from "./packSecurity";
import type { ContentRegistry } from "./registry";
import type { Message, Wire } from "./tableWire";

/** Longer than any real record: what's over it is ignored. */
const ID = /^[\w:.-]{1,200}$/;
/** Characters one device may bring. */
const MOST_EACH = 30;

export interface Guest {
  /** Their device's identity key: the same tomorrow, so coming back isn't a second guest. */
  player: string;
  name: string;
}

/** A hero nobody plays yet, as a player choosing one sees them. */
export interface HeroCard {
  id: string;
  name: string;
  about: string;
  portrait?: string;
}

/** Party members nobody's device has sent yet. */
export const freeHeroes = (c: Pick<Campaign, "party" | "keys">): Character[] => c.party.filter((p) => !c.keys[p.id]);

export function heroCard(ch: Character, registry: ContentRegistry): HeroCard {
  const called = (r?: string) => (r ? registry.get(r)?.name : undefined);
  const classes = ch.classes.map((k) => called(k.classRef)).filter(Boolean);
  const portrait = ch.appearance.portrait;
  return { id: ch.id, name: ch.name, about: [called(ch.speciesRef), classes.join(" / "), totalLevel(ch) || ""].filter(Boolean).join(" "), ...(portrait ? { portrait } : {}) };
}

/** What a player's device hears as it sits down. */
export interface Welcome {
  link: CampaignLink;
  handover?: Campaign["handover"];
}

export interface HubEvents {
  /** Something arrived: time for a round of sync. */
  onNews: () => void;
  /** Who's here changed. */
  onGuests: (guests: Guest[]) => void;
  /** A player wants this hero: hand them over (the whole character), or nothing when they're taken. */
  onTake: (hero: string, guest: Guest) => Promise<Character | undefined>;
}

/** The GM's side. */
export class TableHub implements CampaignTransport {
  readonly live = true;
  private readonly seats = new Map<string, { guest: Guest; wire: Wire; brought: Set<string> }>();
  private readonly characters = new Map<string, { text: string; stamp: string }>();
  private campaign?: string;
  private heroes: HeroCard[] = [];
  private clock = 0;
  /** Party members to go over again, in case this device saved something of its own over what they last sent. */
  again?: ReadonlySet<string>;

  constructor(
    private welcome: Welcome,
    private readonly on: HubEvents,
  ) {}

  get guests(): Guest[] {
    return [...this.seats.values()].map((s) => s.guest);
  }

  /** A device whose codes and signature were checked (core/tableWire.ts `shake`) sits down. */
  seat(wire: Wire, guest: Guest) {
    const before = this.seats.get(guest.player);
    const seat = { guest, wire, brought: before?.brought ?? new Set<string>() };
    this.seats.set(guest.player, seat);
    before?.wire.close();
    wire.onClose(() => {
      if (this.seats.get(guest.player) !== seat) return;
      this.seats.delete(guest.player);
      this.on.onGuests(this.guests);
    });
    wire.onMessage((m) => this.hear(m, seat));
    wire.send({ t: "welcome", ...this.welcome });
    wire.send({ t: "heroes", heroes: this.heroes }, "heroes");
    if (this.campaign) wire.send({ t: "campaign", text: this.campaign }, "campaign");
    this.on.onGuests(this.guests);
  }

  private hear(m: Message, seat: { guest: Guest; wire: Wire; brought: Set<string> }) {
    if (m.t === "character") {
      const { id, text, n } = m;
      if (typeof id !== "string" || !ID.test(id) || typeof text !== "string") return;
      seat.brought.add(id);
      if (seat.brought.size > MOST_EACH) return seat.wire.close();
      this.clock++;
      this.characters.set(id, { text, stamp: String(this.clock).padStart(12, "0") });
      seat.wire.send({ t: "got", n });
      this.on.onNews();
    } else if (m.t === "take" && typeof m.hero === "string") {
      const { hero } = m;
      void this.on.onTake(hero, seat.guest).then((ch) => seat.wire.send(ch ? { t: "hero", character: ch } : { t: "taken", hero }));
    }
  }

  showHeroes(heroes: HeroCard[]) {
    if (JSON.stringify(heroes) === JSON.stringify(this.heroes)) return;
    this.heroes = heroes;
    for (const { wire } of this.seats.values()) wire.send({ t: "heroes", heroes }, "heroes");
  }

  /** The campaign's connection changed (its party got linked online, say): everyone hears of it. */
  setWelcome(w: Welcome) {
    if (JSON.stringify(w) === JSON.stringify(this.welcome)) return;
    this.welcome = w;
    for (const { wire } of this.seats.values()) wire.send({ t: "welcome", ...w }, "welcome");
  }

  remove(player: string) {
    this.seats.get(player)?.wire.send({ t: "bye" });
    const wire = this.seats.get(player)?.wire;
    setTimeout(() => wire?.close(), 300);
  }

  close() {
    for (const p of [...this.seats.keys()]) this.remove(p);
  }

  readCampaign = async () => this.campaign;
  async writeCampaign(text: string) {
    this.campaign = text;
    for (const { wire } of this.seats.values()) wire.send({ t: "campaign", text }, "campaign");
  }
  listCharacters = async (since?: string) => [...this.characters].filter(([id, c]) => !since || c.stamp > since || this.again?.has(id)).map(([id, c]) => ({ id, ...c }));
  writeCharacter = async () => undefined;
  async removeCharacter(id: string) {
    this.characters.delete(id);
  }
}

/** This device isn't at the table (any more). */
export class AwayError extends Error {}

/** A player's side. */
export class TableSeat implements CampaignTransport {
  readonly live = true;
  private campaign?: string;
  private n = 0;
  private wanted?: string;
  private readonly waiting = new Map<number, () => void>();

  constructor(
    private readonly wire: Wire,
    on: {
      onWelcome: (w: Welcome) => void;
      onNews: () => void;
      onHeroes: (h: HeroCard[]) => void;
      onHero: (ch: Character) => void;
      onTaken: () => void;
      /** `asked`: the GM closed the table or took this device off it; otherwise the connection was lost. */
      onEnd: (asked: boolean) => void;
    },
  ) {
    let asked = false;
    wire.onMessage((m) => {
      if (m.t === "welcome") on.onWelcome({ link: m.link as CampaignLink, handover: m.handover as Welcome["handover"] });
      else if (m.t === "campaign" && typeof m.text === "string") {
        this.campaign = m.text;
        on.onNews();
      } else if (m.t === "got") {
        this.waiting.get(Number(m.n))?.();
        this.waiting.delete(Number(m.n));
      } else if (m.t === "heroes" && Array.isArray(m.heroes)) {
        on.onHeroes(
          m.heroes.flatMap((h: HeroCard) =>
            typeof h?.id === "string" && typeof h.name === "string"
              ? [
                  {
                    id: h.id,
                    name: h.name.slice(0, 200),
                    about: String(h.about ?? "").slice(0, 200),
                    ...(typeof h.portrait === "string" && isSafeImageUrl(h.portrait) ? { portrait: h.portrait } : {}),
                  },
                ]
              : [],
          ),
        );
      } else if (m.t === "hero") {
        const ch = Character.safeParse(m.character);
        // Only the one that was asked for.
        const wanted = this.wanted;
        this.wanted = undefined;
        if (ch.success && ch.data.id === wanted) on.onHero(ch.data);
        else if (wanted) on.onTaken();
      } else if (m.t === "taken") on.onTaken();
      else if (m.t === "bye") {
        asked = true;
        wire.close();
      }
    });
    wire.onClose(() => {
      for (const done of this.waiting.values()) done();
      on.onEnd(asked);
    });
  }

  take = (hero: string) => {
    this.wanted = hero;
    this.wire.send({ t: "take", hero });
  };
  leave = () => this.wire.close();

  readCampaign = async () => this.campaign;
  writeCampaign = async () => undefined;
  listCharacters = async () => [];
  async writeCharacter(id: string, text: string) {
    if (!this.wire.open) throw new AwayError();
    const n = ++this.n;
    await new Promise<void>((done) => {
      this.waiting.set(n, done);
      this.wire.send({ t: "character", id, text, n });
    });
    // Lost on the way: it goes again when they're back at the table.
    if (!this.wire.open) throw new AwayError();
  }
  removeCharacter = async () => undefined;
}
