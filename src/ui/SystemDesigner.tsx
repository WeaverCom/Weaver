/**
 * The designer for a game system: ready-made pieces to add, one tab for each part of the game, the options
 * players choose from (classes, spells, perks), and the finished sheet beside it to try straight away. The
 * forms are the entry form (SchemaForm) limited to the fields of each tab.
 */
import { useMemo, useRef, useState } from "react";
import { Check, ChevronRight, Plus, RotateCcw, Trash2 } from "lucide-react";
import { newCharacter, type Character } from "../core/character";
import { ContentRegistry } from "../core/registry";
import { Entity, type Pack, type PackManifest } from "../core/schema";
import { checkSystem, systemModel, type SystemEntry } from "../core/system";
import { addBlock, hasBlock, SYSTEM_BLOCKS, type System } from "../core/systemBlocks";
import { freeId, validateEntity } from "../core/authoring";
import { idFor } from "../core/rulesetMaker";
import { DiceTray } from "./DiceTray";
import { EntryForm, type SystemCtx } from "./SchemaForm";
import { SystemTryOut } from "./SystemView";
import { useAutosave } from "./useAutosave";
import { Button, cx, inputClass, Note, Tabs } from "./kit";
import { msg, t } from "@/i18n";

type Raw = Record<string, unknown>;
type Feat = Extract<Entity, { kind: "feat" }>;

const registryOf = (packId: string, others: Pack[], content: Entity[]) => {
  const manifest = { ...others[0]?.manifest, id: packId, name: packId, version: "0.0.0", ruleset: packId, compatibleWith: [], dependencies: {} } as unknown as PackManifest;
  try {
    return ContentRegistry.from([...others, { manifest, content }]);
  } catch {
    try {
      return ContentRegistry.from([{ manifest, content }]);
    } catch {
      return undefined;
    }
  }
};

/** What an entry's form needs to know about the game system it's for. */
export function useSystemCtx(system: System | undefined, registry: ContentRegistry | undefined, packId: string): SystemCtx | undefined {
  return useMemo(() => {
    if (!system) return undefined;
    const sys = { ...system, packId, ref: `${packId}:${system.id}` } as SystemEntry;
    return { sys, vars: systemModel(newCharacter("Sample", packId), sys, registry).vars };
  }, [system, registry, packId]);
}

const TABS: [string, string][] = [
  ["pieces", msg("Start")],
  ["stats", msg("Stats")],
  ["derived", msg("Numbers")],
  ["tracks", msg("Tracks")],
  ["rolls", msg("Rolls")],
  ["goals", msg("Goals")],
  ["choices", msg("Choices")],
  ["skills", msg("Skills")],
  ["levels", msg("Levels")],
  ["fields", msg("Fields")],
  ["sheet", msg("Sheet")],
  ["table", msg("GM's table")],
];

const METHOD_FIELDS: Record<string, string[]> = { array: ["statArray"], pool: ["statBudget", "statBudgetFormula"], roll: ["statDice"], free: [] };

const INTRO: Record<string, string> = {
  stats: msg("The numbers a character is made of."),
  derived: msg("Numbers worked out from others, like Defense."),
  tracks: msg("What goes up and down in play, and the rests that bring it back."),
  rolls: msg("Buttons on the sheet: dice, or actions that only spend and change tracks."),
  goals: msg("What characters work towards, bit by bit: a vow, a journey, a fight. Rolls can be made on one."),
  choices: msg("What players pick: classes, ancestries, spells, perks. Each option can change numbers and cost something to use."),
  skills: msg("Things a character trains, and the roll they all share."),
  levels: msg("Leave out if characters don't level."),
  fields: msg("Boxes the player fills in: text, choices, ticks, counters."),
  sheet: msg("Empty lists mean Weaver lays it out for you."),
  table: msg("What the GM sees in fights and in the party table."),
};

function fieldsOf(tab: string, draft: Raw): string[] {
  switch (tab) {
    case "pieces":
      return ["name", "description", "uses"];
    case "stats":
      return ["statMethod", ...(METHOD_FIELDS[String(draft.statMethod ?? "pool")] ?? []), "stats"];
    case "tracks":
      return ["tracks", "rests"];
    case "skills":
      return ["skills", "skillRanks", "skillRoll"];
    case "choices":
      return ["groups"];
    case "sheet":
      return ["sections", "steps", "labels"];
    case "table":
      return ["combat", "tableSummary"];
    default:
      return [tab];
  }
}

export function SystemDesigner({
  draft,
  system,
  packId,
  others,
  siblings,
  onDraft,
  onAll,
}: {
  /** The system as it's being written. */
  draft: Raw;
  /** The last version of it without mistakes in its form. */
  system: System;
  packId: string;
  others: Pack[];
  /** The other entries of its pack. */
  siblings: Entity[];
  onDraft: (d: Raw) => void;
  /** Saves the system and the pack's other entries at once. */
  onAll: (system: System, siblings: Entity[]) => void;
}) {
  const [tab, setTab] = useState("pieces");
  const [sample, setSample] = useState<Character>(() => newCharacter(t("Someone new"), packId));
  const registry = useMemo(() => registryOf(packId, others, [...siblings, system]), [packId, others, siblings, system]);
  const sys = registry?.getKind(`${packId}:${system.id}`, "system");
  const ctx = useMemo<SystemCtx | undefined>(() => (sys ? { sys, vars: systemModel(sample, sys, registry).vars } : undefined), [sys, sample, registry]);
  const problems = useMemo(() => checkSystem(system), [system]);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Tabs scroll label={t("Parts of the game")} value={tab} onChange={setTab} options={TABS.map(([id, label]): [string, string] => [id, t(label)])} />
      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          {problems.length > 0 && (
            <Note tone="warn" title={t("To fix")}>
              <ul className="list-disc pl-5 text-sm">
                {problems.slice(0, 6).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </Note>
          )}
          {INTRO[tab] && <p className="text-sm text-ink-soft">{t(INTRO[tab])}</p>}
          {tab === "pieces" && (
            <section aria-label={t("Add a piece")} className="flex flex-col gap-2">
              <h4 className="font-serif text-lg font-bold">{t("Add a piece")}</h4>
              <p className="text-sm text-ink-soft">{t("Mix any of them; then change or remove whatever you like.")}</p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {SYSTEM_BLOCKS.map((b) => {
                  const has = hasBlock(system, siblings, b);
                  return (
                    <li key={b.id}>
                      <button
                        type="button"
                        disabled={has}
                        onClick={() => {
                          const next = addBlock(system, siblings, b);
                          onAll(next.system, [...siblings, ...next.entries]);
                        }}
                        className={cx(
                          "flex h-full w-full items-start gap-2 rounded-lg border px-3 py-2 text-left",
                          has ? "border-moss/40 bg-moss-wash/50" : "border-line hover:border-indigo/60 hover:bg-indigo-wash/50",
                        )}
                      >
                        {has ? <Check aria-hidden className="mt-1 size-4 shrink-0 text-moss" /> : <Plus aria-hidden className="mt-1 size-4 shrink-0 text-indigo" />}
                        <span className="min-w-0">
                          <span className="block font-medium">
                            {t(b.name)}
                            {has && <span className="sr-only"> ({t("added")})</span>}
                          </span>
                          <span className="block text-sm text-ink-soft">{t(b.description)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <EntryForm key={tab} kind="system" value={draft} onChange={onDraft} registry={registry} system={ctx} only={fieldsOf(tab, draft)} />
          {tab === "choices" && <Options system={system} siblings={siblings} registry={registry} ctx={ctx} onSiblings={(next) => onAll(system, next)} />}
        </div>
        <section aria-label={t("Try it")} className="flex min-w-0 flex-col gap-3 rounded-lg border border-indigo/40 bg-sunken/40 p-3 xl:sticky xl:top-2 xl:max-h-[80vh] xl:overflow-y-auto">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-serif text-lg font-bold">{t("Try it")}</h4>
            <Button size="sm" variant="quiet" onClick={() => setSample(newCharacter(t("Someone new"), packId))}>
              <RotateCcw /> {t("Start over")}
            </Button>
          </div>
          {registry && sys ? (
            <SystemTryOut character={sample} registry={registry} system={sys} onChange={setSample} />
          ) : (
            <p className="text-sm text-ink-soft">{t("Fix the mistakes to see the sheet.")}</p>
          )}
          <DiceTray checks={[]} onlyOpen />
        </section>
      </div>
    </div>
  );
}

/** The options of each group: features of this pack in the group's category. */
function Options({ system, siblings, registry, ctx, onSiblings }: { system: System; siblings: Entity[]; registry?: ContentRegistry; ctx?: SystemCtx; onSiblings: (next: Entity[]) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  // Saves of one option run later, from a timer: they must change the pack as it is then.
  const latest = useRef(siblings);
  latest.current = siblings;
  const change = (next: Entity[]) => {
    latest.current = next;
    onSiblings(next);
  };
  return (
    <>
      {system.groups.map((g) => {
        const options = siblings.filter((e): e is Feat => e.kind === "feat" && (!g.categories.length || (!!e.category && g.categories.includes(e.category))));
        return (
          <section key={g.id} aria-label={t("Options of {name}", { name: g.name })} className="flex flex-col gap-2">
            <h4 className="font-serif text-lg font-bold">{t("Options of {name}", { name: g.name })}</h4>
            {options.map((o) => (
              <div key={o.id} className="rounded-lg border border-line bg-surface">
                <div className="flex items-center gap-1 pr-1">
                  <button type="button" aria-expanded={open === o.id} onClick={() => setOpen(open === o.id ? null : o.id)} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-left">
                    <ChevronRight aria-hidden className={cx("size-4 shrink-0 text-ink-soft transition-transform", open === o.id && "rotate-90")} />
                    <span className="min-w-0 truncate font-medium">{o.name}</span>
                  </button>
                  <Button size="sm" variant="quiet" aria-label={t("Remove {name}", { name: o.name })} onClick={() => change(latest.current.filter((e) => e.id !== o.id))}>
                    <Trash2 />
                  </Button>
                </div>
                {open === o.id && (
                  <div className="border-t border-line p-3">
                    <OptionForm option={o} registry={registry} ctx={ctx} onSave={(next) => change(latest.current.map((e) => (e.id === next.id ? next : e)))} />
                  </div>
                )}
              </div>
            ))}
            <AddOption
              label={g.name}
              onAdd={(name) => {
                const id = freeId({ content: [...latest.current, system] }, idFor(name, [], "option"));
                const made = Entity.parse({ kind: "feat", id, name, description: "", tags: [], category: g.categories[0] ?? "general" });
                change([...latest.current, made]);
                setOpen(id);
              }}
            />
          </section>
        );
      })}
    </>
  );
}

function AddOption({ label, onAdd }: { label: string; onAdd: (name: string) => void }) {
  const [name, setName] = useState("");
  return (
    <form
      className="flex max-w-md gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        onAdd(name.trim());
        setName("");
      }}
    >
      <input
        className={inputClass}
        maxLength={120}
        aria-label={t("Name of the new option of {name}", { name: label })}
        placeholder={t("Name")}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Button type="submit" disabled={!name.trim()}>
        <Plus /> {t("Add")}
      </Button>
    </form>
  );
}

const OPTION_FIELDS = ["name", "description", "systemEffects", "systemUse", "systemRequires", "prerequisite", "systemCost", "repeatable"];

/** One option, saved a moment after each change while it has no mistakes. */
function OptionForm({ option, registry, ctx, onSave }: { option: Feat; registry?: ContentRegistry; ctx?: SystemCtx; onSave: (next: Entity) => void }) {
  const [draft, setDraft] = useState<Raw>(() => structuredClone(option) as unknown as Raw);
  const parsed = useMemo(() => validateEntity(draft), [draft]);
  useAutosave(parsed.entity, (e) => e && onSave(e), !!parsed.entity && JSON.stringify(parsed.entity) !== JSON.stringify(option));
  return (
    <div className="flex flex-col gap-3">
      <EntryForm kind="feat" value={draft} onChange={setDraft} registry={registry} system={ctx} only={OPTION_FIELDS} />
      {parsed.errors.length > 0 && (
        <Note tone="error" title={t("Not saved yet: fix these")}>
          {parsed.errors.join(" ")}
        </Note>
      )}
    </div>
  );
}
