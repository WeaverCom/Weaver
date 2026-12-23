import { EntryForm } from "./SchemaForm";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { authoringOf, bumpVersion, freeId, KIND_LABELS, newManifest, template, validateEntity, validatePack } from "../core/authoring";
import { ContentRegistry, type IndexedEntity } from "../core/registry";
import { type Pack, Slug, type Entity, type EntityKind, type PackManifest } from "../core/schema";
import { saveShared } from "./filePassword";
import { availableRulesets, DEFAULT_RULESET, packFitsRuleset, rulesetBases, rulesetName, type RulesetDef } from "../core/rulesets";
import { toast } from "sonner";
import { Scale, Sparkles } from "lucide-react";
import { NewRuleset } from "./NewRuleset";
import { WorkshopAssistant } from "./AssistantPanel";
import type { ProviderSettings } from "../agent/types";
import { db, type StoredPack } from "../storage/db";
import { EntityDetail } from "./EntityDetail";
import { backgroundGivesNothing } from "../core/character";
import { Button, cx, Field, inputClass, Note, SelectBox, Intro, usePaged, Paged } from "./kit";
import { ask } from "./confirm";
import { msg, t } from "@/i18n";
import { PageTitle } from "./Embroidery";
import { tr } from "@/i18n/rich";
import { UndoRedo } from "./UndoRedo";
import { useUndoHistory } from "./undoHistory";

interface Props {
  packs: StoredPack[];
  onChange: (packs: StoredPack[]) => void;
  /** The assistant's provider settings (it's optional; absent until a key is set). */
  assistant?: ProviderSettings;
}

const LICENSES = ["CC-BY-4.0", "CC-BY-SA-4.0", "CC0-1.0", "MIT", msg("All rights reserved")];

async function sha256(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Saves `value` a moment after it stops changing (and right away when the editor closes), so nothing
 * typed in the Workshop is lost. `save` is read at the moment it runs, so it always sees the latest pack.
 */
function useAutosave<T>(value: T, save: (v: T) => void, enabled: boolean, delay = 500) {
  const latest = useRef({ value, save, enabled });
  latest.current = { value, save, enabled };
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(() => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    if (latest.current.enabled) latest.current.save(latest.current.value);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the value changes; what to save is read from the ref
  useEffect(() => {
    if (!enabled) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      if (latest.current.enabled) latest.current.save(latest.current.value);
    }, delay);
  }, [value, enabled]);
  useEffect(() => flush, [flush]);
  return flush;
}

/** A text field (or box) that saves as you type. */
function AutoText({
  value,
  onSave,
  multiline,
  rows = 2,
  className,
  ...aria
}: {
  value: string;
  onSave: (v: string) => void;
  multiline?: boolean;
  rows?: number;
  className?: string;
  "aria-label"?: string;
  placeholder?: string;
}) {
  const [text, setText] = useState(value);
  const flush = useAutosave(text, onSave, text !== value);
  const props = { className: cx(inputClass, className), value: text, onBlur: flush, ...aria };
  return multiline ? <textarea {...props} rows={rows} onChange={(e) => setText(e.target.value)} /> : <input {...props} onChange={(e) => setText(e.target.value)} />;
}

/** Create and edit your own packs. Entries are edited as JSON with live schema checks and a preview. */
export function Workshop({ packs, onChange, assistant }: Props) {
  const [assistantOpen, setAssistantOpen] = useState(false);
  const emptyRegistry = useMemo(() => ContentRegistry.from([]), []);
  const authored = packs.filter((p) => p.source === "authored");
  const [selectedId, setSelectedId] = useState<string | null>(authored[0]?.pack.manifest.id ?? null);
  const [newId, setNewId] = useState("");
  const [newName, setNewName] = useState("");
  const rulesets = availableRulesets(packs.map((p) => p.pack.manifest));
  const [newRuleset, setNewRuleset] = useState(DEFAULT_RULESET);
  const current = authored.find((p) => p.pack.manifest.id === selectedId);
  const idTaken = packs.some((p) => p.pack.manifest.id === newId);
  const idValid = Slug.safeParse(newId).success && !idTaken;

  async function save(pack: Pack) {
    const existing = packs.find((p) => p.pack.manifest.id === pack.manifest.id);
    const stored: StoredPack = { pack, sha256: "authored", enabled: existing?.enabled ?? true, source: "authored", importedAt: new Date().toISOString() };
    await db.savePack(stored);
    onChange([...packs.filter((p) => p.pack.manifest.id !== pack.manifest.id), stored]);
  }

  const [makingRuleset, setMakingRuleset] = useState(false);

  async function createRuleset(pack: Pack) {
    await save(pack);
    setSelectedId(pack.manifest.id);
    setMakingRuleset(false);
    toast.success(t("{name} is ready. New characters can pick it as their rules.", { name: pack.manifest.name }));
  }

  async function create() {
    await save({ manifest: newManifest(newId, newName.trim() || newId, newRuleset), content: [] });
    setSelectedId(newId);
    setNewId("");
    setNewName("");
  }

  return (
    <div className="flex flex-col gap-6 md:h-full md:min-h-0">
      <header className="selvedge">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle emblem="hammer" className="flex-1">
            {t("Workshop")}
          </PageTitle>
          <Button variant="gold" onClick={() => setAssistantOpen(true)} title={t("The assistant can design packs and rulesets with you and propose them; you apply each change.")}>
            <Sparkles /> {t("Assistant")}
          </Button>
        </div>
        <Intro>
          {tr(
            "Make your own content pack: a subclass, a species, magic items, anything. Each entry is filled in on a form (or as JSON, if you prefer), checked as you type, and previewed exactly as players will see it. Your packs work like any other pack, and you can export one to share it (see {doc}).",
            { doc: <code>docs/PUBLISHING.md</code> },
          )}
        </Intro>
      </header>
      {/* Below the title, only this part scrolls; the page itself stays put. */}
      <div className="relative flex flex-col gap-6 md:-mx-1 md:min-h-0 md:flex-1 md:overflow-y-auto md:px-1 md:pb-4">
        <section className="flex flex-col gap-3 rounded-md border border-line bg-surface p-4">
          {authored.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-ink-soft">{t("Your packs:")}</span>
              {authored.map((p) => (
                <Button key={p.pack.manifest.id} size="sm" variant={p.pack.manifest.id === selectedId ? "primary" : "secondary"} onClick={() => setSelectedId(p.pack.manifest.id)}>
                  {p.pack.manifest.name}
                </Button>
              ))}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
            <Field label={t("Pack id")} hint={idTaken ? <span className="text-madder">{t("That id is taken.")}</span> : t("Lowercase letters, digits and dashes. It can't change later.")}>
              <input className={inputClass} aria-label={t("New pack id")} placeholder="my-homebrew" value={newId} onChange={(e) => setNewId(e.target.value.toLowerCase())} />
            </Field>
            <Field label={t("Name")} hint={t("What players see.")}>
              <input className={inputClass} aria-label={t("New pack name")} placeholder={t("My homebrew")} value={newName} onChange={(e) => setNewName(e.target.value)} />
            </Field>
            <Field label={t("Rules")} hint="&nbsp;">
              <SelectBox aria-label={t("Ruleset of the new pack")} value={newRuleset} onValueChange={setNewRuleset} options={rulesets.map((r) => ({ value: r.id, label: r.name }))} />
            </Field>
            <Button variant="primary" className="sm:mb-6" disabled={!idValid} onClick={create}>
              {t("New pack")}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <span className="text-sm text-ink-soft">{t("Or make rules of your own:")}</span>
            <Button size="sm" onClick={() => setMakingRuleset(true)}>
              <Scale /> {t("New ruleset")}
            </Button>
          </div>
          <NewRuleset open={makingRuleset} onOpenChange={setMakingRuleset} rulesets={rulesets} takenIds={packs.map((p) => p.pack.manifest.id)} onCreate={createRuleset} />
        </section>
        {assistantOpen && <WorkshopAssistant packs={packs} registry={emptyRegistry} settings={assistant} onSave={save} onClose={() => setAssistantOpen(false)} />}
        {current ? (
          <UndoablePackEditor key={current.pack.manifest.id} stored={current} packs={packs} onSave={save} rulesets={rulesets} />
        ) : (
          <p className="text-ink-soft">{authored.length ? t("Choose one of your packs above.") : t("Fill in an id and a name above to start your first pack.")}</p>
        )}
      </div>
    </div>
  );
}

type PackEditorProps = { stored: StoredPack; packs: StoredPack[]; onSave: (p: Pack) => Promise<void>; rulesets: RulesetDef[] };

/**
 * The pack editor with undo: every change to the pack can be taken back (Ctrl+Z, or the Undo button) and
 * done again (Ctrl+Shift+Z). Undoing redraws the editor, so its fields show the pack as it is again, on the
 * same entry.
 */
function UndoablePackEditor(props: PackEditorProps) {
  const pack = props.stored.pack;
  const [rev, setRev] = useState(0);
  const selected = useRef<string | null | undefined>(undefined);
  const history = useUndoHistory(pack.manifest.id, pack, (next) => {
    void props.onSave(next);
    setRev((n) => n + 1);
  });
  const onSave = (next: Pack) => {
    history.record(next);
    return props.onSave(next);
  };
  return (
    <PackEditor
      key={rev}
      {...props}
      onSave={onSave}
      startOn={selected.current}
      onSelect={(id) => (selected.current = id)}
      toolbar={<UndoRedo undo={history.undo} redo={history.redo} canUndo={history.canUndo} canRedo={history.canRedo} hint={t("Takes back the last change to this pack")} />}
    />
  );
}

function PackEditor({
  stored,
  packs,
  onSave,
  rulesets,
  startOn,
  onSelect,
  toolbar,
}: PackEditorProps & {
  /** Shown beside the first heading (Undo and Redo). */
  toolbar?: ReactNode;
  /** The entry to open first (after an undo, the one that was open); undefined: the first one. */
  startOn?: string | null;
  onSelect?: (id: string | null) => void;
}) {
  const pack = stored.pack;
  const m = pack.manifest;
  const [selected, setSelectedState] = useState<string | null>(startOn !== undefined ? startOn : (pack.content[0]?.id ?? null));
  const setSelected = (id: string | null) => {
    setSelectedState(id);
    onSelect?.(id);
  };
  // What an expansion of this ruleset may hold, and how to write one.
  const authoring = useMemo(() => authoringOf(m.ruleset, [...packs.filter((p) => p.pack.manifest.id !== m.id).map((p) => p.pack), pack]), [packs, pack, m.id, m.ruleset]);
  const KINDS = authoring.kinds;
  const [pickedKind, setAddKind] = useState<EntityKind>(authoring.firstKind);
  const addKind = KINDS.includes(pickedKind) ? pickedKind : authoring.firstKind;
  const [copyQuery, setCopyQuery] = useState("");
  const [exported, setExported] = useState<string | null>(null);
  // Other packs the user has enabled, used to check dependencies and references.
  const others = packs.filter((p) => p.enabled && p.pack.manifest.id !== m.id).map((p) => p.pack);
  const report = useMemo(() => validatePack(pack, others), [pack, others]);
  const publicPacks = packs.filter((p) => !p.private && p.pack.manifest.id !== m.id);

  const setManifest = (patch: Partial<PackManifest>) => onSave({ ...pack, manifest: { ...m, ...patch } });
  const setContent = (content: Entity[]) => onSave({ ...pack, content });

  const copyMatches = useMemo(() => {
    const q = copyQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    return publicPacks
      .filter((p) => packFitsRuleset(p.pack.manifest, m.ruleset))
      .flatMap((p) => p.pack.content.map((e) => ({ e, packId: p.pack.manifest.id })))
      .filter(({ e }) => KINDS.includes(e.kind) && e.name.toLowerCase().includes(q))
      .slice(0, 20);
  }, [copyQuery, publicPacks, m.ruleset, KINDS]);

  function addEntry(entry: Entity) {
    setContent([...pack.content, entry]);
    setSelected(entry.id);
  }

  async function exportPack() {
    const text = JSON.stringify(pack, null, 2);
    if (await saveShared(`${m.id}-${m.version}.json`, text, "weaver-pack")) setExported(await sha256(text));
  }

  const entry = pack.content.find((e) => e.id === selected);
  // The pack's entries in pages, turned to the one being edited.
  const entryPage = usePaged(pack.content, 10, { selected: pack.content.findIndex((e) => e.id === selected) });
  const card = "flex flex-col gap-3 rounded-md border border-line bg-surface p-4";
  return (
    <div className="flex flex-col gap-6">
      <section className={card}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-xl font-bold">{t("About this pack")}</h3>
          {toolbar}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("Name")}>
            <input className={inputClass} value={m.name} onChange={(e) => setManifest({ name: e.target.value || m.id })} />
          </Field>
          <Field label={t("Version")} hint={t("Raise it each time you share a new version, so others get the update.")}>
            <span className="flex flex-wrap items-center gap-1.5">
              <input className={cx(inputClass, "w-24")} value={m.version} readOnly aria-readonly />
              <Button size="sm" title={t("Fixes")} onClick={() => setManifest({ version: bumpVersion(m.version, "patch") })}>
                {t("Fix")}
              </Button>
              <Button size="sm" title={t("New content")} onClick={() => setManifest({ version: bumpVersion(m.version, "minor") })}>
                {t("Addition")}
              </Button>
              <Button size="sm" title={t("Changes that break characters")} onClick={() => setManifest({ version: bumpVersion(m.version, "major") })}>
                {t("Big change")}
              </Button>
            </span>
          </Field>
          <Field label={t("Authors")} hint={t("Separate names with commas.")}>
            <AutoText
              value={m.authors.join(", ")}
              onSave={(v) =>
                setManifest({
                  authors: v
                    .split(",")
                    .map((x) => x.trim())
                    .filter(Boolean),
                })
              }
            />
          </Field>
          <Field label={t("License")} hint={t("What others may do with your pack.")}>
            <SelectBox
              value={LICENSES.includes(m.license) ? m.license : "other"}
              onValueChange={(v) => v !== "other" && setManifest({ license: v })}
              options={[...LICENSES.map((l) => ({ value: l, label: t(l) })), { value: "other", label: t("Other…") }]}
            />
          </Field>
          <Field label={t("Rules edition")} hint={t('Any id works, such as a future "5e-2026" or your own system.')}>
            <AutoText value={m.ruleset} onSave={(v) => v.trim() && setManifest({ ruleset: v.trim().toLowerCase() })} />
          </Field>
          <Field label={t("Also works with")} hint={t("Other edition ids this pack fits, separated by commas.")}>
            <AutoText
              value={m.compatibleWith.join(", ")}
              onSave={(v) =>
                setManifest({
                  compatibleWith: v
                    .split(",")
                    .map((x) => x.trim().toLowerCase())
                    .filter(Boolean),
                })
              }
            />
          </Field>
        </div>
        <Field label={t("Description")} hint={t("Shown in the Packs list: say what's inside and who it's for.")}>
          <AutoText multiline value={m.description} onSave={(description) => setManifest({ description })} />
        </Field>
        <Field label={t("Attribution")} hint={t("Required by some licenses, for example when you copy SRD text.")}>
          <AutoText multiline value={m.attribution ?? ""} onSave={(v) => setManifest({ attribution: v || undefined })} />
        </Field>
        <fieldset>
          <legend className="text-sm font-medium">{t("Builds on")}</legend>
          <p className="mb-1 text-sm text-ink-soft">{t("Packs yours needs, for example the core rules when you add a subclass to a core class.")}</p>
          <div className="flex flex-col gap-1">
            {publicPacks.map((p) => {
              const id = p.pack.manifest.id;
              const on = id in m.dependencies;
              return (
                <label key={id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={on}
                    onChange={(e) => {
                      const deps = { ...m.dependencies };
                      if (e.target.checked) deps[id] = p.pack.manifest.version;
                      else delete deps[id];
                      setManifest({ dependencies: deps });
                    }}
                  />
                  {p.pack.manifest.name} {on && <span className="text-ink-soft">{t("version {version} or newer", { version: m.dependencies[id] })}</span>}
                </label>
              );
            })}
          </div>
        </fieldset>
      </section>

      {m.id === m.ruleset && (
        <RulesetCard
          manifest={m}
          rulesets={rulesets}
          system={pack.content.find((e) => e.kind === "system")}
          onChange={(rulesetInfo) => setManifest({ rulesetInfo })}
          onEditSystem={(id) => setSelected(id)}
        />
      )}

      <section className={card}>
        <h3 className="font-serif text-xl font-bold">{t("How to expand {ruleset}", { ruleset: rulesetName(m.ruleset) })}</h3>
        <p className="text-sm text-ink-soft">{t("An expansion is a pack for this ruleset. It can hold: {kinds}.", { kinds: KINDS.map((k) => t(KIND_LABELS[k]).toLowerCase()).join(", ") })}</p>
        <ol className="list-decimal pl-5 text-sm">
          {authoring.steps.map((step) => (
            <li key={step}>{t(step)}</li>
          ))}
        </ol>
        {m.id === m.ruleset && (
          <details className="rounded-md border border-line p-3">
            <summary className="cursor-pointer text-sm font-medium text-indigo">{t("Set the expansion rules of your ruleset")}</summary>
            <p className="my-2 text-sm text-ink-soft">
              {t("This pack defines the ruleset, so it decides what expansions of it may hold. Entries of other kinds are reported as errors in packs for this ruleset.")}
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {Object.keys(KIND_LABELS).map((k) => {
                const kind = k as EntityKind;
                const on = (m.authoring?.kinds ?? authoring.kinds).includes(kind);
                return (
                  <label key={kind} className="flex items-center gap-1.5 text-sm">
                    <input
                      type="checkbox"
                      className="size-4"
                      checked={on}
                      onChange={(e) => {
                        const cur = m.authoring?.kinds ?? authoring.kinds;
                        const kinds = e.target.checked ? [...cur, kind] : cur.filter((x) => x !== kind);
                        if (kinds.length) setManifest({ authoring: { steps: m.authoring?.steps ?? [], kinds } });
                      }}
                    />
                    {t(KIND_LABELS[kind])}
                  </label>
                );
              })}
            </div>
            <Field label={t("Steps to write an expansion")} hint={t("One step per line.")}>
              <AutoText
                multiline
                rows={4}
                value={(m.authoring?.steps ?? []).join("\n")}
                onSave={(v) =>
                  setManifest({
                    authoring: {
                      ...m.authoring,
                      steps: v
                        .split("\n")
                        .map((x) => x.trim())
                        .filter(Boolean),
                    },
                  })
                }
              />
            </Field>
            {m.authoring && (
              <Button size="sm" onClick={() => setManifest({ authoring: undefined })}>
                {t("Back to the defaults")}
              </Button>
            )}
          </details>
        )}
      </section>

      <section className={card}>
        <h3 className="font-serif text-xl font-bold">{t("Check and export")}</h3>
        {report.errors.length === 0 ? (
          <p className="text-sm">{report.warnings.length ? t("No errors. Some suggestions before you share it:") : t("No problems found. Ready to export.")}</p>
        ) : (
          <Note tone="error" title={t("Fix these before exporting")}>
            <ul className="list-disc pl-5 text-sm">
              {report.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Note>
        )}
        {report.warnings.length > 0 && (
          <ul className="list-disc pl-5 text-sm text-ink-soft">
            {report.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
        <p className="text-sm text-ink-soft">{t("You're responsible for the content of the packs you create and share.")}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" disabled={report.errors.length > 0} onClick={exportPack}>
            {t("Export pack (.json)")}
          </Button>
          {exported && (
            <span className="min-w-0 text-sm">{tr("Exported. Post this SHA-256 next to the file so people can check it: {hash}", { hash: <code className="break-all">{exported}</code> })}</span>
          )}
        </div>
      </section>

      <section className={card}>
        <h3 className="font-serif text-xl font-bold">{t("Entries ({n})", { n: pack.content.length })}</h3>
        <p className="text-sm text-ink-soft">{t("Start from a template, or copy an existing entry and change it. Your own packs and free packs can be copied; private packs can't.")}</p>
        <div className="flex flex-wrap gap-2">
          <SelectBox
            className="w-auto"
            aria-label={t("Kind of entry")}
            value={addKind}
            onValueChange={(v) => setAddKind(v as EntityKind)}
            options={KINDS.map((k) => ({ value: k, label: t(KIND_LABELS[k]) }))}
          />
          <Button
            onClick={() => {
              const draft = template(addKind, freeId(pack, `new-${addKind}`), { system: authoring.system, ruleset: m.ruleset }) as unknown;
              const v = validateEntity(draft);
              if (v.entity) addEntry(v.entity);
            }}
          >
            {t("Add from template")}
          </Button>
          <input
            className={cx(inputClass, "min-w-[min(14rem,100%)] flex-1")}
            aria-label={t("Copy an existing entry")}
            placeholder={t("Or search an entry to copy…")}
            value={copyQuery}
            onChange={(e) => setCopyQuery(e.target.value)}
          />
        </div>
        {copyMatches.length > 0 && (
          <Paged items={copyMatches} size={8} pageKey={copyQuery}>
            {(shown) => (
              <ul className="divide-y divide-line rounded-md border border-line">
                {shown.map(({ e, packId }) => (
                  <li key={`${packId}:${e.id}`} className="flex items-center gap-2 px-3 py-1.5">
                    <span className="min-w-0 flex-1">
                      {e.name}{" "}
                      <span className="text-sm text-ink-soft">
                        {KIND_LABELS[e.kind]} · {packs.find((p) => p.pack.manifest.id === packId)?.pack.manifest.name ?? packId}
                      </span>
                    </span>
                    <Button
                      size="sm"
                      onClick={() => {
                        addEntry({ ...structuredClone(e), id: freeId(pack, e.id), name: `${e.name} (copy)` } as Entity);
                        setCopyQuery("");
                      }}
                    >
                      {t("Copy")}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Paged>
        )}
        <div className="grid gap-4 lg:grid-cols-[14rem_1fr]">
          <div className="flex min-w-0 flex-col self-start rounded-md border border-line">
            <ul className="py-1">
              {pack.content.length === 0 && <li className="px-3 py-1 text-sm text-ink-soft">{t("No entries yet.")}</li>}
              {entryPage.shown.map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => setSelected(e.id)} className={cx("flex w-full flex-col px-3 py-1 text-left", e.id === selected ? "bg-indigo-wash" : "hover:bg-sunken")}>
                    <span className={cx("font-medium", e.id === selected && "text-indigo")}>{e.name}</span>
                    <span className="text-xs text-ink-soft">{KIND_LABELS[e.kind]}</span>
                  </button>
                </li>
              ))}
            </ul>
            {entryPage.pager}
          </div>
          {entry && (
            <EntryEditor
              key={entry.id}
              entry={entry}
              packId={m.id}
              others={others}
              siblings={pack.content.filter((e) => e.id !== entry.id)}
              onApply={(next) => setContent(pack.content.map((e) => (e.id === entry.id ? next : e)))}
              onDelete={() => {
                setContent(pack.content.filter((e) => e.id !== entry.id));
                setSelected(null);
              }}
            />
          )}
        </div>
      </section>
    </div>
  );
}

/** The ruleset a pack defines: its name, what it builds on, and its rules. Everything saves as you go. */
function RulesetCard({
  manifest: m,
  rulesets,
  system,
  onChange,
  onEditSystem,
}: {
  manifest: PackManifest;
  rulesets: RulesetDef[];
  system?: Entity;
  onChange: (info: NonNullable<PackManifest["rulesetInfo"]>) => void;
  onEditSystem: (entryId: string) => void;
}) {
  const info = m.rulesetInfo ?? {};
  const set = (patch: Partial<NonNullable<PackManifest["rulesetInfo"]>>) => {
    const next = { ...info, ...patch };
    for (const k of Object.keys(next) as (keyof typeof next)[]) if (next[k] === undefined || next[k] === "") delete next[k];
    onChange(next);
  };
  // It can build on any other ruleset, except one that already builds on it (that would go round in circles).
  const bases = rulesets.filter((r) => r.id !== m.id && !rulesetBases(r.id).includes(m.id));
  return (
    <section className="flex flex-col gap-3 rounded-md border border-indigo/40 bg-surface p-4">
      <h3 className="inline-flex items-center gap-2 font-serif text-xl font-bold">
        <Scale className="size-5 text-indigo" /> {t("This pack defines a ruleset")}
      </h3>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t("Ruleset name")} hint={t("What players pick for their characters.")}>
          <AutoText value={info.name ?? m.name} onSave={(name) => set({ name: name.trim() || undefined })} />
        </Field>
        <Field label={t("Builds on")} hint={t("Its packs work in this ruleset too.")}>
          <SelectBox
            value={info.basedOn ?? ""}
            onValueChange={(v) => set({ basedOn: v || undefined })}
            options={[{ value: "", label: t("Nothing: it stands alone") }, ...bases.map((r) => ({ value: r.id, label: t(r.name) }))]}
          />
        </Field>
        <Field label={t("Ability increases at creation")}>
          <SelectBox
            value={info.abilityIncreases ?? ""}
            onValueChange={(v) => set({ abilityIncreases: (v || undefined) as "background" | "species" | undefined })}
            options={[
              { value: "", label: info.basedOn ? t("Like the ruleset it builds on") : t("From the background") },
              { value: "background", label: t("From the background") },
              { value: "species", label: t("From the species") },
            ]}
          />
        </Field>
      </div>
      {system ? (
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
          {t("Its game system (stats, dice, health, skills, steps and sheet) is the entry {name}.", { name: system.name })}
          <Button size="sm" onClick={() => onEditSystem(system.id)}>
            {t("Edit the game system")}
          </Button>
        </p>
      ) : (
        !info.basedOn && <p className="text-sm text-ink-soft">{t("It has no game system yet: add a Game system entry below, or make it build on another ruleset.")}</p>
      )}
    </section>
  );
}

function EntryEditor({
  entry,
  packId,
  others,
  siblings,
  onApply,
  onDelete,
}: {
  entry: Entity;
  packId: string;
  others: Pack[];
  siblings: Entity[];
  onApply: (e: Entity) => void;
  onDelete: () => void;
}) {
  const [mode, setMode] = useState<"form" | "json">("form");
  const [draft, setDraft] = useState<Record<string, unknown>>(() => structuredClone(entry) as unknown as Record<string, unknown>);
  const [text, setText] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);
  const parsed = useMemo(() => validateEntity(draft), [draft]);
  /** Everything a reference can point to: the user's other packs and the rest of this one. */
  const refRegistry = useMemo(() => {
    try {
      return ContentRegistry.from([...others, { manifest: { ...others[0]?.manifest, id: packId, name: packId, version: "0.0.0", dependencies: {} } as PackManifest, content: siblings }]);
    } catch {
      try {
        return ContentRegistry.from(others);
      } catch {
        return undefined;
      }
    }
  }, [others, packId, siblings]);
  // Preview against the user's packs so references (classRef, featRef...) resolve.
  const livePreview = useMemo(() => {
    if (!parsed.entity) return undefined;
    try {
      const reg = ContentRegistry.from([...others, { manifest: { ...others[0]?.manifest, id: packId, name: packId, version: "0.0.0", dependencies: {} } as PackManifest, content: [parsed.entity] }]);
      return { reg, e: reg.get(`${packId}:${parsed.entity.id}`) as IndexedEntity };
    } catch {
      return undefined;
    }
  }, [parsed, others, packId]);
  // While the draft is invalid, keep showing the last valid preview instead of blanking it.
  const lastPreview = useRef(livePreview);
  if (livePreview) lastPreview.current = livePreview;
  const preview = livePreview ?? lastPreview.current;
  const dirty = JSON.stringify(parsed.entity ?? draft) !== JSON.stringify(entry);
  const errors = jsonError ? [jsonError, ...parsed.errors] : parsed.errors;
  // Saves by itself a moment after each change, whenever the entry is valid.
  const valid = !!parsed.entity && !jsonError;
  useAutosave(parsed.entity, (e) => e && onApply(e), valid && dirty);
  /** How the entry was when it was opened, for "Undo changes". */
  const [opened] = useState(entry);
  const changedSinceOpen = JSON.stringify(parsed.entity ?? draft) !== JSON.stringify(opened);

  function show(next: "form" | "json") {
    if (next === "json") {
      setText(JSON.stringify(draft, null, 2));
      setJsonError(null);
    }
    setMode(next);
  }

  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-3">
        <div role="tablist" aria-label={t("How to edit")} className="flex w-fit gap-1 rounded-xl bg-sunken p-1">
          {(["form", "json"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => show(m)}
              className={cx("rounded-lg px-3 py-1.5 text-sm font-medium transition-colors", mode === m ? "bg-card text-indigo shadow-sm" : "text-ink-soft hover:text-ink")}
            >
              {m === "form" ? t("Form") : t("Advanced: JSON")}
            </button>
          ))}
        </div>
        {mode === "form" ? (
          <EntryForm kind={entry.kind} value={draft} onChange={setDraft} registry={refRegistry} />
        ) : (
          <>
            <p className="text-sm text-ink-soft">{t("The same entry as data, for people who like to edit it directly. Changes here show up in the form.")}</p>
            <textarea
              aria-label={t("Entry JSON")}
              className={cx(inputClass, "font-mono text-sm leading-snug")}
              rows={24}
              spellCheck={false}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                try {
                  const v = JSON.parse(e.target.value);
                  if (v && typeof v === "object" && !Array.isArray(v)) {
                    setDraft(v as Record<string, unknown>);
                    setJsonError(null);
                  } else setJsonError(t("An entry must be an object."));
                } catch (err) {
                  setJsonError(t("Not valid JSON: {error}", { error: err instanceof Error ? err.message : String(err) }));
                }
              }}
            />
          </>
        )}
        {entry.kind === "background" && backgroundGivesNothing(draft) && (
          <Note tone="warn" title={t("This background gives nothing yet")}>
            {t("A character who takes it gets no feature, skills, tools, ability increases or feat. Add at least one so it does something at the table.")}
          </Note>
        )}
        {errors.length > 0 && (
          <Note tone="error" title={t("Not saved yet: fix these")}>
            <ul className="list-disc pl-5 text-sm">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Note>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink-soft" role="status">
            {!valid ? t("Not saved") : dirty ? t("Saving…") : t("Saved")}
          </span>
          <Button
            onClick={() => {
              setDraft(structuredClone(opened) as unknown as Record<string, unknown>);
              setText(JSON.stringify(opened, null, 2));
              setJsonError(null);
            }}
            disabled={!changedSinceOpen}
            title={t("Back to how it was when you opened it")}
          >
            {t("Undo changes")}
          </Button>
          <Button
            variant="danger"
            className="ml-auto"
            onClick={async () => (await ask({ title: t("Delete {name}?", { name: entry.name }), body: t("It is removed from this pack."), action: t("Delete entry"), danger: true })) && onDelete()}
          >
            {t("Delete entry")}
          </Button>
        </div>
      </div>
      {preview?.e && (
        <div className="min-w-0 rounded-md border border-line p-4">
          <p className="mb-2 text-sm text-ink-soft">
            {t("Preview: how players will see it")}
            {!livePreview && ` ${t("(last valid version; fix the errors to update)")}`}
          </p>
          <EntityDetail e={preview.e} registry={preview.reg} />
        </div>
      )}
    </div>
  );
}
