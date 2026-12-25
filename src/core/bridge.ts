/**
 * Moving things between the compendium and a campaign, both ways: a stat block becomes an NPC in the world,
 * a combatant, a handout; an item goes to the loot; and what you wrote in a campaign (an NPC, a stash item)
 * can be saved into one of your own packs so it's in the compendium for every campaign and character.
 * Pure functions: each takes data and returns new data.
 */
import { plainMentions } from "./mentions";
import { touch, type Campaign, type Combatant, type Handout, type StashItem } from "./campaign";
import { freeId } from "./authoring";
import { newEntry, newId, starterTypes, type EntryType, type LoreEntry } from "./lore";
import type { TableResult } from "./tables";
import { addEncounterMember, addStashItem, newEncounter, setStashGold } from "./campaignTools";
import { itemByName } from "./equipment";
import type { ContentRegistry, IndexedEntity } from "./registry";
import type { EntityInput, Pack } from "./schema";
import { t } from "../i18n";

type Creature = IndexedEntity<"creature">;
type Item = IndexedEntity<"item">;

// ---------- reading a stat block as text ----------

const mod = (score: number) => Math.floor((score - 10) / 2);
const sign = (n: number) => (n >= 0 ? `+${n}` : String(n));
const block = (title: string, list: { name: string; description: string }[]) => (list.length ? `${title}\n${list.map((x) => `${x.name}. ${x.description}`).join("\n")}` : "");

/** A readable stat block: the numbers on top, then traits and actions. */
export function creatureStatText(def: Creature): string {
  const speed = Object.entries(def.speed)
    .map(([k, v]) => `${k} ${v} ft`)
    .join(", ");
  const abilities = (["str", "dex", "con", "int", "wis", "cha"] as const).map((a) => `${a.toUpperCase()} ${def.abilities[a]} (${sign(mod(def.abilities[a]))})`).join("  ");
  return [
    `AC ${def.ac}${def.acNote ? ` (${def.acNote})` : ""} · HP ${def.hp.average}${def.hp.formula ? ` (${def.hp.formula})` : ""} · ${speed || "—"} · CR ${def.cr}`,
    abilities,
    block("Traits", def.traits),
    block("Actions", def.actions),
    block("Bonus actions", def.bonusActions),
    block("Reactions", def.reactions),
    block("Legendary actions", def.legendaryActions),
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ---------- compendium -> campaign ----------

/** The entry type NPCs go in: one whose name looks like it, else the first, else a new "NPC" type. */
function npcType(campaign: Campaign): { types: EntryType[]; type: EntryType } {
  const found = campaign.lore.types.find((x) => /npc|people|person|creature|monster/i.test(x.name)) ?? campaign.lore.types[0];
  if (found) return { types: campaign.lore.types, type: found };
  const [made] = starterTypes([{ name: "NPC", icon: "user", fields: [] }]);
  return { types: [made], type: made };
}

/** A creature from the compendium becomes an entry in the world, hidden until the GM reveals it. */
export function creatureToNpc(campaign: Campaign, def: Creature): { campaign: Campaign; entryId: string } {
  const { types, type } = npcType(campaign);
  const base = newEntry(type, def.name);
  const fields = [
    { id: newId(), label: t("Who they are"), value: def.description || `${def.size[0]} ${def.creatureType}${def.alignment ? `, ${def.alignment}` : ""}`, reveal: { mode: "inherit" as const } },
    { id: newId(), label: t("Stat block"), value: creatureStatText(def), reveal: { mode: "hidden" as const } },
  ];
  const entry: LoreEntry = { ...base, ref: def.ref, fields: [...fields, ...base.fields.filter((f) => !fields.some((x) => x.label === f.label) && !f.value)] };
  return { campaign: touch({ ...campaign, lore: { ...campaign.lore, types, entries: [...campaign.lore.entries, entry] } }), entryId: entry.id };
}

export function creatureToCombatant(def: Creature): Omit<Combatant, "id" | "conditions" | "conditionEnds" | "notes"> {
  return { name: def.name, creatureRef: def.ref, hp: def.hp.average, hpMax: def.hp.average, ac: def.ac };
}

/** Any compendium entry as a handout the GM can share. */
export function entityToHandout(campaign: Campaign, e: { name: string; description: string; kind: string }): Campaign {
  const h: Handout = { id: newId(), kind: e.kind === "creature" ? "npc" : "handout", title: e.name, body: e.description, to: [], status: "open", hidden: false, updatedAt: new Date().toISOString() };
  return touch({ ...campaign, handouts: [...campaign.handouts, h] });
}

export function itemToStash(campaign: Campaign, def: Item): Campaign {
  const existing = campaign.stash.items.find((x) => x.ref === def.ref);
  const items: StashItem[] = existing
    ? campaign.stash.items.map((x) => (x === existing ? { ...x, quantity: x.quantity + 1 } : x))
    : [...campaign.stash.items, { id: newId(), name: def.name, quantity: 1, notes: "", ref: def.ref }];
  return touch({ ...campaign, stash: { ...campaign.stash, items } });
}

// ---------- random tables -> campaign ----------

/** Gold written in words ("12 gp"), so a table typed as plain text also fills the purse. */
const GOLD = /^(\d[\d,. ]*)\s*(gp|gold( pieces?)?)$/i;

/** What a table gave, to the party's loot: gold to the purse, everything else as things. */
export function resultsToLoot(campaign: Campaign, results: TableResult[], reg: ContentRegistry): Campaign {
  let next = campaign;
  for (const r of results) {
    const gold = r.ref ? undefined : GOLD.exec(r.text.trim())?.[1];
    const gp = r.gp + (gold ? Number(gold.replace(/[,. ]/g, "")) || 0 : 0);
    if (gp) next = setStashGold(next, next.stash.gp + gp);
    if (gold || !r.text.trim() || r.quantity < 1) continue;
    const text = plainMentions(r.text).trim();
    const def = r.ref ? reg.getKind(r.ref, "item") : itemByName(text, reg);
    next = addStashItem(next, {
      name: (def?.name ?? text).slice(0, 200),
      quantity: Math.min(100_000, r.quantity),
      notes: def && r.ref && text !== def.name ? text : "",
      ...(def ? { ref: def.ref } : {}),
    });
  }
  return next;
}

/** The results as text, one a line. */
export const resultsText = (results: TableResult[]) =>
  results.map((r) => [r.quantity !== 1 ? `${r.quantity} ×` : "", r.text, r.gp ? `${r.text ? "+ " : ""}${r.gp} gp` : ""].filter(Boolean).join(" ")).join("\n");

/** The creatures a table gave, as a prepared fight. */
export function resultsToFight(campaign: Campaign, results: TableResult[], name: string, reg: ContentRegistry): { campaign: Campaign; id: string } {
  const made = newEncounter(campaign, name);
  let next = made.campaign;
  for (const r of results) {
    const def = r.ref ? reg.getKind(r.ref, "creature") : undefined;
    if (def && r.quantity > 0) next = addEncounterMember(next, made.id, { name: def.name, creatureRef: def.ref, hpMax: def.hp.average, ac: def.ac, count: r.quantity });
  }
  return { campaign: next, id: made.id };
}

// ---------- campaign -> compendium and across the campaign ----------

const number = (text: string, pattern: RegExp): number | undefined => {
  const m = pattern.exec(text);
  return m ? Number(m[1]) : undefined;
};

/** What numbers an NPC entry carries: from its compendium stat block, or read from what the GM typed ("AC 14, HP 22"). */
export function npcStats(entry: LoreEntry, reg: ContentRegistry): { name: string; ac?: number; hp?: number; creatureRef?: string } {
  const def = entry.ref ? reg.getKind(entry.ref, "creature") : undefined;
  if (def) return { name: entry.name, ac: def.ac, hp: def.hp.average, creatureRef: def.ref };
  const text = entry.fields.map((f) => f.value).join("\n");
  return { name: entry.name, ac: number(text, /\bAC\s*[:=]?\s*(\d{1,2})\b/i), hp: number(text, /\b(?:HP|hit points)\s*[:=]?\s*(\d{1,4})\b/i) };
}

export function npcToCombatant(entry: LoreEntry, reg: ContentRegistry): Omit<Combatant, "id" | "conditions" | "conditionEnds" | "notes"> {
  const s = npcStats(entry, reg);
  return {
    name: s.name,
    entryId: entry.id,
    ...(s.creatureRef ? { creatureRef: s.creatureRef } : {}),
    ...(s.hp !== undefined ? { hp: s.hp, hpMax: s.hp } : {}),
    ...(s.ac !== undefined ? { ac: s.ac } : {}),
  };
}

/** An NPC saved as a creature for the compendium: a copy of its stat block when it has one, else built from its text. */
export function npcToCreature(entry: LoreEntry, reg: ContentRegistry): EntityInput {
  const source = entry.ref ? reg.getKind(entry.ref, "creature") : undefined;
  const text = entry.fields
    .filter((f) => f.value.trim() && !/stat block/i.test(f.label))
    .map((f) => `**${f.label}.** ${f.value}`)
    .join("\n");
  if (source) {
    const { ref: _ref, packId: _p, ...rest } = source as Creature & { ref?: string; packId?: string };
    return { ...(rest as unknown as EntityInput), id: `creature-${slug(entry.name)}`, name: entry.name, description: text || source.description } as EntityInput;
  }
  const all = entry.fields.map((f) => f.value).join("\n");
  const cr = /\bCR\s*[:=]?\s*(\d+(?:\/\d+)?)\b/i.exec(all)?.[1];
  const speed = number(all, /\bspeed\s*[:=]?\s*(\d{1,3})/i);
  return {
    kind: "creature",
    id: `creature-${slug(entry.name)}`,
    name: entry.name,
    description: text,
    tags: ["npc"],
    size: ["medium"],
    creatureType: "Humanoid",
    alignment: "",
    ac: number(all, /\bAC\s*[:=]?\s*(\d{1,2})\b/i) ?? 10,
    hp: { average: number(all, /\b(?:HP|hit points)\s*[:=]?\s*(\d{1,4})\b/i) ?? 4, formula: "" },
    speed: { walk: speed ?? 30 },
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    cr: cr ?? "0",
  } as EntityInput;
}

/** A stash item saved as an item for the compendium. */
export function stashItemToItem(item: StashItem, reg: ContentRegistry): EntityInput {
  const source = item.ref ? reg.getKind(item.ref, "item") : undefined;
  if (source) {
    const { ref: _r, packId: _p, ...rest } = source as Item & { ref?: string; packId?: string };
    return { ...(rest as unknown as EntityInput), id: `item-${slug(item.name)}`, name: item.name } as EntityInput;
  }
  return { kind: "item", id: `item-${slug(item.name)}`, name: item.name, description: item.notes, tags: [], itemType: "Wondrous item", rarity: "none", magic: false } as EntityInput;
}

/** A world entry the GM decides to share: its revealed text as a handout. */
export function loreEntryToHandout(campaign: Campaign, entry: LoreEntry): Campaign {
  const body = entry.fields
    .filter((f) => f.value.trim() && !/secret|stat block/i.test(f.label))
    .map((f) => `${f.label}: ${f.value}`)
    .join("\n\n");
  const isNpc = /npc|people|person/i.test(campaign.lore.types.find((x) => x.id === entry.typeId)?.name ?? "");
  const h: Handout = { id: newId(), kind: isNpc ? "npc" : "handout", title: entry.name, body, to: [], status: "open", hidden: false, updatedAt: new Date().toISOString() };
  return touch({ ...campaign, handouts: [...campaign.handouts, h] });
}

/** A handout becomes a world entry (a person, if it was an NPC). */
export function handoutToLoreEntry(campaign: Campaign, h: Handout): { campaign: Campaign; entryId: string } {
  const { types, type } =
    h.kind === "npc"
      ? npcType(campaign)
      : {
          types: campaign.lore.types,
          type: campaign.lore.types.find((x) => /note|handout/i.test(x.name)) ?? campaign.lore.types[0] ?? starterTypes([{ name: "Notes", icon: "scroll", fields: [] }])[0],
        };
  const types2 = types.some((x) => x.id === type.id) ? types : [...types, type];
  const entry: LoreEntry = { ...newEntry(type, h.title), fields: [{ id: newId(), label: t("Text"), value: h.body, reveal: { mode: "inherit" } }] };
  return { campaign: touch({ ...campaign, lore: { ...campaign.lore, types: types2, entries: [...campaign.lore.entries, entry] } }), entryId: entry.id };
}

/** Does an NPC's text carry any fact worth a sentence? Used to warn before saving an empty one. */
export const npcHasText = (entry: LoreEntry) => entry.fields.some((f) => f.value.trim());

// ---------- into a pack ----------

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "entry";

/** Adds an entity to a pack under a free id (a second save of the same name gets "-2"). */
export function addToPack(pack: Pack, entity: EntityInput): { pack: Pack; id: string } {
  const id = freeId(pack, entity.id);
  return { pack: { ...pack, content: [...pack.content, { ...entity, id } as Pack["content"][number]] }, id };
}

/** A copy of a compendium entry as pack data, to save into one of your own packs and edit there. */
export function entityCopy(e: IndexedEntity): EntityInput {
  const { ref: _ref, packId: _pack, ...rest } = e as IndexedEntity & { ref?: string; packId?: string };
  return { ...(rest as unknown as EntityInput), tags: [] } as EntityInput;
}
