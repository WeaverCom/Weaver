/**
 * Starting equipment and coins. A character starts with the equipment of their first class and their
 * background: one option per group (A, B...). Items are matched to item entries by name, in any
 * enabled pack; anything without an entry is added as a named item the player can still edit.
 */
import type { Character, InventoryEntry } from "./character";
import type { ContentRegistry, IndexedEntity } from "./registry";
import type { StartingEquipment } from "./schema";
import { t } from "../i18n";

export type Coins = Character["coins"];
export const COIN_NAMES: [keyof Coins, string][] = [
  ["pp", "Platinum"],
  ["gp", "Gold"],
  ["ep", "Electrum"],
  ["sp", "Silver"],
  ["cp", "Copper"],
];
const CP_VALUE: Record<keyof Coins, number> = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 };

/** Copper pieces as gold, silver and copper ("4 GP", "1 GP 5 SP"). */
export function coinsText(cp: number): string {
  const gp = Math.floor(cp / 100);
  const sp = Math.floor((cp % 100) / 10);
  const c = cp % 10;
  return [gp && t("{n} GP", { n: gp }), sp && t("{n} SP", { n: sp }), c && t("{n} CP", { n: c })].filter(Boolean).join(" ") || t("{n} GP", { n: 0 });
}

/** Total worth of a purse in gold pieces (for display). */
export const purseInGold = (coins: Coins) => Object.entries(coins).reduce((n, [k, v]) => n + v * CP_VALUE[k as keyof Coins], 0) / 100;

export interface EquipmentSource {
  /** Class or background ref. */
  ref: string;
  name: string;
  kind: "class" | "background";
  groups: StartingEquipment;
  /** What was taken, if anything. */
  taken?: Character["startingEquipment"][string];
  /** Rolled gold instead of all starting equipment (class only, 2014 rules). */
  gold?: { count: number; die: number; multiplier: number };
}

/** Starting equipment that applies to this character: their first class and their background. */
export function equipmentSources(c: Character, reg: ContentRegistry): EquipmentSource[] {
  const out: EquipmentSource[] = [];
  const first = c.classes[0] ? reg.getKind(c.classes[0].classRef, "class") : undefined;
  if (first?.startingEquipment?.length)
    out.push({ ref: first.ref, name: first.name, kind: "class", groups: first.startingEquipment, taken: c.startingEquipment[first.ref], ...(first.startingGold ? { gold: first.startingGold } : {}) });
  const bg = c.backgroundRef ? reg.getKind(c.backgroundRef, "background") : undefined;
  if (bg?.startingEquipment?.length) out.push({ ref: bg.ref, name: bg.name, kind: "background", groups: bg.startingEquipment, taken: c.startingEquipment[bg.ref] });
  return out;
}

/** An item entry by name: exact, else the base name before a parenthesis ("Book (Prayers)" -> "Book"). Core packs win ties. */
export function itemByName(name: string, reg: ContentRegistry): IndexedEntity<"item"> | undefined {
  const items = reg.known("item");
  const find = (n: string) => {
    const matches = items.filter((i) => i.name.toLowerCase() === n.toLowerCase());
    return matches.find((i) => i.packId.startsWith("srd-")) ?? matches[0];
  };
  return find(name) ?? (name.includes(" (") ? find(name.slice(0, name.indexOf(" (")).trim()) : undefined);
}

/** Takes some of a carried item out: fewer in the stack, or the entry goes (what was packed in it is carried loose). */
export function takeOut(inventory: InventoryEntry[], entryId: string, quantity = 1): InventoryEntry[] {
  const entry = inventory.find((e) => e.id === entryId);
  if (!entry || quantity < 1) return inventory;
  if (quantity < entry.quantity) return inventory.map((e) => (e.id === entryId ? { ...e, quantity: e.quantity - quantity } : e));
  return inventory.filter((e) => e.id !== entryId).map((e) => (e.inside === entryId ? { ...e, inside: undefined } : e));
}

/** Which items fit an "of your choice" slot, from the item data (weapon category, item type, focus kind). Mundane items only. */
export function choiceOptions(choiceOf: string | undefined, reg: ContentRegistry): IndexedEntity<"item">[] {
  if (!choiceOf) return [];
  const type = (i: IndexedEntity<"item">, t: string) => i.itemType.toLowerCase() === t;
  const tests: Record<string, (i: IndexedEntity<"item">) => boolean> = {
    weaponSimple: (i) => i.weapon?.category === "simple",
    weaponMartial: (i) => i.weapon?.category === "martial",
    weaponSimpleMelee: (i) => i.weapon?.category === "simple" && i.weapon.kind === "melee",
    weaponMartialMelee: (i) => i.weapon?.category === "martial" && i.weapon.kind === "melee",
    weaponSimpleRanged: (i) => i.weapon?.category === "simple" && i.weapon.kind === "ranged",
    weaponMartialRanged: (i) => i.weapon?.category === "martial" && i.weapon.kind === "ranged",
    instrumentMusical: (i) => type(i, "musical instrument"),
    setGaming: (i) => type(i, "gaming set"),
    toolArtisan: (i) => type(i, "artisan's tools"),
    focusSpellcastingArcane: (i) => i.focus === "arcane",
    focusSpellcastingDruidic: (i) => i.focus === "druidic",
    focusSpellcastingHoly: (i) => i.focus === "holy",
  };
  const test = tests[choiceOf];
  if (!test) return [];
  const seen = new Set<string>();
  return reg
    .all("item")
    .filter((i) => !i.magic && i.rarity === "none" && test(i))
    .sort((a, b) => Number(!a.packId.startsWith("srd-")) - Number(!b.packId.startsWith("srd-")) || a.name.localeCompare(b.name))
    .filter((i) => (seen.has(i.name.toLowerCase()) ? false : (seen.add(i.name.toLowerCase()), true)))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Prefix of a choice-slot value the player typed instead of picking a listed item: "custom:Name". */
export const CUSTOM_PICK = "custom:";

/** Key of one pick inside an "of your choice" slot: group, item and which of its copies. */
export const choiceKey = (group: number, item: number, copy: number) => `${group}:${item}:${copy}`;

const split = (cp: number): Coins => ({ pp: 0, gp: Math.floor(cp / 100), ep: 0, sp: Math.floor((cp % 100) / 10), cp: cp % 10 });

/**
 * Adds the chosen options to the inventory and purse. `picks` holds one option label per group
 * (groups with a single option ignore it). Weapons, armor and shields start equipped.
 */
export function takeStartingEquipment(
  c: Character,
  source: EquipmentSource,
  picks: string[],
  reg: ContentRegistry,
  /** Items picked for "of your choice" slots, by choiceKey(). Unpicked slots become a named placeholder. */
  chosen: Record<string, string> = {},
): Character {
  if (c.startingEquipment[source.ref]) throw new Error(`You already took the starting equipment from ${source.name}.`);
  const added: InventoryEntry[] = [];
  let coins = 0;
  source.groups.forEach((g, i) => {
    const option = g.options.length === 1 ? g.options[0] : g.options.find((o) => o.label === picks[i]);
    if (!option) throw new Error(`Choose an option for each part of ${source.name}'s equipment.`);
    coins += option.coins;
    option.items.forEach((it, ii) => {
      if (it.choice) {
        const picked = Array.from({ length: it.quantity }, (_, k) => chosen[choiceKey(i, ii, k)]).filter(Boolean);
        // Something the player wrote themselves: kept as a named item the GM approves.
        for (const text of picked.filter((x) => x.startsWith(CUSTOM_PICK))) {
          const name = text.slice(CUSTOM_PICK.length).trim();
          if (name) added.push({ id: crypto.randomUUID(), name, quantity: 1, equipped: false, attuned: false, homebrew: true, notes: "", modifiers: [] } as InventoryEntry);
        }
        const refs = picked.filter((x) => !x.startsWith(CUSTOM_PICK));
        for (const ref of refs) {
          const def = reg.getKind(ref, "item");
          if (!def) continue;
          added.push({ id: crypto.randomUUID(), ref, name: "", quantity: 1, equipped: !!(def.weapon || def.armor), attuned: false, notes: "", modifiers: [] } as InventoryEntry);
        }
        if (picked.length === it.quantity && picked.every((x) => !x.startsWith(CUSTOM_PICK) || x.slice(CUSTOM_PICK.length).trim())) return;
      }
      const def = it.choice ? undefined : itemByName(it.name, reg);
      added.push({
        id: crypto.randomUUID(),
        ...(def ? { ref: def.ref } : {}),
        name: def && def.name.toLowerCase() === it.name.toLowerCase() ? "" : it.name,
        quantity: it.quantity,
        equipped: !!def && !!(def.weapon || def.armor),
        attuned: false,
        notes: it.choice ? "Pick the actual item and rename this" : "",
        modifiers: [],
      } as InventoryEntry);
    });
  });
  const add = split(coins);
  return {
    ...c,
    inventory: [...c.inventory, ...added],
    coins: Object.fromEntries(Object.entries(c.coins).map(([k, v]) => [k, v + add[k as keyof Coins]])) as Coins,
    startingEquipment: { ...c.startingEquipment, [source.ref]: { picks, itemIds: added.map((e) => e.id), coins } },
    updatedAt: new Date().toISOString(),
  };
}

/** Dice roll for starting gold: each die and the total in GP. */
export function rollStartingGold(gold: NonNullable<EquipmentSource["gold"]>, roll: (die: number) => number): { dice: number[]; gp: number } {
  const dice = Array.from({ length: gold.count }, () => roll(gold.die));
  return { dice, gp: dice.reduce((a, b) => a + b, 0) * gold.multiplier };
}

/**
 * Takes rolled gold instead of starting equipment (2014): the class and background equipment are
 * both settled, and the gold goes in the purse.
 */
export function takeStartingGold(c: Character, sources: EquipmentSource[], gp: number): Character {
  const classSource = sources.find((s) => s.kind === "class");
  if (!classSource?.gold) throw new Error("This class has no starting gold to roll.");
  const settled = { ...c.startingEquipment };
  for (const s of sources) if (!settled[s.ref]) settled[s.ref] = { picks: s === classSource ? ["gold"] : ["skip"], itemIds: [], coins: s === classSource ? gp * 100 : 0 };
  return { ...c, coins: { ...c.coins, gp: c.coins.gp + gp }, startingEquipment: settled, updatedAt: new Date().toISOString() };
}

/** Marks a source's starting equipment as declined (the player buys gear another way). */
export function skipStartingEquipment(c: Character, source: EquipmentSource): Character {
  return { ...c, startingEquipment: { ...c.startingEquipment, [source.ref]: { picks: ["skip"], itemIds: [], coins: 0 } }, updatedAt: new Date().toISOString() };
}

/** Takes it back: removes the added items that are still there and the coins it gave (never below zero). */
export function undoStartingEquipment(c: Character, source: EquipmentSource): Character {
  const t = c.startingEquipment[source.ref];
  if (!t) return c;
  const ids = new Set(t.itemIds);
  const sub = split(t.coins);
  const rest = { ...c.startingEquipment };
  delete rest[source.ref];
  return {
    ...c,
    inventory: c.inventory.filter((e) => !ids.has(e.id)),
    coins: Object.fromEntries(Object.entries(c.coins).map(([k, v]) => [k, Math.max(0, v - sub[k as keyof Coins])])) as Coins,
    startingEquipment: rest,
    updatedAt: new Date().toISOString(),
  };
}
