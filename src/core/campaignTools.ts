/**
 * What the GM runs at the table, beyond rules and notes: loot and gifts, an initiative tracker, and a
 * check of each character. Everything here is plain data on the Campaign (or the character), so it
 * travels like the rest of the campaign does.
 */
import { joinWaves } from "./fightEvents";
import { LEGENDARY } from "./foeUses";
import { allPendingChoices } from "./choices";
import { totalLevel, type Character } from "./character";
import { touch, turnOrder, type Campaign, type Combat, type Combatant, type Encounter, type EncounterMember, type Gift, type StashItem } from "./campaign";
import { findSystem, systemProblems } from "./system";
import { itemByName } from "./equipment";
import { customItemKey, customItems, mixedEntries, mixStatus, ruledOutChoices } from "./mixing";
import { levelKey } from "./progress";
import { nameFromRef, type ContentRegistry } from "./registry";
import { t } from "../i18n";

// ---------- loot ----------

export function addStashItem(c: Campaign, item: Omit<StashItem, "id">): Campaign {
  const existing = c.stash.items.find((x) => x.name.toLowerCase() === item.name.toLowerCase() && x.ref === item.ref);
  const items = existing ? c.stash.items.map((x) => (x === existing ? { ...x, quantity: x.quantity + item.quantity } : x)) : [...c.stash.items, { ...item, id: crypto.randomUUID() }];
  return touch({ ...c, stash: { ...c.stash, items } });
}

export const removeStashItem = (c: Campaign, id: string): Campaign => touch({ ...c, stash: { ...c.stash, items: c.stash.items.filter((x) => x.id !== id) } });

export const setStashGold = (c: Campaign, gp: number): Campaign => touch({ ...c, stash: { ...c.stash, gp: Math.max(0, Math.round(gp)) } });

/** Hands some of a stash item to a character: it leaves the stash and lands in their inventory the next time their sheet is open. */
export function giveItem(c: Campaign, itemId: string, characterId: string, quantity = 1): Campaign {
  const item = c.stash.items.find((x) => x.id === itemId);
  if (!item) return c;
  const q = Math.max(1, Math.min(quantity, item.quantity));
  const gift: Gift = { id: crypto.randomUUID(), name: item.name, quantity: q, notes: item.notes, ...(item.ref ? { ref: item.ref } : {}), characterId, gp: 0, at: new Date().toISOString() };
  const items = c.stash.items.flatMap((x) => (x.id !== itemId ? [x] : x.quantity > q ? [{ ...x, quantity: x.quantity - q }] : []));
  return touch({ ...c, stash: { ...c.stash, items }, gifts: [...c.gifts, gift] });
}

/** Hands gold from the stash to a character. */
export function giveGold(c: Campaign, characterId: string, gp: number): Campaign {
  const n = Math.max(0, Math.min(Math.round(gp), c.stash.gp));
  if (!n) return c;
  const gift: Gift = { id: crypto.randomUUID(), name: "Gold", quantity: 1, notes: "", characterId, gp: n, at: new Date().toISOString() };
  return touch({ ...c, stash: { ...c.stash, gp: c.stash.gp - n }, gifts: [...c.gifts, gift] });
}

/** Shares the party's gold out evenly among `ids`; what doesn't divide stays in the stash. */
export function splitGold(c: Campaign, ids: string[]): Campaign {
  const each = ids.length ? Math.floor(c.stash.gp / ids.length) : 0;
  return each ? ids.reduce((next, id) => giveGold(next, id, each), c) : c;
}

export const unclaimedGifts = (c: Pick<Campaign, "gifts">, ch: Character): Gift[] => c.gifts.filter((g) => g.characterId === ch.id && !ch.claimedGifts.includes(g.id));

/** A gift reaches the character: the item joins the inventory, the gold the purse, and it's marked as received. */
export function claimGift(ch: Character, gift: Gift, reg: ContentRegistry): Character {
  if (ch.claimedGifts.includes(gift.id)) return ch;
  const def = gift.ref ? reg.getKind(gift.ref, "item") : gift.gp ? undefined : itemByName(gift.name, reg);
  const inventory = gift.gp
    ? ch.inventory
    : [
        ...ch.inventory,
        {
          id: crypto.randomUUID(),
          ...(def ? { ref: def.ref } : {}),
          name: def && def.name.toLowerCase() === gift.name.toLowerCase() ? "" : gift.name,
          quantity: gift.quantity,
          equipped: false,
          attuned: false,
          notes: gift.notes,
          modifiers: [],
        },
      ];
  return { ...ch, inventory, coins: { ...ch.coins, gp: ch.coins.gp + gift.gp }, claimedGifts: [...ch.claimedGifts, gift.id], updatedAt: new Date().toISOString() };
}

/**
 * Takes every gift waiting for the character: what the GM hands out is the character's straight away, no
 * accepting needed. Returns the inventory entries that arrived, so the interface can point them out.
 */
export function claimGifts(c: Pick<Campaign, "gifts">, ch: Character, reg: ContentRegistry): { character: Character; itemIds: string[]; gifts: Gift[] } {
  const gifts = unclaimedGifts(c, ch);
  let out = ch;
  for (const g of gifts) out = claimGift(out, g, reg);
  const before = new Set(ch.inventory.map((e) => e.id));
  return { character: out, itemIds: out.inventory.filter((e) => !before.has(e.id)).map((e) => e.id), gifts };
}

// ---------- initiative ----------

export { turnOrder };

const withCombat = (c: Campaign, combat: Combat): Campaign => touch({ ...c, combat });

/** What a fight being set up already has, kept when it starts: what it has in store, its map, and what was settled before. */
const pending = (combat: Combat | undefined): Pick<Combat, "events" | "waves" | "mapId" | "answers"> => ({
  ...(combat?.events ? { events: combat.events } : {}),
  ...(combat?.waves ? { waves: combat.waves } : {}),
  ...(combat?.mapId ? { mapId: combat.mapId } : {}),
  ...(combat?.answers ? { answers: combat.answers } : {}),
});

export const startCombat = (c: Campaign, combatants: Combatant[] = c.combat?.combatants ?? []): Campaign =>
  withCombat(c, joinWaves({ ...pending(c.combat), active: true, round: 1, turn: 0, combatants }));
export function endCombat(c: Campaign): Campaign {
  if (!c.combat) return c;
  // What players still had on the map or waiting is over with it: it mustn't come back in the next fight.
  const over = c.party.flatMap((p) => [...(p.battle.area ? [p.battle.area.id] : []), ...p.battle.hits.map((h) => h.id)]).map((id) => ({ id, taken: false }));
  const answers = over.length ? [...(c.combat.answers ?? []), ...over].slice(-200) : c.combat.answers;
  return withCombat(c, { ...c.combat, active: false, round: 0, turn: 0, events: undefined, waves: undefined, answers });
}

/** After a fight: the foes go, the party stays, ready for the next one. */
export const clearFoes = (c: Campaign): Campaign =>
  c.combat
    ? withCombat(c, { ...c.combat, combatants: c.combat.combatants.filter((x) => x.characterId).map(({ initiative: _, joined: __, ...x }) => ({ ...x, conditions: [], conditionEnds: {} })) })
    : c;

export function addCombatant(c: Campaign, x: Omit<Combatant, "id" | "conditions" | "conditionEnds" | "notes"> & Partial<Pick<Combatant, "conditions" | "conditionEnds" | "notes">>): Campaign {
  const combat: Combat = c.combat ?? { active: false, round: 0, turn: 0, combatants: [] };
  return withCombat(c, { ...combat, combatants: [...combat.combatants, { conditions: [], conditionEnds: {}, notes: "", ...x, id: crypto.randomUUID() }] });
}

export function updateCombatant(c: Campaign, id: string, patch: Partial<Combatant>): Campaign {
  if (!c.combat) return c;
  return withCombat(c, { ...c.combat, combatants: c.combat.combatants.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
}

export function removeCombatant(c: Campaign, id: string): Campaign {
  if (!c.combat) return c;
  const order = turnOrder(c.combat);
  const gone = order.findIndex((x) => x.id === id);
  const turn = gone >= 0 && gone < c.combat.turn ? c.combat.turn - 1 : c.combat.turn;
  const combatants = c.combat.combatants.filter((x) => x.id !== id);
  return withCombat(c, { ...c.combat, combatants, turn: Math.min(turn, Math.max(0, combatants.length - 1)) });
}

/** Passes the turn; after the last one a new round begins. */
export function nextTurn(c: Campaign): Campaign {
  const combat = c.combat;
  if (!combat?.active || combat.combatants.length === 0) return c;
  const next = combat.turn + 1;
  if (next < combat.combatants.length) return withCombat(c, freshTurn({ ...combat, turn: next }));
  const round = combat.round + 1;
  // Conditions with a set length wear off as their last round ends.
  return withCombat(c, freshTurn(joinWaves({ ...combat, turn: 0, round, combatants: combat.combatants.map((x) => dropExpired(x, round)) })));
}

/** Whoever's turn begins gets its legendary actions back. */
function freshTurn(combat: Combat): Combat {
  const now = turnOrder(combat)[combat.turn];
  if (!now?.used?.[LEGENDARY]) return combat;
  return { ...combat, combatants: combat.combatants.map((x) => (x.id === now.id ? { ...x, used: { ...x.used, [LEGENDARY]: 0 } } : x)) };
}

function dropExpired(x: Combatant, round: number): Combatant {
  const expired = Object.entries(x.conditionEnds)
    .filter(([, end]) => end <= round)
    .map(([name]) => name);
  if (!expired.length) return x;
  return { ...x, conditions: x.conditions.filter((n) => !expired.includes(n)), conditionEnds: Object.fromEntries(Object.entries(x.conditionEnds).filter(([n]) => !expired.includes(n))) };
}

/** Puts a condition on a combatant, for `rounds` rounds counting this one (none = until removed). */
export function addCondition(c: Campaign, id: string, name: string, rounds?: number): Campaign {
  const x = c.combat?.combatants.find((m) => m.id === id);
  if (!x || !c.combat) return c;
  const conditions = x.conditions.includes(name) ? x.conditions : [...x.conditions, name];
  const ends = { ...x.conditionEnds };
  if (rounds && rounds > 0) ends[name] = Math.max(1, c.combat.round) + rounds;
  else delete ends[name];
  return updateCombatant(c, id, { conditions, conditionEnds: ends });
}

/** Sets a combatant's conditions from text edits, forgetting lengths of those removed. */
export function setConditions(c: Campaign, id: string, names: string[]): Campaign {
  const x = c.combat?.combatants.find((m) => m.id === id);
  if (!x) return c;
  return updateCombatant(c, id, { conditions: names, conditionEnds: Object.fromEntries(Object.entries(x.conditionEnds).filter(([n]) => names.includes(n))) });
}

/** Pins (or unpins) a compendium entry above the tracker. */
export function togglePinned(c: Campaign, ref: string): Campaign {
  return touch({ ...c, pinned: c.pinned.includes(ref) ? c.pinned.filter((r) => r !== ref) : [...c.pinned, ref].slice(-24) });
}

/**
 * Rolls initiative for everyone who hasn't: foes with the same stat block share one roll, as the rules have it.
 * `skip` leaves out those who roll their own.
 */
export function rollInitiative(c: Campaign, rollFor: (x: Combatant) => number, skip: (x: Combatant) => boolean = () => false): Campaign {
  if (!c.combat) return c;
  const groups = new Map<string, number>();
  for (const x of c.combat.combatants) if (x.creatureRef && !x.entryId && x.initiative !== undefined && !groups.has(x.creatureRef)) groups.set(x.creatureRef, x.initiative);
  return withCombat(c, {
    ...c.combat,
    combatants: c.combat.combatants.map((x) => {
      if (x.initiative !== undefined || skip(x)) return x;
      const key = x.entryId || x.characterId ? undefined : x.creatureRef;
      const initiative = (key ? groups.get(key) : undefined) ?? rollFor(x);
      if (key) groups.set(key, initiative);
      return { ...x, initiative };
    }),
  });
}

/** Hurts (or heals, when negative) a combatant that tracks hit points. */
export function hurtCombatant(c: Campaign, id: string, amount: number): Campaign {
  const x = c.combat?.combatants.find((m) => m.id === id);
  if (!x || x.hp === undefined) return c;
  return updateCombatant(c, id, { hp: Math.max(0, Math.min(x.hpMax ?? x.hp, x.hp - amount)) });
}

// ---------- prepared fights ----------

type NewCombatant = Omit<Combatant, "id" | "conditions" | "conditionEnds" | "notes"> & Partial<Pick<Combatant, "notes">>;

export function newEncounter(c: Campaign, name: string): { campaign: Campaign; id: string } {
  const e: Encounter = { id: crypto.randomUUID(), name, notes: "", members: [], events: [], party: true };
  return { campaign: touch({ ...c, encounters: [...c.encounters, e] }), id: e.id };
}

export function updateEncounter(c: Campaign, id: string, patch: Partial<Omit<Encounter, "id">>): Campaign {
  return touch({ ...c, encounters: c.encounters.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
}

export const removeEncounter = (c: Campaign, id: string): Campaign => touch({ ...c, encounters: c.encounters.filter((e) => e.id !== id) });

/** Adds a foe to a prepared fight; the same stat block or name again just counts one more. */
export function addEncounterMember(c: Campaign, id: string, m: Omit<EncounterMember, "id" | "count" | "notes"> & Partial<Pick<EncounterMember, "count" | "notes">>): Campaign {
  const enc = c.encounters.find((e) => e.id === id);
  if (!enc) return c;
  const same = enc.members.find((x) => x.name === m.name && x.creatureRef === m.creatureRef && x.entryId === m.entryId && x.joins === m.joins);
  const count = m.count ?? 1;
  const members = same
    ? enc.members.map((x) => (x === same ? { ...x, count: Math.min(50, x.count + count) } : x))
    : [...enc.members, { notes: "", ...m, count: Math.min(50, count), id: crypto.randomUUID() }];
  return updateEncounter(c, id, { members });
}

/** The combatants a prepared fight brings: each foe `count` times, numbered when there's more than one. */
export function encounterCombatants(enc: Pick<Encounter, "members">): NewCombatant[] {
  return enc.members.flatMap((m) =>
    Array.from({ length: m.count }, (_, i) => ({
      name: m.count > 1 ? `${m.name} ${i + 1}` : m.name,
      ...(m.creatureRef ? { creatureRef: m.creatureRef } : {}),
      ...(m.entryId ? { entryId: m.entryId } : {}),
      ...(m.hpMax !== undefined ? { hp: m.hpMax, hpMax: m.hpMax } : {}),
      ...(m.ac !== undefined ? { ac: m.ac } : {}),
      ...(m.notes ? { notes: m.notes } : {}),
    })),
  );
}

/**
 * Puts a prepared fight in the tracker. With no fight going on it replaces the tracker's list (the party
 * joins when the fight says so; `party` are their combatants); during a fight its foes join as reinforcements.
 * Nobody rolls: initiative stays empty until the GM rolls or types it.
 */
export function loadEncounter(c: Campaign, id: string, party: NewCombatant[]): Campaign {
  const enc = c.encounters.find((e) => e.id === id);
  if (!enc) return c;
  const foes = encounterCombatants({ members: enc.members.filter((m) => !m.joins) });
  // During a fight, its rounds are counted from this one.
  const shift = c.combat?.active ? Math.max(0, c.combat.round - 1) : 0;
  const waves = enc.members
    .filter((m) => m.joins)
    .map((m) => ({ round: m.joins! + shift, foes: encounterCombatants({ members: [m] }).map((x): Combatant => ({ conditions: [], conditionEnds: {}, notes: "", ...x, id: crypto.randomUUID() })) }));
  const events = enc.events.map((e) => ({ ...e, id: crypto.randomUUID(), round: e.round + shift }));
  if (c.combat?.active)
    return foes.reduce<Campaign>((next, x) => addCombatant(next, x), { ...c, combat: { ...c.combat, events: [...(c.combat.events ?? []), ...events], waves: [...(c.combat.waves ?? []), ...waves] } });
  const empty: Campaign = { ...c, combat: { ...pending(c.combat), active: false, round: 0, turn: 0, combatants: [], events, waves } };
  return [...(enc.party ? party : []), ...foes].reduce((next, x) => addCombatant(next, x), empty);
}

/** Saves the tracker's foes (not the party) as a prepared fight, grouping copies of the same stat block. */
export function encounterFromCombat(c: Campaign, name: string): { campaign: Campaign; id: string } {
  const made = newEncounter(c, name);
  let next = made.campaign;
  const foes = [...(c.combat?.combatants ?? []).map((x) => ({ x, joins: undefined })), ...(c.combat?.waves ?? []).flatMap((w) => w.foes.map((x) => ({ x, joins: Math.max(2, w.round) })))];
  for (const { x, joins } of foes) {
    if (x.characterId) continue;
    const base = x.creatureRef ? x.name.replace(/\s+\d+$/, "") : x.name;
    next = addEncounterMember(next, made.id, {
      name: base,
      ...(x.creatureRef ? { creatureRef: x.creatureRef } : {}),
      ...(x.hpMax !== undefined ? { hpMax: x.hpMax } : {}),
      ...(x.ac !== undefined ? { ac: x.ac } : {}),
      ...(joins ? { joins } : {}),
    });
  }
  if (c.combat?.events?.length) next = updateEncounter(next, made.id, { events: c.combat.events });
  return { campaign: next, id: made.id };
}

// ---------- maps at the table ----------

/** Shows a map to the players (or stops, with undefined). */
export const showMap = (c: Campaign, entryId: string | undefined): Campaign => touch({ ...c, showing: entryId ? { entryId, since: new Date().toISOString() } : undefined });

/** Sets the map the fight happens on. */
export function setBattleMap(c: Campaign, mapId: string | undefined): Campaign {
  const combat: Combat = c.combat ?? { active: false, round: 0, turn: 0, combatants: [] };
  return withCombat(c, { ...combat, mapId });
}

/** Moves a fighter's token (or takes it off the map, with undefined). */
export const moveToken = (c: Campaign, id: string, pos: { x: number; y: number } | undefined): Campaign => updateCombatant(c, id, { pos });

/** Puts fighters without a place in two lines facing each other across the middle: party on the left, foes on the right. */
export function placeTokens(c: Campaign): Campaign {
  if (!c.combat) return c;
  const unplaced = c.combat.combatants.filter((x) => !x.pos);
  const party = unplaced.filter((x) => x.characterId);
  const foes = unplaced.filter((x) => !x.characterId);
  const step = (n: number) => Math.min(6, 60 / Math.max(1, n));
  const y = (i: number, n: number) => 50 + (i - (n - 1) / 2) * step(n);
  let next = c;
  party.forEach((x, i) => {
    next = moveToken(next, x.id, { x: 40, y: y(i, party.length) });
  });
  foes.forEach((x, i) => {
    next = moveToken(next, x.id, { x: 60, y: y(i, foes.length) });
  });
  return next;
}

/** Whose turn it is, for the banner players see. */
export const currentCombatant = (combat: Combat | undefined): Combatant | undefined => (combat?.active ? turnOrder(combat)[combat.turn] : undefined);

// ---------- character check ----------

export interface CharacterIssue {
  severity: "todo" | "warn";
  text: string;
}

/** The classes, species and background a character uses from packs that aren't here: its numbers can't be worked out. */
export function missingEntries(ch: Character, reg: ContentRegistry): string[] {
  const refs = [...ch.classes.flatMap((cl) => [cl.classRef, cl.subclassRef]), ch.speciesRef, ch.backgroundRef];
  return [...new Set(refs.filter((r): r is string => !!r && !reg.get(r)))];
}

/** What looks unfinished or off about a party member, for the GM. */
export function characterIssues(ch: Character, reg: ContentRegistry, campaign: Campaign): CharacterIssue[] {
  const out: CharacterIssue[] = [];
  // A character of a homebrew system is complete when the system's own choices are settled.
  const system = findSystem(reg, ch.ruleset);
  if (system) return systemProblems(ch, system, reg).map((text) => ({ severity: "todo" as const, text }));
  const level = totalLevel(ch);
  if (level === 0) return [{ severity: "todo", text: t("Not started: no class level yet.") }];
  const missing = missingEntries(ch, reg);
  if (missing.length) out.push({ severity: "todo", text: t("Uses content from a pack you don't have: {names}.", { names: missing.map(nameFromRef).join(", ") }) });
  for (const p of allPendingChoices(ch, reg)) out.push({ severity: "todo", text: p.label });
  if (level < campaign.rules.startingLevel) out.push({ severity: "warn", text: t("Level {n} is below the campaign's starting level {start}.", { n: level, start: campaign.rules.startingLevel }) });
  for (const m of mixedEntries(ch, reg)) {
    const st = mixStatus(campaign.mixes, ch.id, m.ref);
    if (st !== "approved")
      out.push({
        severity: st === "declined" ? "todo" : "warn",
        text: t("{name} is from another rules edition ({status})", { name: m.name, status: st === "declined" ? t("declined") : t("waiting for you") }),
      });
  }
  for (const p of ruledOutChoices(ch, reg, campaign)) out.push({ severity: "todo", text: p.label });
  for (const e of customItems(ch)) {
    const st = mixStatus(campaign.mixes, ch.id, customItemKey(e.id));
    if (st !== "approved")
      out.push({ severity: st === "declined" ? "todo" : "warn", text: t("Own item “{name}” ({status})", { name: e.name, status: st === "declined" ? t("declined") : t("waiting for you") }) });
  }
  const attuned = ch.inventory.filter((e) => e.attuned).length;
  if (attuned > 3) out.push({ severity: "warn", text: t("Attuned to {n} items; the usual limit is 3.", { n: attuned }) });
  if (campaign.rules.approveLevelUps && level > 1 && mixStatus(campaign.mixes, ch.id, levelKey(level)) !== "approved" && level > campaign.rules.startingLevel)
    out.push({ severity: "warn", text: t("Level {n} was not approved by you.", { n: level }) });
  return out;
}
