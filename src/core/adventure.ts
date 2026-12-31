/**
 * Adventures: a campaign one GM prepared, saved in a pack for other GMs to start from. What travels is what was
 * prepared: the world, the story's scenes, fights, shops, secrets, rumours, tables, schemes and the calendar.
 *
 * Never in it: how the campaign is connected, its keys, session notes, what players asked for or agreed on, and
 * the party, except the heroes its GM chooses to hand out. Reading one takes only those same parts (`PREPARED`),
 * so a file made by hand can't bring a connection, a key or a party of its own into someone's campaign.
 *
 * Content of private packs (made on this device from the GM's own files) never travels: an entry that points at
 * one keeps the name the GM sees and lets go of the reference.
 */
import type { z } from "zod";
import { Campaign, CAMPAIGN_RECORD, newCampaign } from "./campaign";
import { Character, totalLevel } from "./character";
import { packsUsed } from "./exchange";
import { personalMark } from "./lending";
import type { FieldReveal } from "./lore";
import type { AdventureDef, EntityInput, Pack } from "./schema";
import { isNewer, NEWER } from "./versions";
import { t } from "../i18n";

export type Adventure = z.infer<typeof AdventureDef>;
type AdventureInput = Extract<EntityInput, { kind: "adventure" }>;

/** The parts of a campaign that are written ahead of playing it. Everything else stays with the GM who made it. */
const PREPARED = [
  "description",
  "rules",
  "lore",
  "roles",
  "handouts",
  "encounters",
  "tables",
  "shops",
  "worldCalendar",
  "tactics",
  "living",
  "prep",
  "rumours",
  "secrets",
  "scenes",
  "zero",
  "pinned",
] as const satisfies readonly (keyof Campaign)[];

/** A campaign with only what was prepared, as if nobody had played it yet. */
function prepared(c: Campaign): Campaign {
  const fresh = newCampaign(c.name, c.ruleset);
  const kept = Object.fromEntries(PREPARED.map((k) => [k, c[k]])) as Pick<Campaign, (typeof PREPARED)[number]>;
  return {
    ...fresh,
    ...kept,
    lore: { ...kept.lore, flags: kept.lore.flags.map((f) => ({ ...f, on: false })) },
    handouts: kept.handouts.map((h) => ({ ...h, status: "open" })),
    // Discounts were for someone; the shelves are full again.
    shops: kept.shops.map((s) => ({ ...s, deals: [] })),
    living: { ...kept.living, setbacks: [], weather: [] },
    rumours: kept.rumours.map((r) => ({ ...r, told: false })),
    secrets: kept.secrets.map((s) => ({ ...s, solved: false, clues: s.clues.map((x) => ({ ...x, state: "hidden" })) })),
    scenes: kept.scenes.map((s) => ({ ...s, done: false })),
    prep: { ...kept.prep, todo: kept.prep.todo.map((x) => ({ ...x, done: false })) },
    // What the players won't have at the table is theirs, not the adventure's.
    zero: { ...kept.zero, limits: [] },
  };
}

/** Takes characters who aren't here out of the world: what only they knew is hidden again, and their pins go. */
function withoutStrangers(c: Campaign, heroes: ReadonlySet<string>): Campaign {
  const known = <R extends FieldReveal>(r: R): R => {
    if (r.mode !== "characters") return r;
    const ids = r.ids.filter((id) => heroes.has(id));
    return (ids.length ? { ...r, ids } : { mode: "hidden" }) as R;
  };
  const all = <T extends { reveal: FieldReveal }>(list: T[]): T[] => list.map((x) => ({ ...x, reveal: known(x.reveal) }));
  return {
    ...c,
    lore: {
      ...c.lore,
      entries: c.lore.entries.map((e) => ({
        ...e,
        reveal: known(e.reveal),
        fields: all(e.fields),
        links: all(e.links),
        pins: all(e.pins.filter((p) => !p.characterId || heroes.has(p.characterId))),
        ...(e.map ? { map: { ...e.map, regions: all(e.map.regions), routes: all(e.map.routes), labels: all(e.map.labels) } } : {}),
      })),
    },
    handouts: c.handouts.map((h) => {
      const to = h.to.filter((id) => heroes.has(id));
      return { ...h, to, hidden: h.hidden || (h.to.length > 0 && !to.length) };
    }),
  };
}

const REF = /^([a-z0-9][a-z0-9-]*):[a-z0-9][a-z0-9-]*$/;

/** The same value without anything that points into these packs. Names stay: they're the GM's own words by then. */
function letGoOf<T>(value: T, packs: ReadonlySet<string>): T {
  const gone = (v: unknown) => typeof v === "string" && packs.has(REF.exec(v)?.[1] ?? "");
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.filter((x) => !gone(x)).map(walk);
    if (!v || typeof v !== "object") return v;
    return Object.fromEntries(
      Object.entries(v)
        .filter(([k, x]) => !gone(k) && !gone(x))
        .map(([k, x]) => [k, walk(x)]),
    );
  };
  return packs.size ? (walk(value) as T) : value;
}

/** What makes a character who they are. What happened to them, and what their player wrote while playing, isn't here. */
const HERO = [
  "v",
  "id",
  "name",
  "ruleset",
  "speciesRef",
  "speciesVariantId",
  "backgroundRef",
  "abilityScores",
  "abilityGen",
  "encumbrance",
  "xp",
  "sys",
  "companions",
  "levelLog",
  "classes",
  "hp",
  "skills",
  "languages",
  "masteries",
  "feats",
  "spells",
  "optionalFeatures",
  "equipment",
  "inventory",
  "custom",
  "coins",
  "startingEquipment",
  "appearance",
  "accent",
  "createdAt",
  "updatedAt",
] as const satisfies readonly (keyof Character)[];

/** The hero as someone new would pick them up: whole and rested, with nothing of who played them. */
export function handedOut(ch: Character): Character {
  const { backstory, personality, goals, sections, alignment, backgroundPlace } = ch.story;
  return Character.parse({
    ...Object.fromEntries(HERO.flatMap((k) => (ch[k] === undefined ? [] : [[k, ch[k]]]))),
    sys: { ...ch.sys, tracks: {}, goals: [] },
    custom: { ...ch.custom, notes: "" },
    story: { backstory, personality, goals, sections, alignment, ...(backgroundPlace ? { backgroundPlace } : {}) },
  });
}

export interface AdventureText {
  id: string;
  name: string;
  description: string;
  levels?: { min: number; max: number };
  players?: { min: number; max: number };
  sessions?: number;
  language?: string;
}

/** Packs an adventure can't take with it, as they are on this device. */
export interface PackInfo {
  id: string;
  private: boolean;
}

/** The heroes who can be handed out: finished enough to play, and made only with packs others can have. */
export function canHandOut(ch: Character, packs: PackInfo[]): boolean {
  const own = new Set(packs.filter((p) => p.private).map((p) => p.id));
  const begun = totalLevel(ch) > 0 || ch.sys.picks.length > 0 || Object.keys(ch.sys.stats).length > 0;
  return begun && ![...packsUsed(ch)].some((id) => own.has(id));
}

/** An adventure made from a campaign. `heroes`: ids of the party's characters to hand out with it. */
export function makeAdventure(c: Campaign, text: AdventureText, packs: PackInfo[], heroes: readonly string[] = []): AdventureInput {
  const own = new Set(packs.filter((p) => p.private).map((p) => p.id));
  const party = c.party.filter((p) => heroes.includes(p.id) && canHandOut(p, packs)).map(handedOut);
  const ids = new Set(party.map((p) => p.id));
  const base = prepared(c);
  const rules = {
    ...base.rules,
    allowedPacks: base.rules.allowedPacks.filter((id) => !own.has(id)),
    packNames: Object.fromEntries(Object.entries(base.rules.packNames).filter(([id]) => !own.has(id))),
  };
  // How a foe of a private pack fights was suggested by its stat block: the whole card stays home.
  const tactics = base.tactics.filter((x) => !own.has(REF.exec(x.key)?.[1] ?? ""));
  const { id: _i, createdAt: _a, updatedAt: _u, readableFrom: _r, role: _o, ...kept } = letGoOf(withoutStrangers({ ...base, rules, tactics }, ids), own);
  const campaign = Object.fromEntries(Object.entries({ ...kept, party }).filter(([k]) => ["v", "name", "ruleset", "party", ...PREPARED].includes(k)));
  return { kind: "adventure", tags: [], ...text, campaign };
}

/** The packs an adventure needs beyond itself: those its fights, shops and heroes point at. */
export function packsNeeded(a: Pick<AdventureInput, "campaign">): string[] {
  const out = new Set<string>();
  const walk = (v: unknown): void => {
    if (typeof v === "string") {
      const id = REF.exec(v)?.[1];
      if (id) out.add(id);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object")
      for (const [k, x] of Object.entries(v)) {
        walk(k);
        walk(x);
      }
  };
  walk(a.campaign);
  return [...out].sort();
}

/** The campaign inside an adventure, without what an adventure may not bring. */
function campaignIn(a: Pick<Adventure, "campaign" | "name">, ruleset: string): { campaign?: Campaign; problem?: string } {
  if (isNewer(CAMPAIGN_RECORD, a.campaign)) return { problem: t(NEWER) };
  const now = new Date().toISOString();
  const raw = Object.fromEntries(["v", "party", ...PREPARED].flatMap((k) => (a.campaign[k] === undefined ? [] : [[k, a.campaign[k]]])));
  const r = Campaign.safeParse({ ...raw, id: "adventure", name: a.name.slice(0, 200), ruleset, createdAt: now, updatedAt: now });
  if (!r.success) return { problem: t("its campaign can't be read ({where})", { where: r.error.issues[0]?.path.join(".") || "?" }) };
  return { campaign: r.data };
}

/** What's wrong with an adventure, in plain words; nothing when it can be started. */
export function checkAdventure(a: Adventure, ruleset: string): string[] {
  const { campaign, problem } = campaignIn(a, ruleset);
  if (!campaign) return [problem!];
  if (campaign.party.some((p) => p.ruleset !== ruleset)) return [t("its heroes were made with other rules")];
  return [];
}

/** What an adventure holds, for whoever is choosing one. */
export function adventureContents(a: Adventure, ruleset: string) {
  const c = campaignIn(a, ruleset).campaign;
  return c && { heroes: c.party.map((p) => p.name), scenes: c.scenes.length, places: c.lore.entries.length, fights: c.encounters.length };
}

/** A new campaign from an adventure, of whoever starts it: its own ids, so it can be started as often as they like. */
export function startAdventure(a: Adventure, ruleset: string, opts: { name?: string; heroes?: boolean } = {}): Campaign {
  const { campaign, problem } = campaignIn(a, ruleset);
  if (!campaign) throw new Error(problem);
  const fresh = newCampaign(opts.name?.trim() || a.name.slice(0, 200), ruleset);
  const heroes = opts.heroes === false ? [] : campaign.party.map(handedOut);
  const ids = new Map(heroes.map((h) => [h.id, crypto.randomUUID()]));
  const mine = withoutStrangers(prepared(campaign), new Set(ids.keys()));
  // Every place that names a hero follows them to their new id.
  const follow = (v: unknown): unknown => {
    if (typeof v === "string") return ids.get(v) ?? v;
    if (Array.isArray(v)) return v.map(follow);
    if (!v || typeof v !== "object") return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [ids.get(k) ?? k, follow(x)]));
  };
  const now = fresh.createdAt;
  const party = heroes.map((h) => ({ ...(follow(h) as Character), campaignId: fresh.id, createdAt: now, updatedAt: now }));
  const readyHeroes = Object.fromEntries(party.map((h) => [h.id, personalMark(h)]));
  return { ...(follow(mine) as Campaign), id: fresh.id, name: fresh.name, createdAt: now, updatedAt: now, party, readyHeroes };
}

/** An adventure in a pack the GM has. */
export interface FoundAdventure {
  /** `pack:id` */
  ref: string;
  adventure: Adventure;
  ruleset: string;
  author: string;
  /** Names of the packs it needs that aren't here or are turned off. */
  missing: string[];
}

export function findAdventures(packs: { pack: Pack; enabled: boolean }[]): FoundAdventure[] {
  const on = new Set(packs.filter((p) => p.enabled).map((p) => p.pack.manifest.id));
  const names = new Map(packs.map((p) => [p.pack.manifest.id, p.pack.manifest.name]));
  return packs
    .filter((p) => p.enabled)
    .flatMap(({ pack: { manifest: m, content } }) =>
      content.flatMap((e) =>
        e.kind === "adventure"
          ? [
              {
                ref: `${m.id}:${e.id}`,
                adventure: e,
                ruleset: m.ruleset,
                author: m.authors.join(", "),
                missing: Object.keys(m.dependencies)
                  .filter((id) => !on.has(id))
                  .map((id) => names.get(id) ?? id),
              },
            ]
          : [],
      ),
    )
    .sort((a, b) => a.adventure.name.localeCompare(b.adventure.name));
}
