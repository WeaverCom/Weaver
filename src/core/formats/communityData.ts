/**
 * Converter from the the community data format JSON data format to Weaver pack entities.
 *
 * Used in two places:
 * - scripts/build-srd.ts: builds the bundled core pack, keeping ONLY entries
 *   flagged `srd52` (SRD 5.2, CC-BY-4.0) and using their SRD names.
 * - the in-app importer: converts files the user provides from their own disk
 *   into a PRIVATE pack on their device. Weaver never ships or downloads that data.
 *
 * Pure functions, no I/O, so it runs in Node and in the webview.
 */
import type { EntityInput as Entity } from "../schema";

// biome-ignore lint/suspicious/noExplicitAny: shapes of outside files, checked field by field
type Raw = Record<string, any>;

export interface ConvertOptions {
  /** Keep only SRD 5.2 entries and apply their SRD names. */
  srdOnly: boolean;
  /** Class lists for spells (the community data format spells/sources.json). Optional. */
  spellSources?: Raw;
  /** Pack id that holds the core classes, for spell class refs. */
  corePackId: string;
  /** Ids of classes in the core pack (referenced as `corePackId:id`). */
  coreClasses: Set<string>;
  /** Ids of classes defined in the pack being built (referenced by bare id). */
  localClasses?: Set<string>;
  /** SRD flag to read: "srd52" (SRD 5.2, 2024) or "srd" (SRD 5.1, 2014). Default srd52. */
  flag?: "srd52" | "srd";
  /** the community data format `itemEntry` templates (items-base.json), for items whose text is "{#itemEntry Name|SRC}". */
  itemEntries?: Raw[];
  /** Source of the class versions whose spell lists count in SRD mode (XPHB for 2024, PHB for 2014). */
  classSource?: string;
}

export interface ConvertResult {
  entities: Entity[];
  skipped: number;
  warnings: string[];
}

// ---------- text rendering ----------

const ABILITY_FULL: Record<string, string> = {
  str: "Strength",
  dex: "Dexterity",
  con: "Constitution",
  int: "Intelligence",
  wis: "Wisdom",
  cha: "Charisma",
};

const SCHOOLS: Record<string, string> = {
  A: "Abjuration",
  C: "Conjuration",
  D: "Divination",
  E: "Enchantment",
  V: "Evocation",
  I: "Illusion",
  N: "Necromancy",
  T: "Transmutation",
  P: "Psionic",
};
const DAMAGE: Record<string, string> = {
  A: "acid",
  B: "bludgeoning",
  C: "cold",
  F: "fire",
  O: "force",
  L: "lightning",
  N: "necrotic",
  P: "piercing",
  I: "poison",
  Y: "psychic",
  R: "radiant",
  S: "slashing",
  T: "thunder",
};
/** Item types used up when used: potions, scrolls, ammunition, food. */
const CONSUMABLE_TYPES = new Set(["A", "AF", "P", "SC", "FD"]);
/** The community data's `recharge` values, as a rest. */
const RECHARGE: Record<string, "short" | "long"> = { dawn: "long", dusk: "long", midnight: "long", restLong: "long", restShort: "short" };

const ITEM_TYPES: Record<string, string> = {
  M: "Melee weapon",
  R: "Ranged weapon",
  A: "Ammunition",
  AF: "Ammunition",
  LA: "Light armor",
  MA: "Medium armor",
  HA: "Heavy armor",
  S: "Shield",
  G: "Adventuring gear",
  AT: "Artisan's tools",
  T: "Tool",
  INS: "Musical instrument",
  GS: "Gaming set",
  SCF: "Spellcasting focus",
  P: "Potion",
  RD: "Rod",
  RG: "Ring",
  WD: "Wand",
  SC: "Scroll",
  FD: "Food and drink",
  TAH: "Tack and harness",
  MNT: "Mount",
  VEH: "Vehicle (land)",
  SHP: "Vehicle (water)",
  AIR: "Vehicle (air)",
  $: "Treasure",
  $A: "Art object",
  $G: "Gemstone",
  $C: "Coins",
  TG: "Trade good",
  OTH: "Other",
  EXP: "Explosive",
};
const PROPERTIES: Record<string, string> = {
  "2H": "Two-Handed",
  A: "Ammunition",
  AF: "Ammunition",
  BF: "Burst Fire",
  F: "Finesse",
  H: "Heavy",
  L: "Light",
  LD: "Loading",
  R: "Reach",
  RLD: "Reload",
  S: "Special",
  T: "Thrown",
  V: "Versatile",
};
const num = (v: unknown) => {
  const n = parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) ? Math.max(-30, Math.min(30, n)) : 0;
};

/** the community data format item bonus fields -> modifiers (applied while equipped/attuned; attack/damage only to this item). */
function itemModifiers(it: Raw) {
  const out: { target: "ac" | "save" | "attack" | "damage" | "spell-attack" | "spell-dc"; value: number }[] = [];
  const add = (target: (typeof out)[number]["target"], v: unknown) => num(v) && out.push({ target, value: num(v) });
  // Armor/shield bonusAc is already part of the armor's AC (armor.bonus); only other items add it as a modifier.
  if (!ARMOR_TYPE[code(it.type)]) add("ac", it.bonusAc);
  add("save", it.bonusSavingThrow);
  add("attack", it.bonusWeapon ?? it.bonusWeaponAttack);
  add("damage", it.bonusWeapon ?? it.bonusWeaponDamage);
  add("spell-attack", it.bonusSpellAttack);
  add("spell-dc", it.bonusSpellSaveDc);
  return out;
}

const ARMOR_TYPE: Record<string, "light" | "medium" | "heavy" | "shield"> = { LA: "light", MA: "medium", HA: "heavy", S: "shield" };
const RARITIES = new Set(["none", "common", "uncommon", "rare", "very rare", "legendary", "artifact", "varies", "unknown"]);

const code = (s: unknown) => String(s ?? "").split("|")[0];

/** Renders `{@tag text|source|display}` markup as plain text. `rename` maps lowercase names to SRD names. */
export function renderTags(text: unknown, rename: Map<string, string> = new Map()): string {
  // Data isn't always a plain string (e.g. spell lists with {entry: "..."} objects).
  if (typeof text !== "string") {
    if (text && typeof text === "object" && "entry" in (text as Raw)) return renderTags((text as Raw).entry, rename);
    return text == null ? "" : renderEntries(text, rename);
  }
  let out = text;
  for (let i = 0; i < 10; i++) {
    const next = out.replace(/\{@(\w+)\s?([^{}]*)\}/g, (_m, tag: string, body: string) => {
      const parts = body.split("|");
      switch (tag) {
        case "dc":
          return `DC ${parts[0]}`;
        // Stat block markup (2024 creatures).
        case "atkr":
        case "atk": {
          const kinds = parts[0].split(",").map((k) => (k.trim().startsWith("m") ? "Melee" : "Ranged"));
          return `${[...new Set(kinds)].join(" or ")} Attack Roll:`;
        }
        case "h":
          return "Hit: ";
        case "m":
          return "Miss: ";
        case "hom":
          return "Hit or Miss: ";
        case "actSave":
          return `${ABILITY_FULL[parts[0]] ?? parts[0]} Saving Throw:`;
        case "actSaveFail":
          return parts[0] ? `${parts[0]} Failure:` : "Failure:";
        case "actSaveSuccess":
          return "Success:";
        case "actSaveSuccessOrFail":
          return "Failure or Success:";
        case "actTrigger":
          return "Trigger:";
        case "actResponse":
          return "Response:";
        case "recharge":
          return parts[0] ? `(Recharge ${parts[0]}${parts[0] === "6" ? "" : "–6"})` : "(Recharge 6)";
        case "chance":
          return `${parts[0]} percent`;
        case "hit":
          return /^[+-]/.test(parts[0]) ? parts[0] : `+${parts[0]}`;
        case "scaledamage":
        case "scaledice":
          return parts[2] ?? parts[0];
        // {@quickref name|source|chapter|entry|display}: the third field is a chapter number, not display text.
        case "quickref":
          return parts[4] || parts[0];
        case "filter":
        case "book":
        case "adventure":
          return parts[0];
        case "b":
        case "bold":
        case "i":
        case "italic":
        case "u":
        case "s":
        case "note":
        case "dice":
        case "damage":
        case "d20":
          return parts[0];
        default: {
          const name = parts[2] || parts[0].replace(/\s*\[[^\]]*\]$/, "");
          return rename.get(name.toLowerCase()) ?? name;
        }
      }
    });
    if (next === out) break;
    out = next;
  }
  return out;
}

/** Renders the community data format `entries` (strings, nested sections, lists, tables) to plain text with light markdown. */
export function renderEntries(entries: unknown, rename?: Map<string, string>): string {
  const lines: string[] = [];
  const cell = (c: unknown): string => {
    if (c && typeof c === "object" && (c as Raw).type === "cell") {
      const r = (c as Raw).roll ?? {};
      return r.exact !== undefined ? String(r.exact) : `${r.min}–${r.max}`;
    }
    return typeof c === "string" ? renderTags(c, rename) : renderEntries(c, rename).replace(/\n+/g, " ");
  };
  const walk = (e: unknown, prefix = ""): void => {
    if (e == null) return;
    if (typeof e === "string") {
      lines.push(prefix + renderTags(e, rename));
      return;
    }
    if (Array.isArray(e)) {
      for (const x of e) walk(x, prefix);
      return;
    }
    const o = e as Raw;
    switch (o.type) {
      case "list":
        for (const item of o.items ?? []) {
          if (typeof item === "string") lines.push(`- ${renderTags(item, rename)}`);
          else if (item?.type === "item") {
            const body = item.entry ?? item.entries;
            const text = renderEntries(body, rename).replace(/\n+/g, " ");
            lines.push(`- ${item.name ? `**${renderTags(item.name, rename)}** ` : ""}${text}`);
          } else walk(item, "- ");
        }
        return;
      case "table":
        if (o.caption) lines.push(`**${renderTags(o.caption, rename)}**`);
        if (o.colLabels) {
          lines.push(`| ${o.colLabels.map(cell).join(" | ")} |`);
          lines.push(`|${o.colLabels.map(() => " --- ").join("|")}|`);
        }
        for (const row of o.rows ?? []) {
          const cells = Array.isArray(row) ? row : (row?.row ?? []);
          lines.push(`| ${cells.map(cell).join(" | ")} |`);
        }
        return;
      case "item":
        lines.push(`${prefix}${o.name ? `**${renderTags(o.name, rename)}** ` : ""}${renderEntries(o.entry ?? o.entries, rename)}`);
        return;
      default: {
        // entries, inset, section, quote, inline, ...
        const body = renderEntries(o.entries ?? o.entry ?? o.items ?? [], rename);
        if (o.name) lines.push(`**${renderTags(o.name, rename)}.** ${body}`);
        else if (body) lines.push(body);
      }
    }
  };
  walk(entries);
  return lines.filter(Boolean).join("\n").trim();
}

// ---------- helpers ----------

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

function castingTime(time: Raw[] = []): string {
  return time
    .map((t) => {
      const unit = t.unit === "bonus" ? "bonus action" : t.unit;
      return `${plural(t.number ?? 1, unit)}${t.condition ? `, ${renderTags(t.condition)}` : ""}`;
    })
    .join(" or ");
}

function range(r: Raw | undefined): string {
  if (!r) return "";
  const d = r.distance ?? {};
  const dist = ["self", "touch", "sight", "unlimited"].includes(d.type)
    ? d.type[0].toUpperCase() + d.type.slice(1)
    : d.amount !== undefined
      ? `${d.amount} ${d.type === "feet" ? "feet" : d.type}`
      : "";
  if (r.type === "point") return dist;
  if (r.type === "special") return "Special";
  return `Self (${d.amount}-${d.type === "feet" ? "foot" : d.type} ${r.type})`;
}

function duration(ds: Raw[] = []): { text: string; concentration: boolean } {
  let concentration = false;
  const text = ds
    .map((d) => {
      if (d.type === "instant") return "Instantaneous";
      if (d.type === "permanent") return d.ends?.includes("dispel") ? "Until dispelled" : "Permanent";
      if (d.type === "special") return "Special";
      const t = `${plural(d.duration?.amount ?? 1, d.duration?.type ?? "round")}`;
      if (d.concentration) concentration = true;
      return d.concentration ? `Concentration, up to ${t}` : d.duration?.upTo ? `Up to ${t}` : t;
    })
    .join(" or ");
  return { text, concentration };
}

/** SRD rename table (the book's name -> the SRD's, "somebody's tiny hut" -> "Tiny Hut"). */
export function srdRenames(lists: Raw[][], flag: "srd52" | "srd" = "srd52"): Map<string, string> {
  const m = new Map<string, string>();
  for (const list of lists) for (const x of list) if (typeof x[flag] === "string") m.set(x.name.toLowerCase(), x[flag]);
  return m;
}

const flagOf = (opts: ConvertOptions) => opts.flag ?? "srd52";
const keep = (x: Raw, opts: ConvertOptions) => !opts.srdOnly || !!x[flagOf(opts)];
const nameOf = (x: Raw, opts: ConvertOptions) => (opts.srdOnly && typeof x[flagOf(opts)] === "string" ? x[flagOf(opts)] : x.name);

// ---------- converters ----------

export function convertSpells(spells: Raw[], opts: ConvertOptions, rename: Map<string, string>): ConvertResult {
  const entities: Entity[] = [];
  let skipped = 0;
  for (const s of spells) {
    if (!keep(s, opts)) {
      skipped++;
      continue;
    }
    const name = nameOf(s, opts);
    const classes: Raw[] = opts.spellSources?.[s.source]?.[s.name]?.class ?? [];
    const classRefs = [
      ...new Set(
        classes
          .filter((c) => !opts.srdOnly || c.source === (opts.classSource ?? "XPHB"))
          .map((c) => slugify(c.name))
          .flatMap((c) => (opts.coreClasses.has(c) ? [`${opts.corePackId}:${c}`] : opts.localClasses?.has(c) ? [c] : [])),
      ),
    ];
    const comp = s.components ?? {};
    const m = comp.m;
    const dur = duration(s.duration);
    entities.push({
      kind: "spell",
      id: slugify(name),
      name,
      description: renderEntries(s.entries, rename),
      tags: [],
      level: s.level,
      school: SCHOOLS[s.school] ?? s.school ?? "",
      classRefs,
      castingTime: castingTime(s.time),
      range: range(s.range),
      components: (["v", "s", "m"] as const).filter((k) => comp[k]).map((k) => k.toUpperCase() as "V" | "S" | "M"),
      ...(m ? { material: renderTags(typeof m === "string" ? m : (m.text ?? ""), rename) } : {}),
      duration: dur.text,
      concentration: dur.concentration,
      ritual: !!s.meta?.ritual,
      ...(s.entriesHigherLevel ? { higherLevel: renderEntries(s.entriesHigherLevel, rename).replace(/^\*\*[^*]+\.\*\*\s*/, "") } : {}),
    });
  }
  return { entities, skipped, warnings: [] };
}

const listText = (v: unknown): string => {
  const xs = (Array.isArray(v) ? v : [v]).filter((x) => x !== undefined && x !== null).map((x) => (typeof x === "object" ? String((x as Raw).name ?? (x as Raw).type ?? "") : String(x)));
  return xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : (xs[0] ?? "");
};

/** Replaces "{#itemEntry Name|SRC}" lines with the shared template text, filling `{{item.x}}` from the item itself. */
export function expandItemEntries(entries: unknown, it: Raw, templates: Raw[] | undefined): unknown {
  if (!templates?.length) return entries;
  const fill = (x: unknown): unknown => {
    if (typeof x === "string") {
      return x.replace(/\{\{getFullImmRes item\.(\w+)\}\}/g, (_, k) => listText(it[k])).replace(/\{\{item\.(\w+)\}\}/g, (_, k) => listText(it[k]));
    }
    if (Array.isArray(x)) return x.map(fill);
    if (x && typeof x === "object") return Object.fromEntries(Object.entries(x as Raw).map(([k, v]) => [k, fill(v)]));
    return x;
  };
  const expand = (x: unknown): unknown[] => {
    if (typeof x === "string") {
      const m = x.match(/^\{#itemEntry ([^|}]+?)(?:\|([^}]+))?\}$/);
      if (!m) return [x];
      const name = m[1].trim().toLowerCase();
      const cands = templates.filter((t) => String(t.name).toLowerCase() === name);
      const t = cands.find((c) => c.source === (m[2] ?? it.source)) ?? cands.find((c) => c.source === it.source) ?? cands[0];
      return t ? ((fill(t.entriesTemplate) as unknown[]) ?? []) : [];
    }
    if (Array.isArray(x)) return [x.flatMap(expand)];
    if (x && typeof x === "object") {
      const o = x as Raw;
      return [{ ...o, ...(o.entries ? { entries: (expand(o.entries)[0] as unknown[]) ?? [] } : {}) }];
    }
    return [x];
  };
  return Array.isArray(entries) ? entries.flatMap(expand) : entries;
}

/** Items that copy another item (`_copy` + `_mod`): merges the base item's data and appends/prepends the extra entries. */
export function resolveItemCopies(items: Raw[]): Raw[] {
  const byKey = new Map(items.map((i) => [`${String(i.name).toLowerCase()}|${i.source}`, i]));
  const resolve = (it: Raw, depth = 0): Raw => {
    const c = it._copy as Raw | undefined;
    if (!c || depth > 5) return it;
    const base = byKey.get(`${String(c.name).toLowerCase()}|${c.source}`);
    if (!base) return it;
    const merged: Raw = { ...resolve(base, depth + 1) };
    delete merged.reprintedAs;
    delete merged.srd;
    delete merged.srd52;
    const { _copy: _c, ...own } = it;
    Object.assign(merged, own);
    for (const mod of [c._mod, it._mod].flatMap((m) => (m ? [m] : []))) {
      const e = mod.entries as Raw | undefined;
      if (!e) continue;
      const list = (Array.isArray(e) ? e : [e]) as Raw[];
      for (const op of list) {
        const extra = (Array.isArray(op.items) ? op.items : [op.items]).filter((x: unknown) => x !== undefined);
        if (op.mode === "appendArr") merged.entries = [...(merged.entries ?? []), ...extra];
        else if (op.mode === "prependArr") merged.entries = [...extra, ...(merged.entries ?? [])];
      }
    }
    delete merged._mod;
    return merged;
  };
  return items.map((i) => resolve(i));
}

export function convertItems(items: Raw[], opts: ConvertOptions, rename: Map<string, string>): ConvertResult {
  items = resolveItemCopies(items);
  const entities: Entity[] = [];
  let skipped = 0;
  for (const it of items) {
    if (!keep(it, opts)) {
      skipped++;
      continue;
    }
    const name = nameOf(it, opts);
    const t = code(it.type);
    const rarity = RARITIES.has(it.rarity) ? it.rarity : "unknown";
    const magic = rarity !== "none" && rarity !== "unknown";
    let itemType = ITEM_TYPES[t] ?? (it.wondrous ? "Wondrous item" : it.staff ? "Staff" : "Item");
    if (it.weaponCategory && (t === "M" || t === "R")) {
      itemType = `${it.weaponCategory[0].toUpperCase()}${it.weaponCategory.slice(1)} ${itemType.toLowerCase()}`;
    }
    if (it.wondrous && t && ITEM_TYPES[t]) itemType = `Wondrous item (${ITEM_TYPES[t].toLowerCase()})`;
    const dmg = it.dmg1 ? `${it.dmg1} ${DAMAGE[it.dmgType] ?? ""}`.trim() + (it.dmg2 ? ` (${it.dmg2} versatile)` : "") : undefined;
    const ac = it.ac !== undefined ? (t === "S" ? `+${it.ac}` : t === "LA" ? `${it.ac} + Dex modifier` : t === "MA" ? `${it.ac} + Dex modifier (max 2)` : String(it.ac)) : undefined;
    entities.push({
      kind: "item",
      id: `item-${slugify(name)}`,
      name,
      description: renderEntries(expandItemEntries(it.entries ?? [], it, opts.itemEntries), rename),
      tags: [],
      itemType,
      rarity,
      magic,
      attunement: it.reqAttune === true ? true : typeof it.reqAttune === "string" ? renderTags(it.reqAttune, rename) : false,
      ...(typeof it.weight === "number" ? { weight: it.weight } : {}),
      ...(typeof it.value === "number" ? { costCp: Math.round(it.value) } : {}),
      ...(dmg ? { damage: dmg } : {}),
      ...(ac ? { armorClass: ac } : {}),
      ...(({ arcane: { focus: "arcane" }, druid: { focus: "druidic" }, holy: { focus: "holy" } } as Record<string, object>)[it.scfType] ?? {}),
      ...(it.weapon || it.dmg1 || t === "M" || t === "R"
        ? it.dmg1
          ? {
              weapon: {
                category: it.weaponCategory === "simple" || it.weaponCategory === "martial" ? it.weaponCategory : "other",
                kind: t === "R" ? "ranged" : "melee",
                damage: String(it.dmg1),
                damageType: DAMAGE[it.dmgType] ?? "",
                ...(it.dmg2 ? { versatile: String(it.dmg2) } : {}),
                ...(it.range ? { range: String(it.range) } : {}),
                ...(typeof it.ammoType === "string" ? { ammo: code(it.ammoType) } : {}),
              },
            }
          : {}
        : {}),
      modifiers: itemModifiers(it),
      ...(typeof it.charges === "number" && it.charges > 0 ? { charges: { name: "Charges", max: Math.min(100, it.charges), recharge: RECHARGE[it.recharge] ?? "none" } } : {}),
      ...(CONSUMABLE_TYPES.has(t) ? { consumable: true } : {}),
      ...(it.ac !== undefined && ARMOR_TYPE[t]
        ? {
            armor: {
              type: ARMOR_TYPE[t],
              base: Number(it.ac),
              bonus: Math.max(0, Math.min(5, parseInt(String(it.bonusAc ?? "0"), 10) || 0)),
              ...(Number(it.strength) > 0 ? { strength: Number(it.strength) } : {}),
              ...(it.stealth === true ? { stealthDisadvantage: true } : {}),
            },
          }
        : {}),
      properties: (it.property ?? []).map((p: unknown) => PROPERTIES[code(typeof p === "string" ? p : (p as Raw)?.uid)]).filter(Boolean),
      ...(it.mastery?.[0] ? { mastery: code(typeof it.mastery[0] === "string" ? it.mastery[0] : it.mastery[0].uid) } : {}),
    });
  }
  return { entities, skipped, warnings: [] };
}

export function convertConditions(conditions: Raw[], opts: ConvertOptions, rename: Map<string, string>): ConvertResult {
  const entities: Entity[] = [];
  let skipped = 0;
  for (const c of conditions) {
    if (!keep(c, opts)) {
      skipped++;
      continue;
    }
    const name = nameOf(c, opts);
    entities.push({ kind: "condition", id: `condition-${slugify(name)}`, name, description: renderEntries(c.entries, rename), tags: [] });
  }
  return { entities, skipped, warnings: [] };
}

/** Languages (languages.json). `type` is the book's own group: standard, exotic, rare or secret. */
export function convertLanguages(languages: Raw[], opts: ConvertOptions, rename: Map<string, string>): ConvertResult {
  const entities: Entity[] = [];
  let skipped = 0;
  for (const l of languages) {
    if (!keep(l, opts)) {
      skipped++;
      continue;
    }
    const name = nameOf(l, opts);
    const speakers = [l.typicalSpeakers ?? []]
      .flat()
      .map((x: unknown) => renderTags(x, rename))
      .join(", ");
    const dialects = [l.dialects ?? []].flat().map(String).join(", ");
    const text = renderEntries(l.entries ?? [], rename);
    entities.push({
      kind: "language",
      id: `language-${slugify(name)}`,
      name,
      description: [text, dialects && `Dialects: ${dialects}.`].filter(Boolean).join("\n\n"),
      tags: [String(l.source)],
      category: typeof l.type === "string" && l.type ? l.type.toLowerCase().slice(0, 40) : "exotic",
      ...(typeof l.script === "string" && l.script ? { script: l.script } : {}),
      ...(speakers ? { speakers: speakers.slice(0, 300) } : {}),
    });
  }
  return { entities, skipped, warnings: [] };
}

const TIME_UNITS: Record<string, string> = { action: "Action", bonus: "Bonus Action", reaction: "Reaction", free: "Free", minute: "minute", hour: "hour" };

/** the community data format `time` (`[{ number, unit }]` or text) as readable text: "Action", "Bonus Action", "1 minute". */
export function timeText(time: unknown): string | undefined {
  if (!Array.isArray(time) || time.length === 0) return undefined;
  return time
    .map((t) => {
      if (typeof t === "string") return t;
      const unit = TIME_UNITS[t?.unit] ?? String(t?.unit ?? "");
      return t?.number && t.number !== 1 ? `${t.number} ${unit}s` : unit;
    })
    .join(" or ");
}

/**
 * Rules entries: actions (actions.json), skills (skills.json), senses (senses.json) and the rules
 * glossary (variantrules.json). Pass whichever arrays you have.
 */
export function convertRules(files: { action?: Raw[]; skill?: Raw[]; sense?: Raw[]; variantrule?: Raw[] }, opts: ConvertOptions, rename: Map<string, string>): ConvertResult {
  const entities: Entity[] = [];
  let skipped = 0;
  const groups: [Raw[] | undefined, "action" | "skill" | "sense" | "glossary"][] = [
    [files.action, "action"],
    [files.skill, "skill"],
    [files.sense, "sense"],
    [files.variantrule, "glossary"],
  ];
  for (const [list, category] of groups) {
    for (const r of list ?? []) {
      if (!keep(r, opts)) {
        skipped++;
        continue;
      }
      const name = nameOf(r, opts);
      const ability = typeof r.ability === "string" && ["str", "dex", "con", "int", "wis", "cha"].includes(r.ability) ? r.ability : undefined;
      entities.push({
        kind: "rule",
        id: `${category === "glossary" ? "rule" : category}-${slugify(name)}`,
        name,
        description: renderEntries(r.entries, rename),
        tags: [],
        category,
        ...(timeText(r.time) ? { time: timeText(r.time) } : {}),
        ...(ability ? { ability } : {}),
      } as Entity);
    }
  }
  return { entities, skipped, warnings: [] };
}

/** Lower number keeps the plain id when two kinds share one (e.g. background and feat "Athlete"). */
const ID_PRIORITY: Record<string, number> = {
  class: 0,
  subclass: 1,
  spell: 2,
  feat: 3,
  "optional-feature": 4,
  species: 5,
  background: 6,
  item: 7,
  condition: 8,
  language: 9,
  creature: 10,
  rule: 11,
  lore: 12,
};

/**
 * Removes same-kind duplicates (keeping the first; the community data format lists some entries in
 * several files), then makes ids unique across kinds: the lower-priority entity
 * gets a `kind-` prefix. Refs are pack-wide, so ids must not collide.
 */
export function dedupe<E extends { kind: string; id: string }>(entities: E[]): { entities: E[]; dropped: string[] } {
  const seen = new Set<string>();
  const dropped: string[] = [];
  const unique = entities.filter((e) => {
    const key = `${e.kind}:${e.id}`;
    if (seen.has(key)) {
      dropped.push(key);
      return false;
    }
    seen.add(key);
    return true;
  });
  const byPriority = [...unique].sort((a, b) => ID_PRIORITY[a.kind] - ID_PRIORITY[b.kind]);
  const taken = new Set<string>();
  const renamed = new Map<E, string>();
  for (const e of byPriority) {
    let id = e.id;
    if (taken.has(id)) id = `${e.kind}-${e.id}`;
    for (let n = 2; taken.has(id); n++) id = `${e.kind}-${e.id}-${n}`;
    taken.add(id);
    if (id !== e.id) renamed.set(e, id);
  }
  return { entities: unique.map((e) => (renamed.has(e) ? { ...e, id: renamed.get(e)! } : e)), dropped };
}

// ---------- creatures ----------

const SIZE_FULL: Record<string, string> = { T: "tiny", S: "small", M: "medium", L: "large", H: "huge", G: "gargantuan" };
const ALIGN: Record<string, string> = { L: "Lawful", N: "Neutral", C: "Chaotic", G: "Good", E: "Evil", U: "Unaligned", A: "Any alignment" };

/** Damage/condition lists can nest ({immune: [...], note}); flatten to readable strings. */
function flatList(list: unknown, rename: Map<string, string>): string[] {
  const out: string[] = [];
  const walk = (x: unknown) => {
    if (typeof x === "string") out.push(renderTags(x, rename));
    else if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === "object") {
      const o = x as Raw;
      const inner = o.immune ?? o.resist ?? o.vulnerable ?? o.conditionImmune;
      if (inner) {
        const sub = flatList(inner, rename).join(", ");
        out.push(`${o.preNote ? `${renderTags(String(o.preNote), rename)} ` : ""}${sub}${o.note ? ` ${renderTags(String(o.note), rename)}` : ""}`);
      } else if (o.special) out.push(renderTags(String(o.special), rename));
    }
  };
  walk(list);
  return out.map((s) => s.charAt(0).toUpperCase() + s.slice(1));
}

const named = (list: Raw[] | undefined, rename: Map<string, string>) =>
  (list ?? []).filter((x) => x && typeof x === "object").map((x) => ({ name: renderTags(String(x.name ?? ""), rename), description: renderEntries(x.entries ?? [], rename) }));

/** Monster spellcasting blocks -> a named text entry ("At will: ...; 1/day each: ..."). */
function spellcastingText(list: Raw[] | undefined, rename: Map<string, string>) {
  return (list ?? []).map((sc) => {
    const lines = [renderEntries(sc.headerEntries ?? [], rename)];
    const list = (v: unknown) =>
      [v]
        .flat()
        .map((x) => renderTags(x, rename))
        .join(", ");
    if (sc.will) lines.push(`At will: ${list(sc.will)}`);
    for (const [k, v] of Object.entries((sc.daily ?? {}) as Record<string, unknown>)) {
      lines.push(`${k.replace("e", "")}/day${k.endsWith("e") ? " each" : ""}: ${list(v)}`);
    }
    // Slot-based casters: spells by level ({"1": {slots: 4, spells: [...]}}).
    for (const [lvl, v] of Object.entries((sc.spells ?? {}) as Record<string, Raw>)) {
      lines.push(`${lvl === "0" ? "Cantrips" : `Level ${lvl}${v?.slots ? ` (${v.slots} slots)` : ""}`}: ${list(v?.spells ?? [])}`);
    }
    if (sc.footerEntries) lines.push(renderEntries(sc.footerEntries, rename));
    return { name: renderTags(String(sc.name ?? "Spellcasting"), rename), description: lines.filter(Boolean).join("\n") };
  });
}

export function convertCreatures(list: Raw[], opts: ConvertOptions, rename: Map<string, string>): ConvertResult {
  const entities: Entity[] = [];
  let skipped = 0;
  for (const m of list) {
    if (!keep(m, opts) || m._copy) {
      skipped++;
      continue;
    }
    const name = nameOf(m, opts);
    const ac = Array.isArray(m.ac) ? m.ac[0] : m.ac;
    const acValue = typeof ac === "number" ? ac : Number(ac?.ac ?? 10);
    const type = typeof m.type === "string" ? m.type : (m.type?.type ?? "creature");
    const cr = typeof m.cr === "string" ? m.cr : (m.cr?.cr ?? "0");
    const speed: Record<string, number> = {};
    for (const [k, v] of Object.entries((m.speed ?? {}) as Raw)) {
      const n = typeof v === "number" ? v : (v as Raw)?.number;
      if (typeof n === "number") speed[k] = n;
    }
    const sc = spellcastingText(m.spellcasting, rename);
    const sizes = (m.size ?? ["M"]).map((x: string) => SIZE_FULL[x]).filter(Boolean);
    entities.push({
      kind: "creature",
      id: `creature-${slugify(name)}`,
      name,
      description: "",
      tags: [
        String(m.source),
        ...(m.familiar ? ["familiar"] : []),
        ...(typeof m.type === "object" ? (m.type.tags ?? []).map((t: unknown) => (t && typeof t === "object" ? String((t as Raw).tag ?? "") : String(t))).filter(Boolean) : []),
      ],
      size: sizes.length ? sizes : ["medium"],
      creatureType: String(type).charAt(0).toUpperCase() + String(type).slice(1),
      alignment: (m.alignment ?? [])
        .map((a: unknown) => (typeof a === "string" ? (ALIGN[a] ?? a) : ""))
        .filter(Boolean)
        .join(" "),
      ac: Math.max(0, Math.min(40, acValue || 10)),
      ...(typeof ac === "object" && ac?.from ? { acNote: ac.from.map((x: string) => renderTags(x, rename)).join(", ") } : {}),
      hp: { average: Number(m.hp?.average ?? m.hp?.special ?? 1) || 1, formula: String(m.hp?.formula ?? "") },
      speed,
      abilities: { str: m.str ?? 10, dex: m.dex ?? 10, con: m.con ?? 10, int: m.int ?? 10, wis: m.wis ?? 10, cha: m.cha ?? 10 },
      saves: Object.fromEntries(Object.entries((m.save ?? {}) as Raw).map(([k, v]) => [k, String(v)])),
      skills: Object.fromEntries(
        Object.entries((m.skill ?? {}) as Raw)
          .filter(([, v]) => typeof v === "string")
          .map(([k, v]) => [k, String(v)]),
      ),
      senses: (m.senses ?? []).map((x: string) => renderTags(x, rename)),
      ...(typeof m.passive === "number" ? { passivePerception: m.passive } : {}),
      languages: (m.languages ?? []).map((x: string) => renderTags(x, rename)),
      cr: String(cr),
      defenses: {
        immune: flatList(m.immune, rename),
        resist: flatList(m.resist, rename),
        vulnerable: flatList(m.vulnerable, rename),
        conditionImmune: flatList(m.conditionImmune, rename),
      },
      traits: [...named(m.trait, rename), ...sc],
      actions: named(m.action, rename),
      bonusActions: named(m.bonus, rename),
      reactions: named(m.reaction, rename),
      legendaryActions: named(m.legendary, rename),
    });
  }
  return { entities, skipped, warnings: [] };
}
