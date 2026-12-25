/**
 * Random tables for the GM: the campaign's own (typed one result a line) and the ones packs bring. Nothing is
 * rolled until the GM presses Roll; a result can then go to the loot, a handout, the world or a prepared fight.
 */
import { useState } from "react";
import { Copy, Dices, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { handoutToLoreEntry, resultsText, resultsToFight, resultsToLoot } from "../core/bridge";
import type { Campaign, CampaignTable, Handout } from "../core/campaign";
import { plainMentions } from "../core/mentions";
import type { ContentRegistry } from "../core/registry";
import type { EntityKind, Pack } from "../core/schema";
import { addEntry, allTables, editRows, ownCopy, rollTable, type RollableTable, TABLE_CATEGORIES, tableGaps, type TableResult, tableToEntity, textFromRows } from "../core/tables";
import type { StoredPack } from "../storage/db";
import { SaveToPack } from "./Bridge";
import { ask } from "./confirm";
import { rollDie } from "./dice";
import { Button, cx, Disclosure, Field, inputClass, SelectBox } from "./kit";
import { LookupPanel } from "./Lookup";
import { MentionArea } from "./mentions";
import { Rows, tableCategory, TableResults } from "./TableRows";
import { t } from "@/i18n";

/** What a roll can bring from the compendium. */
const ROLLABLE: EntityKind[] = ["item", "creature", "spell", "table"];
const MOST_ROWS = 1_000;

const numbers = (list: number[]) => (list.length > 8 ? `${list.slice(0, 8).join(", ")}…` : list.join(", "));

export function RandomTables({
  campaign: c,
  registry,
  packs,
  onSave,
  onSavePack,
}: {
  campaign: Campaign;
  registry: ContentRegistry;
  packs: StoredPack[];
  onSave: (c: Campaign) => void;
  onSavePack: (pack: Pack) => Promise<void>;
}) {
  const tables = allTables(c, registry);
  const [key, setKey] = useState(tables[0]?.key);
  const [query, setQuery] = useState("");
  const [last, setLast] = useState<{ key: string; results: TableResult[] } | null>(null);
  const table = tables.find((x) => x.key === key) ?? tables[0];
  const own = c.tables.find((x) => x.id === table?.key);
  const results = last && last.key === table?.key ? last.results : undefined;
  const found = tables.filter((x) => !query.trim() || `${x.name} ${tableCategory(x.category)}`.toLowerCase().includes(query.trim().toLowerCase()));
  const setTable = (patch: Partial<CampaignTable>) => own && onSave({ ...c, tables: c.tables.map((x) => (x.id === own.id ? { ...x, ...patch } : x)) });
  const add = (x: CampaignTable) => {
    onSave({ ...c, tables: [...c.tables, x] });
    setKey(x.id);
    setQuery("");
  };
  const handout = (list: TableResult[], source: RollableTable): Handout => ({
    id: crypto.randomUUID(),
    kind: "handout",
    title: source.name,
    body: resultsText(list),
    to: [],
    status: "open",
    hidden: true,
    updatedAt: new Date().toISOString(),
  });

  const row = (x: RollableTable) => (
    <li key={x.key}>
      <button
        type="button"
        aria-current={x.key === table?.key ? "true" : undefined}
        onClick={() => setKey(x.key)}
        className={cx("flex w-full items-baseline gap-2 rounded-lg px-2.5 py-1.5 text-left", x.key === table?.key ? "bg-indigo-wash font-medium text-indigo" : "hover:bg-sunken")}
      >
        <span className="min-w-0 flex-1 truncate">{x.name}</span>
        <span className="text-xs text-ink-soft">{tableCategory(x.category)}</span>
      </button>
    </li>
  );
  const newButton = (
    <Button size="sm" onClick={() => add({ id: crypto.randomUUID(), name: t("New table"), category: "other", rows: [] })}>
      <Plus /> {t("New table")}
    </Button>
  );
  if (!table)
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-ink-soft">{t("No tables yet. Write one, or add a pack that has some.")}</p>
        {newButton}
      </div>
    );
  return (
    <div className="@container">
      <div className="grid gap-5 @xl:grid-cols-[14rem_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-2">
          <input className={inputClass} aria-label={t("Search tables")} placeholder={t("Search tables…")} value={query} onChange={(e) => setQuery(e.target.value)} />
          <ul className="flex max-h-[24rem] flex-col gap-0.5 overflow-y-auto @max-xl:max-h-44">{found.map(row)}</ul>
          <div>{newButton}</div>
        </div>
        <section aria-label={table.name} className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {own ? (
              <input
                aria-label={t("Name")}
                className={cx(inputClass, "min-w-[min(12rem,100%)] flex-1 font-serif text-xl font-bold")}
                value={own.name}
                onChange={(e) => setTable({ name: e.target.value || own.name })}
              />
            ) : (
              <h4 className="min-w-0 flex-1 font-serif text-2xl font-bold break-words">{table.name}</h4>
            )}
            <Button variant="primary" onClick={() => setLast({ key: table.key, results: rollTable(table, registry, rollDie) })}>
              <Dices /> {t("Roll")}
            </Button>
          </div>

          {results && (
            <div className="flex flex-col gap-2">
              <TableResults results={results} />
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    onSave(resultsToLoot(c, results, registry));
                    toast.success(t("Added to the loot."));
                  }}
                >
                  {t("Add to the loot")}
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    onSave({ ...c, handouts: [...c.handouts, handout(results, table)] });
                    toast.success(t("Handout made, hidden until you share it."));
                  }}
                >
                  {t("Make a handout")}
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    onSave(
                      handoutToLoreEntry(c, { ...handout(results, table), title: (table.category === "name" ? plainMentions(resultsText(results)) : table.name).slice(0, 200) || table.name }).campaign,
                    );
                    toast.success(t("Added to the world."));
                  }}
                >
                  {t("Add to the world")}
                </Button>
                {results.some((r) => r.ref && registry.getKind(r.ref, "creature")) && (
                  <Button
                    size="sm"
                    onClick={() => {
                      onSave(resultsToFight(c, results, table.name, registry).campaign);
                      toast.success(t("Fight prepared. It's in Combat."));
                    }}
                  >
                    {t("Prepare as a fight")}
                  </Button>
                )}
              </div>
            </div>
          )}

          {own ? <OwnTable key={own.id} table={own} registry={registry} onChange={setTable} /> : <Rows table={table} registry={registry} />}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => add({ ...ownCopy(table, registry), name: own ? t("{name} (copy)", { name: table.name }) : table.name })}>
              <Copy /> {own ? t("Duplicate") : t("Copy to change it")}
            </Button>
            {own && (
              <>
                <SaveToPack packs={packs} ruleset={c.ruleset} make={() => tableToEntity(own)} onSavePack={onSavePack} label={t("Save to my pack")} />
                <Button
                  size="sm"
                  variant="quiet"
                  onClick={async () => {
                    if (await ask({ title: t("Delete {name}?", { name: own.name }), action: t("Delete"), danger: true })) onSave({ ...c, tables: c.tables.filter((x) => x.id !== own.id) });
                  }}
                >
                  <Trash2 /> {t("Delete")}
                </Button>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function OwnTable({ table, registry, onChange }: { table: CampaignTable; registry: ContentRegistry; onChange: (patch: Partial<CampaignTable>) => void }) {
  // What's typed stays as typed; the rows follow it.
  const [text, setText] = useState(() => textFromRows(table));
  const gaps = tableGaps(table);
  const categories = [...new Set([...TABLE_CATEGORIES, table.category])];
  return (
    <div className="flex flex-col gap-3">
      <Field
        label={t("Results, one a line")}
        hint={t("Start with numbers to use dice (1-3 Rain), or 3x to make one likelier. Dice in braces are rolled: {2d6} rats. Type # for something from the compendium, or @ for the world.")}
      >
        <MentionArea
          rows={10}
          className={cx(inputClass, "font-serif")}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const { rows, dice } = editRows(table.rows, e.target.value);
            onChange({ rows, dice });
          }}
        />
      </Field>
      {gaps && gaps !== "dice" && (
        <p className="text-sm text-madder">
          {[
            gaps.missing.length > 0 && t("No result for {numbers}.", { numbers: numbers(gaps.missing) }),
            gaps.twice.length > 0 && t("More than one result for {numbers}.", { numbers: numbers(gaps.twice) }),
          ]
            .filter(Boolean)
            .join(" ")}
        </p>
      )}
      {table.rows.length < MOST_ROWS && (
        <Disclosure summary={<span className="text-sm font-medium text-indigo">{t("Add from the compendium")}</span>}>
          <LookupPanel
            registry={registry}
            kinds={ROLLABLE}
            actionsFor={(e) => [
              {
                label: t("Add to the table"),
                run: () => {
                  const next = addEntry(table, e);
                  const line = textFromRows({ dice: next.dice, rows: next.rows.slice(-1) });
                  setText(text.trim() ? `${text.trimEnd()}\n${line}` : line);
                  onChange(next);
                  toast.success(t("{name} is in the table.", { name: e.name }));
                },
              },
            ]}
          />
        </Disclosure>
      )}
      <Field label={t("Category")} className="max-w-52">
        <SelectBox value={table.category} onValueChange={(category) => onChange({ category })} options={categories.map((x) => ({ value: x, label: tableCategory(x) }))} />
      </Field>
    </div>
  );
}
