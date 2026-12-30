/** A random table to read and roll: used in the compendium and on the campaign page. */
import { useState } from "react";
import { Dices } from "lucide-react";
import { resultsText } from "../core/bridge";
import type { ContentRegistry, IndexedEntity } from "../core/registry";
import { ownCopy, type RollableTable, rollTable, tableFromPack, type TableResult } from "../core/tables";
import { rollDie } from "./dice";
import { Button } from "./kit";
import { MentionText } from "./mentions";
import { msg, t } from "@/i18n";

const CATEGORY_NAMES: Record<string, string> = {
  loot: msg("Loot"),
  encounter: msg("Encounters"),
  name: msg("Names"),
  weather: msg("Weather"),
  event: msg("Events"),
  scene: msg("Scenes to play"),
  person: msg("People to meet"),
  twist: msg("Twists"),
  idea: msg("Ideas"),
  other: msg("Other"),
};
export const tableCategory = (id: string) => (CATEGORY_NAMES[id] ? t(CATEGORY_NAMES[id]) : id);

/** What a roll gave, one thing a line. */
export function TableResults({ results }: { results: TableResult[] }) {
  return (
    <ul aria-live="polite" aria-label={t("Result")} className="flex flex-col gap-1 rounded-lg border border-gold/50 bg-gold-wash/50 px-4 py-3">
      {results.length === 0 && <li className="text-ink-soft">{t("This table is empty.")}</li>}
      {results.map((r, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a result has no id, and the list is replaced whole
        <li key={i} className="flex items-baseline gap-2 font-serif text-lg">
          {r.rolled !== undefined && <span className="text-sm text-ink-soft tabular-nums">{r.rolled}</span>}
          <span className="min-w-0 break-words">{resultsText([r]) ? <MentionText text={resultsText([r])} /> : <span className="text-ink-soft">{t("No result for this number.")}</span>}</span>
        </li>
      ))}
    </ul>
  );
}

export function Rows({ table, registry }: { table: RollableTable; registry: ContentRegistry }) {
  return (
    <ol className="divide-y divide-line rounded-lg border border-line text-sm">
      {ownCopy(table, registry).rows.map((r, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: rows have no id and don't move
        <li key={i} className="flex gap-3 px-3 py-1.5">
          {table.dice && <span className="w-14 shrink-0 text-ink-soft tabular-nums">{r.to && r.to !== r.from ? `${r.from}–${r.to}` : r.from}</span>}
          <span className="min-w-0 break-words">
            <MentionText text={r.text} />
          </span>
        </li>
      ))}
    </ol>
  );
}

/** In the compendium: the rows, and a roll to read. */
export function TableRows({ e, registry }: { e: IndexedEntity<"table">; registry: ContentRegistry }) {
  const table = tableFromPack(e);
  const [results, setResults] = useState<TableResult[]>();
  return (
    <div className="mt-3 flex flex-col gap-3">
      <div>
        <Button size="sm" onClick={() => setResults(rollTable(table, registry, rollDie))}>
          <Dices /> {t("Roll")}
        </Button>
      </div>
      {results && <TableResults results={results} />}
      <Rows table={table} registry={registry} />
    </div>
  );
}
