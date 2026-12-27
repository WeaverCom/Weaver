import { traitLevel } from "./schema";
/**
 * Play mode: limited-use resources, current HP, spell slots, hit dice and rests.
 * Resources come from data on any source (class counters, feature/trait text, imports), so
 * nothing here knows "Rage" or "Breath Weapon".
 */
import { nameFromRef } from "./registry";
import { abilityModifier, proficiencyBonus, totalLevel, type Character } from "./character";
import { hitPoints } from "./hp";
import type { ContentRegistry, IndexedEntity } from "./registry";
import type { Resource } from "./schema";
import { freeCasts, spellSlots } from "./spellcasting";
import { withEvents, type NewEvent } from "./activity";
import { setStatus } from "./progress";
import { abilityScores, inventoryItem } from "./modifiers";
import { itemByName, takeOut } from "./equipment";
import { t } from "../i18n";
import { txName } from "../i18n/content";

export interface ResourceState {
  id: string;
  name: string;
  source: string;
  max: number;
  used: number;
  recharge: Resource["recharge"];
  shortRestRegain?: number;
  /** Die size at the character's level, when the counter is a die (Bardic Inspiration). */
  die?: number;
}

function maxOf(r: Pick<Resource, "max">, level: number, c: Character, reg: ContentRegistry): number {
  if (typeof r.max === "number") return r.max;
  if (r.max === "proficiency") return proficiencyBonus(totalLevel(c));
  if (Array.isArray(r.max)) return r.max[Math.min(20, Math.max(1, level)) - 1] ?? 0;
  return Math.max(r.max.min, abilityModifier(abilityScores(c, reg)[r.max.ability]));
}

/** The counter of a spell's casts that spend no slot. */
export const freeCastId = (spellRef: string) => `free-cast:${spellRef}`;

/** Source ref of the player's own resources (Customize > Your own limited uses). */
export const CUSTOM_SOURCE = "custom";

export function resources(c: Character, reg: ContentRegistry): ResourceState[] {
  const out: ResourceState[] = [];
  const level = totalLevel(c);
  const push = (sourceRef: string, source: string, r: Resource, lvl: number) => {
    const max = maxOf(r, lvl, c, reg);
    if (max <= 0) return;
    const id = `${sourceRef}#${r.name}`;
    if (out.some((x) => x.id === id)) return;
    out.push({
      id,
      name: r.name,
      source,
      max,
      used: Math.min(max, c.play.resourcesUsed[id] ?? 0),
      recharge: r.shortFromLevel && lvl >= r.shortFromLevel ? "short" : r.recharge,
      ...(r.shortRestRegain ? { shortRestRegain: r.shortRestRegain } : {}),
      ...(r.die ? { die: r.die[Math.min(20, Math.max(1, lvl)) - 1] } : {}),
    });
  };
  for (const cl of c.classes) {
    for (const src of [reg.getKind(cl.classRef, "class"), cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined]) {
      if (!src) continue;
      if (src.kind === "class") for (const r of src.resources) push(src.ref, src.name, r, cl.level);
      for (const f of src.features) if (f.resource && f.level <= cl.level) push(src.ref, src.name, f.resource, cl.level);
    }
  }
  const species = c.speciesRef ? reg.getKind(c.speciesRef, "species") : undefined;
  if (species) {
    const variant = species.variants.find((v) => v.id === c.speciesVariantId);
    const replaced = new Set(variant?.replaces ?? []);
    for (const t of [...species.traits.filter((x) => !replaced.has(x.name)), ...(variant?.traits ?? [])]) {
      if (t.resource && traitLevel(t) <= level) push(species.ref, species.name, t.resource, level);
    }
  }
  for (const g of freeCasts(c, reg)) {
    const max = maxOf(g.uses, g.level, c, reg);
    const id = freeCastId(g.ref);
    if (max > 0)
      out.push({ id, name: t("{spell}, no slot", { spell: txName(reg.get(g.ref)!) }), source: g.source, max, used: Math.min(max, c.play.resourcesUsed[id] ?? 0), recharge: g.uses.recharge });
  }
  for (const r of c.custom.resources) push(CUSTOM_SOURCE, "Custom", r, level);
  // Charges of carried items (a wand's charges): the item's own count, or the one the player gave it.
  for (const e of c.inventory) {
    const charges = itemCharges(e, reg);
    if (charges) push(itemSource(e.id), inventoryItem(e, reg).name, charges, level);
  }
  return out;
}

/** The resource source of a carried item's charges; its counter's id is `${itemSource(id)}#${name}`. */
export const itemSource = (entryId: string) => `item:${entryId}`;

/** A carried item's charges, as a counter: the number the player gave it, else the pack's. */
export function itemCharges(e: Character["inventory"][number], reg: ContentRegistry): Resource | undefined {
  const def = inventoryItem(e, reg).def;
  if (e.charges) return { name: "Charges", max: e.charges, recharge: def?.charges?.recharge ?? "long" };
  return def?.charges;
}

/** "Arrows (20)": a bundle of a pack's "Arrow". Using one opens it. */
function bundleOf(e: Character["inventory"][number], reg: ContentRegistry): { one: IndexedEntity<"item">; count: number } | undefined {
  const m = /^(.+?)s? \((\d+)\)$/.exec(inventoryItem(e, reg).def?.name ?? "");
  const one = m && Number(m[2]) > 1 ? itemByName(m[1], reg) : undefined;
  return one && one.ref !== e.ref ? { one, count: Number(m![2]) } : undefined;
}

/** A kind of ammunition carried for a weapon: how many, and the entry the next one comes from. */
export interface Ammo {
  entryId: string;
  name: string;
  left: number;
}

const one = (name: string) =>
  name
    .toLowerCase()
    .replace(/\s*\(\d+\)$/, "")
    .replace(/s$/, "");

/** The ammunition carried for a weapon, bundles counted one by one. Undefined for a weapon that uses none. */
export function ammoFor(c: Character, weaponEntryId: string, reg: ContentRegistry): Ammo[] | undefined {
  const entry = c.inventory.find((x) => x.id === weaponEntryId);
  const weapon = entry && inventoryItem(entry, reg).def;
  if (!weapon?.weapon || !(weapon.weapon.ammo || weapon.properties.some((p) => /^ammunition\b/i.test(p)))) return undefined;
  const wanted = weapon.weapon.ammo ? one(weapon.weapon.ammo) : undefined;
  const out = new Map<string, Ammo & { loose: boolean }>();
  for (const e of c.inventory) {
    const { def, name } = inventoryItem(e, reg);
    if (!def || e.quantity <= 0) continue;
    const kind = one(def.name);
    // A pack that doesn't say what a weapon shoots: any ammunition carried. Magic arrows are arrows too.
    const fits = /ammunition/i.test(def.itemType) ? !wanted || kind.includes(wanted) : kind === wanted;
    if (!fits) continue;
    const bundle = bundleOf(e, reg);
    const id = e.name ? `${e.id}` : (bundle?.one.ref ?? def.ref);
    const known = out.get(id);
    const count = e.quantity * (bundle?.count ?? 1);
    // Loose ones go first: a bundle is only opened when they run out.
    if (!known) out.set(id, { entryId: e.id, name: e.name ? name : (bundle?.one.name ?? def.name), left: count, loose: !bundle });
    else out.set(id, { ...known, left: known.left + count, ...(bundle || known.loose ? {} : { entryId: e.id, loose: true }) });
  }
  return [...out.values()].map(({ loose: _, ...a }) => a);
}

/** Uses one of a consumable (drinks a potion, reads a scroll): the quantity drops, and the last one leaves the inventory. */
export function consumeItem(c: Character, entryId: string, reg: ContentRegistry): Character {
  const e = c.inventory.find((x) => x.id === entryId);
  if (!e || e.quantity <= 0) return c;
  const bundle = bundleOf(e, reg);
  // Opened: what's left of the bundle is carried one by one, with any already loose.
  const loose = bundle && c.inventory.find((x) => x.ref === bundle.one.ref && !x.name && x.inside === e.inside);
  const rest = bundle ? bundle.count - 1 : 0;
  let inventory = takeOut(c.inventory, entryId);
  if (bundle && loose) inventory = inventory.map((x) => (x.id === loose.id ? { ...x, quantity: x.quantity + rest } : x));
  else if (bundle) {
    const at = c.inventory.indexOf(e) + (e.quantity > 1 ? 1 : 0);
    inventory = [...inventory.slice(0, at), { ...e, id: crypto.randomUUID(), ref: bundle.one.ref, quantity: rest }, ...inventory.slice(at)];
  }
  // What's left of its kind, whether loose, in another stack or still in a bundle.
  const kindOf = (x: Character["inventory"][number]) => bundleOf(x, reg)?.one.ref ?? x.ref;
  const kind = kindOf(e);
  const left = e.name || !kind ? e.quantity - 1 : inventory.reduce((n, x) => (!x.name && kindOf(x) === kind ? n + x.quantity * (bundleOf(x, reg)?.count ?? 1) : n), 0);
  return withEvents({ ...c, inventory, updatedAt: new Date().toISOString() }, [
    { kind: "resource", ...(kind ? { ref: kind } : {}), name: bundle && !e.name ? bundle.one.name : inventoryItem(e, reg).name, amount: 1, left },
  ]);
}

const touch = (c: Character, play: Partial<Character["play"]>, ...events: NewEvent[]): Character => withEvents({ ...c, play: { ...c.play, ...play }, updatedAt: new Date().toISOString() }, events);

/** Options for actions that another action records under its own event (casting a spell uses a slot). */
export interface Quiet {
  quiet?: boolean;
}

export function useResource(c: Character, id: string, delta: 1 | -1, reg: ContentRegistry): Character {
  const r = resources(c, reg).find((x) => x.id === id);
  if (!r) return c;
  const used = Math.max(0, Math.min(r.max, r.used + delta));
  if (used === r.used) return c;
  return touch(c, { resourcesUsed: { ...c.play.resourcesUsed, [id]: used } }, { kind: "resource", ref: id, name: r.name, amount: delta, left: r.max - used });
}

export function currentHp(c: Character, reg: ContentRegistry) {
  const max = hitPoints(c, reg).max;
  return { max, current: Math.min(max, c.play.hpCurrent ?? max), temp: c.play.hpTemp };
}

/** Concentration save DC after taking damage: 10, or half the damage if that's higher. */
export const concentrationDc = (amount: number) => Math.max(10, Math.floor(amount / 2));

/**
 * Damage takes temporary HP first. Dropping to 0 puts the character down (and ends concentration);
 * damage left over that equals or beats their maximum kills them outright. Already down, damage is a
 * failed death save (two for a critical hit), and damage of at least their maximum kills them.
 */
export function damage(c: Character, amount: number, reg: ContentRegistry, opts: { crit?: boolean } = {}): Character {
  const { current, temp, max } = currentHp(c, reg);
  const fromTemp = Math.min(temp, amount);
  const rest = amount - fromTemp;
  const base = { hpTemp: temp - fromTemp };
  if (amount <= 0) return c;
  // Already down: every hit is a failed save.
  if (current === 0 && rest > 0) {
    const fails = Math.min(3, c.play.deathSaves.fail + (opts.crit ? 2 : 1));
    const dies = rest >= max || fails >= 3;
    const next = touch(c, { ...base, hpCurrent: 0, stable: false, deathSaves: { ...c.play.deathSaves, fail: dies ? 3 : fails } }, { kind: "damage", amount, left: 0 });
    return dies ? setStatus(next, "dead") : next;
  }
  const left = Math.max(0, current - rest);
  const patch: Partial<Character["play"]> = { ...base, hpCurrent: left };
  if (left === 0 && rest > 0) {
    patch.concentration = undefined;
    patch.effects = c.play.effects.filter((e) => !c.play.concentration || e.spell !== c.play.concentration);
    patch.stable = false;
    patch.deathSaves = { success: 0, fail: 0 };
    const massive = rest - current >= max;
    const next = touch(c, patch, { kind: "damage", amount, left });
    return massive ? setStatus(touch(next, { deathSaves: { success: 0, fail: 3 } }), "dead") : next;
  }
  if (c.play.concentration && rest > 0) patch.concentrationCheck = concentrationDc(rest);
  return touch(c, patch, { kind: "damage", amount, left });
}

/** Applies the outcome of death saves: three failures is death, three successes is stable. */
export function settleDeathSaves(c: Character): Character {
  if (c.play.deathSaves.fail >= 3) return setStatus(c, "dead");
  if (c.play.deathSaves.success >= 3 && !c.play.stable) return touch(c, { stable: true });
  return c;
}

/** Sets one death save counter by hand (0-3) and settles the outcome. */
export function setDeathSave(c: Character, kind: "success" | "fail", value: number): Character {
  const n = Math.max(0, Math.min(3, value));
  return settleDeathSaves(touch(c, { deathSaves: { ...c.play.deathSaves, [kind]: n } }));
}

/**
 * One death saving throw from a d20 result: 20 brings the character back with 1 HP, 1 counts as two failures,
 * 10 or more is a success, less is a failure. Three of either ends it.
 */
export function rollDeathSave(c: Character, d20: number, reg: ContentRegistry): Character {
  if (currentHp(c, reg).current > 0 || c.play.stable || c.status === "dead") return c;
  if (d20 === 20) return heal(c, 1, reg);
  const fail = d20 === 1 ? 2 : d20 < 10 ? 1 : 0;
  const ds = c.play.deathSaves;
  const next = touch(c, { deathSaves: { success: Math.min(3, ds.success + (fail ? 0 : 1)), fail: Math.min(3, ds.fail + fail) } }, { kind: "death-save", on: !fail, amount: d20 });
  return settleDeathSaves(next);
}

/** Stops concentrating, and drops the timed effect the spell was tracked by. */
export function endConcentration(c: Character): Character {
  const spell = c.play.concentration;
  return touch(c, { concentration: undefined, concentrationCheck: undefined, effects: c.play.effects.filter((e) => !spell || e.spell !== spell) });
}

/** Resolves the Constitution save after damage while concentrating: a failed save ends the spell. */
export function resolveConcentration(c: Character, kept: boolean): Character {
  return kept ? touch(c, { concentrationCheck: undefined }) : endConcentration(c);
}

export function heal(c: Character, amount: number, reg: ContentRegistry, opts: Quiet = {}): Character {
  const { current, max } = currentHp(c, reg);
  const left = Math.min(max, current + amount);
  // Regaining any HP at 0 ends dying.
  return touch(c, { hpCurrent: left, stable: false, deathSaves: { success: 0, fail: 0 } }, ...(opts.quiet ? [] : [{ kind: "heal" as const, amount: left - current, left }]));
}

/** Temporary HP don't stack: keep the higher. */
export const setTempHp = (c: Character, amount: number) => touch(c, { hpTemp: Math.max(c.play.hpTemp, amount) }, { kind: "temp-hp", amount: Math.max(c.play.hpTemp, amount) });

export function toggleSlot(c: Character, spellLevel: number, used: boolean, reg: ContentRegistry, opts: Quiet = {}): Character {
  const max = spellSlots(c, reg).slots[spellLevel - 1] ?? 0;
  // Every lower level gets a number too: a gap becomes null in a saved file, which wouldn't open again.
  const slotsUsed = Array.from({ length: Math.max(spellLevel, c.play.slotsUsed.length) }, (_, i) => c.play.slotsUsed[i] ?? 0);
  const before = Math.min(max, slotsUsed[spellLevel - 1] ?? 0);
  slotsUsed[spellLevel - 1] = Math.max(0, Math.min(max, before + (used ? 1 : -1)));
  if (slotsUsed[spellLevel - 1] === before) return c;
  return touch(c, { slotsUsed }, ...(opts.quiet ? [] : [{ kind: "slot" as const, level: spellLevel, amount: used ? 1 : -1, left: max - slotsUsed[spellLevel - 1] }]));
}

export function togglePactSlot(c: Character, used: boolean, reg: ContentRegistry, opts: Quiet = {}): Character {
  const pact = spellSlots(c, reg).pact;
  const max = pact?.count ?? 0;
  const next = Math.max(0, Math.min(max, c.play.pactSlotsUsed + (used ? 1 : -1)));
  if (next === c.play.pactSlotsUsed) return c;
  return touch(c, { pactSlotsUsed: next }, ...(opts.quiet ? [] : [{ kind: "pact-slot" as const, level: pact?.level, amount: used ? 1 : -1, left: max - next }]));
}

export function hitDice(c: Character, reg: ContentRegistry) {
  return c.classes.map((cl) => ({
    classRef: cl.classRef,
    name: reg.get(cl.classRef)?.name ?? nameFromRef(cl.classRef),
    die: reg.getKind(cl.classRef, "class")?.hitDie ?? 8,
    max: cl.level,
    used: Math.min(cl.level, c.play.hitDiceUsed[cl.classRef] ?? 0),
  }));
}

/** Spend one hit die: heals the roll + CON modifier (minimum 0). `roll` is the die result. */
export function spendHitDie(c: Character, classRef: string, roll: number, reg: ContentRegistry): Character {
  const hd = hitDice(c, reg).find((h) => h.classRef === classRef);
  if (!hd || hd.used >= hd.max) return c;
  const before = currentHp(c, reg).current;
  const healed = heal(c, Math.max(0, roll + abilityModifier(abilityScores(c, reg).con)), reg, { quiet: true });
  const after = currentHp(healed, reg).current;
  return touch(
    healed,
    { hitDiceUsed: { ...c.play.hitDiceUsed, [classRef]: hd.used + 1 } },
    { kind: "hit-die", ref: classRef, name: hd.name, detail: `d${hd.die}: ${roll}`, amount: after - before, left: after },
  );
}

/** Rounds in an hour: what a rest's length is counted in. */
const HOUR = 600;

/** Time goes by: timed effects count down, and those that run out end (with the concentration they held). */
export function passRounds(c: Character, rounds: number): { character: Character; ended: string[] } {
  if (!c.play.effects.some((e) => e.rounds !== undefined)) return { character: c, ended: [] };
  const gone = c.play.effects.filter((e) => e.rounds !== undefined && e.rounds <= rounds);
  const effects = c.play.effects.filter((e) => !gone.includes(e)).map((e) => (e.rounds === undefined ? e : { ...e, rounds: e.rounds - rounds }));
  const lostConcentration = !!c.play.concentration && gone.some((e) => e.spell === c.play.concentration);
  return { character: touch(c, { effects, ...(lostConcentration ? { concentration: undefined } : {}) }), ended: gone.map((e) => e.name) };
}

/** Short Rest: short-recharge resources come back, others regain their partial amount; Pact Magic slots return. */
export function shortRest(c: Character, reg: ContentRegistry): Character {
  const resourcesUsed = { ...c.play.resourcesUsed };
  for (const r of resources(c, reg)) {
    if (r.recharge === "short") resourcesUsed[r.id] = 0;
    else if (r.shortRestRegain) resourcesUsed[r.id] = Math.max(0, r.used - r.shortRestRegain);
  }
  return touch(passRounds(c, HOUR).character, { resourcesUsed, pactSlotsUsed: 0 }, { kind: "short-rest" });
}

/** Rules text that gives Heroic Inspiration after every Long Rest (2024 Human: Resourceful). */
const INSPIRATION_ON_REST = /gain(?:s)? Heroic Inspiration whenever you finish a Long Rest/i;

/** Does anything the character has hand out Heroic Inspiration on a Long Rest? Read from rules text, not from names. */
export function inspirationOnRest(c: Character, reg: ContentRegistry): boolean {
  const texts: string[] = [];
  for (const cl of c.classes) {
    for (const src of [reg.getKind(cl.classRef, "class"), cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined])
      for (const f of src?.features ?? []) if (f.level <= cl.level) texts.push(f.description);
  }
  const species = c.speciesRef ? reg.getKind(c.speciesRef, "species") : undefined;
  if (species) {
    const variant = species.variants.find((v) => v.id === c.speciesVariantId);
    const replaced = new Set(variant?.replaces ?? []);
    for (const t of [...species.traits.filter((x) => !replaced.has(x.name)), ...(variant?.traits ?? [])]) texts.push(t.description);
  }
  const bg = c.backgroundRef ? reg.getKind(c.backgroundRef, "background") : undefined;
  for (const ref of [...(bg?.featRef ? [bg.featRef.includes(":") ? bg.featRef : `${bg.packId}:${bg.featRef}`] : []), ...c.feats.map((f) => f.ref)]) {
    const f = reg.getKind(ref, "feat");
    if (f) texts.push(f.description);
  }
  return texts.some((x) => INSPIRATION_ON_REST.test(x));
}

/** Removes all temporary hit points. */
export const clearTempHp = (c: Character): Character => (c.play.hpTemp ? touch(c, { hpTemp: 0 }, { kind: "temp-hp", amount: 0 }) : c);

/** Spends a spell slot to get one use of a resource back (Font of Inspiration). */
export function regainWithSlot(c: Character, spellLevel: number, resourceId: string, reg: ContentRegistry): Character {
  const r = resources(c, reg).find((x) => x.id === resourceId);
  if (!r || r.used <= 0) return c;
  const slotted = toggleSlot(c, spellLevel, true, reg);
  if (slotted === c) return c;
  return useResource(slotted, resourceId, -1, reg);
}

/**
 * Full recovery, for when the party "goes back to the present" after a flashback or one-shot: everything
 * a rest gives plus the things it doesn't (all exhaustion, conditions, uses that never recharge).
 */
export function fullRecover(c: Character, reg: ContentRegistry): Character {
  const rested = longRest({ ...c, play: { ...c.play, exhaustion: 0 } }, reg);
  return touch(
    rested,
    { resourcesUsed: {}, conditions: [], exhaustion: 0, concentration: undefined, hitDiceUsed: {}, ...(inspirationOnRest(c, reg) ? { heroicInspiration: true } : {}) },
    { kind: "long-rest", detail: "full" },
  );
}

/** Long Rest (2024): full HP, all hit dice and slots, all resources; exhaustion -1; temp HP end. */
export function longRest(c: Character, reg: ContentRegistry): Character {
  const resourcesUsed = { ...c.play.resourcesUsed };
  for (const r of resources(c, reg)) if (r.recharge !== "none") resourcesUsed[r.id] = 0;
  return touch(
    passRounds(c, 8 * HOUR).character,
    {
      hpCurrent: undefined,
      hpTemp: 0,
      deathSaves: { success: 0, fail: 0 },
      stable: false,
      concentrationCheck: undefined,
      slotsUsed: [],
      pactSlotsUsed: 0,
      resourcesUsed,
      hitDiceUsed: {},
      exhaustion: Math.max(0, c.play.exhaustion - 1),
      concentration: undefined,
      ...(inspirationOnRest(c, reg) ? { heroicInspiration: true } : {}),
    },
    { kind: "long-rest" },
  );
}

export const setPlay = touch;

/** Switches a feature on or off in Play (Rage). */
export function setToggle(c: Character, id: string, on: boolean): Character {
  const toggles = { ...c.play.toggles };
  if (on) toggles[id] = true;
  else delete toggles[id];
  return touch(c, { toggles });
}

/** Every feature the player can switch, with its current state. */
export function toggleFeatures(c: Character, reg: ContentRegistry): { id: string; name: string; source: string; on: boolean }[] {
  const out: { id: string; name: string; source: string; on: boolean }[] = [];
  for (const cl of c.classes) {
    for (const src of [reg.getKind(cl.classRef, "class"), cl.subclassRef ? reg.getKind(cl.subclassRef, "subclass") : undefined]) {
      for (const f of src?.features ?? []) {
        if (!f.toggle || f.level > cl.level) continue;
        const id = `${src!.ref}#${f.name}`;
        out.push({ id, name: f.name, source: src!.name, on: !!c.play.toggles[id] });
      }
    }
  }
  return out;
}

/** Adds a temporary effect (name and optional modifiers); removeEffect ends it. */
export function addEffect(c: Character, name: string, modifiers: Character["play"]["effects"][number]["modifiers"] = [], description = "", rounds?: number): Character {
  return touch(c, { effects: [...c.play.effects, { id: crypto.randomUUID(), name: name.trim() || "Effect", description: description.trim(), modifiers, ...(rounds ? { rounds } : {}) }] });
}
export const removeEffect = (c: Character, id: string): Character => touch(c, { effects: c.play.effects.filter((e) => e.id !== id) });
