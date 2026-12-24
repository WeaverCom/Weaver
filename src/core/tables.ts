/**
 * Random tables, from packs (schema.ts TableDef) or written by the GM for one campaign: loot, encounters, names,
 * weather… A row is found by the table's dice, or by weight when it has none; it can stand for an entry, bring
 * gold, roll dice inside its text ("{2d6} rats") and send you to another table.
 */
import type { Campaign, CampaignTable } from "./campaign";
import { parseDice, rollFormula, type Roller } from "./dice";
import { qualify, type ContentRegistry, type IndexedEntity } from "./registry";
import type { EntityInput, TableRow } from "./schema";

/** Categories Weaver has a word for; a table may name any other. */
export const TABLE_CATEGORIES = ["loot", "encounter", "name", "weather", "event", "other"] as const;

export type RollableTable = Pick<CampaignTable, "name" | "category" | "dice" | "rows"> & { key: string; packId?: string };
export const tableFromPack = (e: IndexedEntity<"table">): RollableTable => ({ key: e.ref, packId: e.packId, name: e.name, category: e.category, dice: e.dice, rows: e.rows });
export const tableFromCampaign = (x: CampaignTable): RollableTable => ({ ...x, key: x.id });
/** Every table at hand: the GM's own first. */
export const allTables = (c: Pick<Campaign, "tables">, reg: ContentRegistry): RollableTable[] => [
  ...c.tables.map(tableFromCampaign),
  ...reg
    .all("table")
    .map(tableFromPack)
    .sort((a, b) => a.name.localeCompare(b.name)),
];

/** One thing a roll brought. */
export interface TableResult {
  /** The table it came from. */
  table: string;
  text: string;
  ref?: string;
  quantity: number;
  gp: number;
  /** What the dice showed, on a table with dice. */
  rolled?: number;
}

/** A number written as dice or plainly; `otherwise` when it isn't either. */
function amount(text: string | undefined, roll: Roller, otherwise: number): number {
  if (!text?.trim()) return otherwise;
  if (/^\d+$/.test(text.trim())) return Number(text);
  const f = parseDice(text);
  return f ? Math.max(0, rollFormula(f, roll).total) : otherwise;
}
const withDice = (text: string, roll: Roller) => text.replace(/\{([^{}]{1,40})\}/g, (whole, dice: string) => (parseDice(dice) ? String(amount(dice, roll, 0)) : whole));

const covers = (r: TableRow, n: number) => r.from !== undefined && n >= r.from && n <= (r.to ?? r.from);

/** The row a roll lands on. A number no row covers gives none. */
export function pickRow(table: Pick<RollableTable, "dice" | "rows">, roll: Roller): { row?: TableRow; rolled?: number } {
  if (!table.rows.length) return {};
  const dice = table.dice ? parseDice(table.dice) : undefined;
  if (dice) {
    const rolled = rollFormula(dice, roll).total;
    return { row: table.rows.find((r) => covers(r, rolled)), rolled };
  }
  let n = roll(table.rows.reduce((sum, r) => sum + r.weight, 0));
  return { row: table.rows.find((r) => (n -= r.weight) <= 0) };
}

/** Tables send you to other tables this deep at most, and one roll brings this many things at most. */
const DEEPEST = 5;
const MOST = 100;

export function rollTable(table: RollableTable, reg: ContentRegistry, roll: Roller, depth = 0): TableResult[] {
  const { row, rolled } = pickRow(table, roll);
  if (!row) return rolled === undefined ? [] : [{ table: table.name, text: "", quantity: 1, gp: 0, rolled }];
  const own = (r: string) => (table.packId ? qualify(r, table.packId) : r);
  const out: TableResult[] = [];
  const entry = row.ref ? reg.get(own(row.ref)) : undefined;
  const text = withDice(row.text, roll) || entry?.name || row.ref || "";
  const gp = amount(row.gp, roll, 0);
  if (text || gp) out.push({ table: table.name, text, quantity: amount(row.quantity, roll, 1), gp, ...(entry ? { ref: entry.ref } : {}), ...(rolled !== undefined ? { rolled } : {}) });
  const next = row.table ? reg.getKind(own(row.table), "table") : undefined;
  if (next && depth < DEEPEST) for (let i = amount(row.times, roll, 1); i > 0 && out.length < MOST; i--) out.push(...rollTable(tableFromPack(next), reg, roll, depth + 1));
  return out.slice(0, MOST);
}

/** What's wrong with a table's dice and rows: numbers no row covers, or two do. Empty when all is well. */
export function tableGaps(table: Pick<RollableTable, "dice" | "rows">): { missing: number[]; twice: number[] } | "dice" | undefined {
  if (!table.dice) return undefined;
  const f = parseDice(table.dice);
  if (!f) return "dice";
  // Lowest and highest: every die on 1, every die on its highest face.
  const low = rollFormula(f, () => 1).total;
  const high = rollFormula(f, (die) => die).total;
  if (high - low > 10_000) return undefined;
  const missing: number[] = [];
  const twice: number[] = [];
  for (let n = low; n <= high; n++) {
    const hits = table.rows.filter((r) => covers(r, n)).length;
    if (!hits) missing.push(n);
    if (hits > 1) twice.push(n);
  }
  return missing.length || twice.length ? { missing, twice } : undefined;
}

/**
 * Rows from plain text, one result a line. "3x Goblins" is three times as likely; "1-20 Nothing" and "21: A ring"
 * are numbers on the dice. The table has dice when every line starts with numbers.
 */
export function rowsFromText(text: string): { rows: TableRow[]; dice?: string } {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const numbered = lines.map((l) => /^(\d{1,5})(?:\s*[-–]\s*(\d{1,5}))?(?:\s*[.:)]\s*|\s+)(.+)$/.exec(l));
  if (lines.length > 1 && numbered.every((m) => m)) {
    const rows = numbered.map((m) => ({ from: Number(m![1]), ...(m![2] ? { to: Number(m![2]) } : {}), weight: 1, text: m![3] }));
    const top = Math.max(...rows.map((r) => r.to ?? r.from));
    const dice = `1d${top}`;
    // "1 goblin", "3 wolves": counted things, not numbers on the dice, unless they cover every number.
    const marked = lines.some((l) => /^\d+\s*([-–]\s*\d+|[.:)])/.test(l));
    if (top <= 1000 && Math.min(...rows.map((r) => r.from)) === 1 && rows.every((r) => (r.to ?? r.from) >= r.from) && (marked || !tableGaps({ dice, rows }))) return { rows, dice };
  }
  return {
    rows: lines.map((l) => {
      const m = /^(\d{1,4})\s*[x×]\s+(.+)$/i.exec(l);
      return m && Number(m[1]) > 0 ? { weight: Number(m[1]), text: m[2] } : { weight: 1, text: l };
    }),
  };
}

/** The same, back as text to edit. */
export const textFromRows = (table: Pick<RollableTable, "dice" | "rows">) =>
  table.rows
    .map((r) => (table.dice && r.from !== undefined ? `${r.from}${r.to !== undefined && r.to !== r.from ? `-${r.to}` : ""} ${r.text}` : r.weight > 1 ? `${r.weight}x ${r.text}` : r.text))
    .join("\n");

/**
 * Rows typed again as text, with what a line can't say (the entry it stands for, dice for how many, the table it
 * leads to) kept from the row that had the same text before.
 */
export function editRows(before: TableRow[], text: string): { rows: TableRow[]; dice?: string } {
  const next = rowsFromText(text);
  const left = [...before];
  return {
    ...next,
    rows: next.rows.map((r) => {
      const i = left.findIndex((b) => b.text === r.text);
      if (i < 0) return r;
      const { ref, quantity, gp, table, times } = left.splice(i, 1)[0];
      return { ...r, ...Object.fromEntries(Object.entries({ ref, quantity, gp, table, times }).filter(([, v]) => v !== undefined)) };
    }),
  };
}

/** A pack's table as the GM's own, to change: every row gets words, and points at the pack's entries by full name. */
export function ownCopy(table: RollableTable, reg: ContentRegistry): CampaignTable {
  const full = (r: string | undefined) => (r && table.packId ? qualify(r, table.packId) : r);
  return {
    id: crypto.randomUUID(),
    name: table.name,
    category: table.category,
    ...(table.dice ? { dice: table.dice } : {}),
    rows: table.rows.map(({ gp, ...r }) => {
      const ref = full(r.ref);
      const inner = full(r.table);
      const words = r.text || (ref && reg.get(ref)?.name) || (gp ? `{${gp}} gp` : inner ? (reg.get(inner)?.name ?? "") : "") || "–";
      return { ...r, text: words, ...(ref ? { ref } : {}), ...(inner ? { table: inner } : {}), ...(gp && r.text ? { gp } : {}) };
    }),
  };
}

/** A campaign's table as a pack entry. */
export const tableToEntity = (x: CampaignTable): EntityInput => ({
  kind: "table",
  id:
    x.name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "table",
  name: x.name,
  description: "",
  tags: [],
  category: x.category,
  ...(x.dice ? { dice: x.dice } : {}),
  rows: x.rows,
});
