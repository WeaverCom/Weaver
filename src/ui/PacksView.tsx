import { useState } from "react";
import { blockMessage, scanPack, scanValue, type Finding } from "../core/packSecurity";
import { isPrivatePack, LIMITS, PackImportError, type ImportedPack } from "../core/importPack";
import { importPackFile } from "../platform/packs";
import { convertDataFiles, isCommunityData } from "../core/formats/importCommunity";
import { Registries } from "./Registries";
import { availableRulesets, DEFAULT_RULESET, RULESETS, rulesetDef } from "../core/rulesets";
import { describeRole, isAdventurePack, packRole } from "../core/packRole";
import { db, type StoredPack } from "../storage/db";
import type { Pack } from "../core/schema";
import { Badge, Button, cx, Disclosure, inputClass, Note, SelectBox, Paged } from "./kit";
import { Play, Search } from "lucide-react";
import { openShared } from "./filePassword";
import { ask } from "./confirm";
import { Switch } from "@/components/ui/switch";
import { getLocale, msg, msgn, t, tn } from "@/i18n";
import { PageHeader } from "./panels";
import { tr } from "@/i18n/rich";

/** What each source label means, shown in the legend and as a tooltip on badges. */
const TRUST: Record<string, [label: string, tone: "official" | "private" | "community" | "yours", meaning: string]> = {
  official: [msg("Official"), "official", msg("Ships with Weaver, or signed with a key built into Weaver.")],
  private: [msg("Private"), "private", msg("Made on this device from your files. It never leaves this device and can't be published.")],
  community: [msg("Community"), "community", msg("Made by someone else and not reviewed. Only keep packs from people you trust.")],
  yours: [msg("Yours"), "yours", msg("Made by you in the Workshop.")],
};
const trustOf = (p: StoredPack) => (p.source === "bundled" || p.registry?.verifiedBy ? "official" : p.private ? "private" : p.source === "authored" ? "yours" : "community");

/** Plural labels for the content breakdown ("3 subclasses, 12 spells"). */
const KIND_PLURAL: Record<string, [string, string]> = {
  class: msgn("{n} class", "{n} classes"),
  subclass: msgn("{n} subclass", "{n} subclasses"),
  species: msgn("{n} species", "{n} species"),
  background: msgn("{n} background", "{n} backgrounds"),
  feat: msgn("{n} feat", "{n} feats"),
  "optional-feature": msgn("{n} class option", "{n} class options"),
  spell: msgn("{n} spell", "{n} spells"),
  item: msgn("{n} item", "{n} items"),
  creature: msgn("{n} creature", "{n} creatures"),
  condition: msgn("{n} condition", "{n} conditions"),
  language: msgn("{n} language", "{n} languages"),
  table: msgn("{n} random table", "{n} random tables"),
  system: msgn("{n} game system", "{n} game systems"),
  adventure: msgn("{n} adventure", "{n} adventures"),
};
function contentsOf(pack: Pack): [string, number, string[]][] {
  const by = new Map<string, string[]>();
  for (const e of pack.content) by.set(e.kind, [...(by.get(e.kind) ?? []), e.name]);
  return Object.keys(KIND_PLURAL)
    .filter((k) => by.has(k))
    .map((k) => [k, by.get(k)!.length, by.get(k)!.sort((a, b) => a.localeCompare(b))]);
}
const plural = (kind: string, n: number) => (KIND_PLURAL[kind] ? tn(n, ...KIND_PLURAL[kind]).trim() : `${n} ${kind}`);

interface Props {
  packs: StoredPack[];
  onChange: (packs: StoredPack[]) => void;
  /** Start a campaign from one of a pack's adventures (`pack:id`). */
  onPlay: (adventure: string) => void;
}

/** What the safety checks found worth a look. Dangerous files never get here: they are stopped at import. */
function SafetyReport({ findings }: { findings: Finding[] }) {
  const warns = findings.filter((f) => f.severity === "warn");
  if (warns.length === 0) {
    return <p className="mt-2 text-sm text-moss">{t("Safety checks passed: no scripts, hidden text or odd pictures found.")}</p>;
  }
  return (
    <div className="mt-2 rounded-md border border-gold/60 bg-gold-wash/50 p-3 text-sm">
      <p className="font-medium">{tn(warns.length, "The safety checks found {n} thing worth a look:", "The safety checks found {n} things worth a look:")}</p>
      <ul className="mt-1 list-disc pl-5">
        {warns.slice(0, 6).map((f, i) => (
          <li key={i}>
            <code className="text-xs">{f.where}</code> {f.message}
          </li>
        ))}
        {warns.length > 6 && <li>{t("…and {n} more.", { n: warns.length - 6 })}</li>}
      </ul>
    </div>
  );
}

/** Runs the safety checks again over everything installed, including packs added before the checks existed. */
function InstalledCheck({ packs }: { packs: StoredPack[] }) {
  const [report, setReport] = useState<{ name: string; findings: Finding[] }[] | null>(null);
  const run = () =>
    setReport(
      packs
        .map((p) => ({
          name: p.pack.manifest.name,
          findings: [...scanValue(p.pack, "", 100), ...scanPack(p.pack, { bundled: p.source === "bundled" })].filter((f) => f.severity === "block" || p.source !== "bundled"),
        }))
        .filter((r) => r.findings.length > 0),
    );
  return (
    <>
      <Button size="sm" onClick={run} title={t("Looks for scripts, hidden characters, odd links and ids that pose as official ones.")}>
        {t("Check installed packs for problems")}
      </Button>
      {report &&
        (report.length === 0 ? (
          <p className="w-full text-sm text-moss">{t("All {n} installed packs passed.", { n: packs.length })}</p>
        ) : (
          <ul className="flex w-full flex-col gap-2 text-sm">
            {report.map((r) => (
              <li key={r.name} className="rounded-md border border-line p-2">
                <p className="font-medium">{r.name}</p>
                <ul className="list-disc pl-5">
                  {r.findings.slice(0, 6).map((f, i) => (
                    <li key={i} className={f.severity === "block" ? "text-madder" : ""}>
                      <code className="text-xs">{f.where}</code> {f.message}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        ))}
    </>
  );
}

export function PacksView({ packs, onChange, onPlay }: Props) {
  const [query, setQuery] = useState("");
  const [rulesetFilter, setRulesetFilter] = useState("all");
  const [trustFilter, setTrustFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  /** Every ruleset any installed pack is for, custom ones included, named after the pack that defines them. */
  const editions = availableRulesets(
    packs.map((p) => ({
      id: p.pack.manifest.id,
      ruleset: p.pack.manifest.ruleset,
      compatibleWith: p.pack.manifest.compatibleWith,
      name: packRole(p.pack) === "ruleset" ? p.pack.manifest.name : undefined,
    })),
  );
  const [pending, setPending] = useState<(ImportedPack & { private?: boolean; summary?: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Several Weaver packs selected at once: reviewed together, imported with one click. */
  const [batch, setBatch] = useState<{ ok: (ImportedPack & { private: boolean })[]; failed: string[] } | null>(null);
  const [importing, setImporting] = useState(false);
  // Rulesets the data-file importer can target: those with a bundled core installed.
  const importTargets = RULESETS.filter((r) => r.dataFiles && r.corePackId && packs.some((p) => p.pack.manifest.id === r.corePackId));
  const [importRuleset, setImportRuleset] = useState(importTargets[0]?.id ?? DEFAULT_RULESET);

  async function onFiles(list: FileList) {
    setError(null);
    setPending(null);
    setBatch(null);
    const chosen = [...list];
    try {
      const files: File[] = [];
      for (const c of chosen) {
        const f = await openShared(c);
        if (f) files.push(f);
      }
      if (files.length === 0) return;
      if (files.length === 1 && !/\.json$/i.test(files[0].name)) {
        const one = await importPackFile(new Uint8Array(await files[0].arrayBuffer()), files[0].name);
        setPending({ ...one, private: isPrivatePack(one.pack) });
        return;
      }
      if (files.some((f) => /\.zip$/i.test(f.name))) {
        if (files.some((f) => !/\.zip$/i.test(f.name))) throw new PackImportError(t("Select either .zip packs or .json files, not both."));
        await reviewBatch(files);
        return;
      }
      const parsed: unknown[] = [];
      for (const f of files) {
        if (!/\.json$/i.test(f.name)) throw new PackImportError(t("{file}: select only .json files together", { file: f.name }));
        if (f.size > LIMITS.maxFileBytes) throw new PackImportError(t("{file} is too large", { file: f.name }));
        try {
          parsed.push(JSON.parse(await f.text()));
        } catch {
          throw new PackImportError(t("{file} is not valid JSON", { file: f.name }));
        }
      }
      const dataFiles = parsed.filter(isCommunityData);
      if (dataFiles.length === 0) {
        if (files.length > 1) {
          await reviewBatch(files);
          return;
        }
        const one = await importPackFile(new Uint8Array(await files[0].arrayBuffer()), files[0].name);
        setPending({ ...one, private: isPrivatePack(one.pack) });
        return;
      }
      if (dataFiles.length !== parsed.length) throw new PackImportError(t("Don't mix Weaver packs and data files in one import."));
      const core = packs.find((p) => p.pack.manifest.id === rulesetDef(importRuleset).corePackId)?.pack;
      if (!core) throw new PackImportError(t("The core SRD pack for that ruleset is missing. Restart Weaver to reinstall it."));
      const r = convertDataFiles(dataFiles, core);
      if (r.pack.content.length === 0) throw new PackImportError(t("Nothing new to import: everything in these files is already in the core."));
      const summary =
        Object.entries(r.counts)
          .map(([k, n]) => `${n} ${k}`)
          .join(", ") +
        (r.skipped ? ` ${t("(skipped {n} that are already in the core or have a newer version)", { n: r.skipped })}` : "") +
        (r.missingSpellClasses ? `. ${t("Tip: also select spells/sources.json so spells get their class lists.")}` : "") +
        (r.invalid.length
          ? `. ${t("Left out {n} incomplete entries ({examples}).", { n: r.invalid.length, examples: `${r.invalid.slice(0, 3).join("; ")}${r.invalid.length > 3 ? "; …" : ""}` })}`
          : "");
      const findings = [...scanValue(r.pack, "", 200), ...scanPack(r.pack)];
      const unsafe = blockMessage(findings, t("This conversion"));
      if (unsafe) throw new PackImportError(unsafe);
      setPending({ pack: r.pack, sha256: "local conversion", assets: {}, private: true, summary, findings });
    } catch (e) {
      setError(e instanceof PackImportError ? t(e.message) : t("Import failed: {error}", { error: String(e) }));
    }
  }

  /** Checks every selected Weaver pack (same safety checks as a single import) and shows one review for all of them. */
  async function reviewBatch(files: File[]) {
    const ok: (ImportedPack & { private: boolean })[] = [];
    const failed: string[] = [];
    for (const f of files) {
      try {
        const p = await importPackFile(new Uint8Array(await f.arrayBuffer()), f.name);
        if (ok.some((o) => o.pack.manifest.id === p.pack.manifest.id)) failed.push(t("{file}: same id as another selected pack ({id})", { file: f.name, id: p.pack.manifest.id }));
        else if (packs.some((x) => x.source === "bundled" && x.pack.manifest.id === p.pack.manifest.id)) failed.push(t("{file}: a bundled pack with this id already exists", { file: f.name }));
        else ok.push({ ...p, private: isPrivatePack(p.pack) });
      } catch (e) {
        failed.push(`${f.name}: ${e instanceof PackImportError ? t(e.message) : String(e)}`);
      }
    }
    if (ok.length === 0) throw new PackImportError(`${t("None of the selected packs can be imported:")}\n${failed.join("\n")}`);
    setBatch({ ok, failed });
  }

  async function confirmBatch() {
    if (!batch) return;
    setImporting(true);
    try {
      const stored: StoredPack[] = batch.ok.map((p) => ({
        pack: p.pack,
        sha256: p.sha256,
        enabled: true,
        source: "imported",
        private: p.private,
        importedAt: new Date().toISOString(),
      }));
      for (const s of stored) await db.savePack(s);
      const ids = new Set(stored.map((s) => s.pack.manifest.id));
      onChange([...packs.filter((p) => !ids.has(p.pack.manifest.id)), ...stored]);
      setBatch(null);
    } catch (e) {
      setError(t("Import failed: {error}", { error: String(e) }));
    } finally {
      setImporting(false);
    }
  }

  async function confirmImport() {
    if (!pending) return;
    const existing = packs.find((p) => p.pack.manifest.id === pending.pack.manifest.id);
    if (existing?.source === "bundled") {
      setError(t("A bundled pack with this id already exists."));
      return;
    }
    const stored: StoredPack = {
      pack: pending.pack,
      sha256: pending.sha256,
      enabled: true,
      source: "imported",
      private: pending.private,
      importedAt: new Date().toISOString(),
    };
    await db.savePack(stored);
    onChange([...packs.filter((p) => p.pack.manifest.id !== stored.pack.manifest.id), stored]);
    setPending(null);
  }

  async function toggle(p: StoredPack) {
    const next = { ...p, enabled: !p.enabled };
    await db.savePack(next);
    onChange(packs.map((x) => (x === p ? next : x)));
  }

  async function remove(p: StoredPack) {
    if (
      !(await ask({
        title: t("Remove {name}?", { name: p.pack.manifest.name }),
        body: t("Characters that use its content keep their choices, but the rules text disappears until you add the pack again."),
        action: t("Remove pack"),
        danger: true,
      }))
    )
      return;
    await db.deletePack(p.pack.manifest.id);
    onChange(packs.filter((x) => x !== p));
  }

  async function setEnabled(list: StoredPack[], enabled: boolean) {
    const changed = list.filter((p) => p.enabled !== enabled).map((p) => ({ ...p, enabled }));
    for (const p of changed) await db.savePack(p);
    const ids = new Map(changed.map((p) => [p.pack.manifest.id, p]));
    onChange(packs.map((p) => ids.get(p.pack.manifest.id) ?? p));
  }

  const q = query.trim().toLowerCase();
  const shown = [...packs]
    .filter((p) => rulesetFilter === "all" || p.pack.manifest.ruleset === rulesetFilter)
    .filter((p) => trustFilter === "all" || trustOf(p) === trustFilter)
    .filter((p) => roleFilter === "all" || packRole(p.pack) === roleFilter)
    .filter((p) => !q || `${p.pack.manifest.name} ${p.pack.manifest.description} ${p.pack.manifest.id}`.toLowerCase().includes(q))
    .sort((a, b) => Number(b.source === "bundled") - Number(a.source === "bundled") || a.pack.manifest.name.localeCompare(b.pack.manifest.name));
  const enabledCount = packs.filter((p) => p.enabled).length;
  const nameOf = (id: string) => packs.find((p) => p.pack.manifest.id === id)?.pack.manifest.name ?? id;

  return (
    <div className="flex flex-col gap-6 md:h-full md:min-h-0">
      <PageHeader page="packs" title={t("Content packs")} />
      {/* Below the title, only this part scrolls; the page itself stays put. */}
      <div className="relative flex flex-col gap-6 md:-mx-1 md:min-h-0 md:flex-1 md:overflow-y-auto md:px-1 md:pb-4">
        <section>
          <h3 className="font-serif text-xl font-bold">{t("Add packs")}</h3>
          <p className="mb-3 max-w-[72ch] text-sm text-ink-soft max-md:hidden">{t("Weaver packs (.zip or .json). You see what's in each before it's installed.")}</p>
          <div className="flex flex-wrap items-center gap-2 max-md:mt-2">
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md bg-ink px-3.5 py-1.5 font-bold text-ground hover:bg-ink/85">
              {t("Choose files…")}
              <input
                type="file"
                multiple
                accept=".json,.zip"
                className="sr-only"
                onChange={(e) => {
                  if (e.target.files?.length) onFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            <Button onClick={() => document.getElementById("find-packs")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
              <Search /> {t("Find packs online")}
            </Button>
          </div>
          <Disclosure className="mt-3" summary={<span className="font-bold">{t("Importing your own data files")}</span>}>
            <div className="flex max-w-[72ch] flex-col gap-2 text-sm">
              <p>
                {t(
                  "Select the JSON files together in one import. Weaver converts them on this device into a private pack, and only adds what the core doesn't already have (newer versions win over older ones).",
                )}
              </p>
              <ul className="list-disc pl-5">
                <li>{tr("Classes and subclasses: the files in {folder}, such as {example}", { folder: <code>data/class/</code>, example: <code>class-bard.json</code> })}</li>
                <li>
                  {tr("Species: {species}. Backgrounds: {backgrounds}. Feats: {feats}", {
                    species: <code>races.json</code>,
                    backgrounds: <code>backgrounds.json</code>,
                    feats: <code>feats.json</code>,
                  })}
                </li>
                <li>{tr("Spells: {spells}, plus {sources} for the class lists", { spells: <code>data/spells/spells-*.json</code>, sources: <code>spells/sources.json</code> })}</li>
                <li>
                  {tr("Items: {items} and {base}. Conditions: {conditions}", { items: <code>items.json</code>, base: <code>items-base.json</code>, conditions: <code>conditionsdiseases.json</code> })}
                </li>
              </ul>
              <label className="flex flex-wrap items-center gap-2">
                {t("These files are for")}
                <SelectBox
                  className="w-auto"
                  aria-label={t("Ruleset of the imported files")}
                  value={importRuleset}
                  onValueChange={setImportRuleset}
                  options={importTargets.map((r) => ({ value: r.id, label: t(r.name) }))}
                />
              </label>
              <p className="text-ink-soft">{t("You're responsible for the content you import. Private packs stay on this device.")}</p>
            </div>
          </Disclosure>
        </section>

        {error && (
          <Note tone="error" title={t("Couldn't import")} onDismiss={() => setError(null)}>
            <pre className="text-sm whitespace-pre-wrap">{error}</pre>
          </Note>
        )}

        {batch && (
          <section className="rounded-md border border-indigo/50 bg-indigo-wash p-4">
            <h3 className="font-serif text-xl font-bold">{tn(batch.ok.length, "Review {n} pack before importing", "Review {n} packs before importing")}</h3>
            {(() => {
              const updates = batch.ok.filter((p) => packs.some((x) => x.pack.manifest.id === p.pack.manifest.id)).length;
              const priv = batch.ok.filter((p) => p.private).length;
              const entries = batch.ok.reduce((n, p) => n + p.pack.content.length, 0);
              return (
                <ul className="mt-1 list-disc pl-5">
                  <li>{tn(entries, "{n} entry in total.", "{n} entries in total.")}</li>
                  {updates > 0 && <li>{tn(updates, "{n} replaces a pack you already have (same id).", "{n} replace a pack you already have (same id).")}</li>}
                  {priv > 0 && (
                    <li>
                      {tn(
                        priv,
                        "{n} is a private pack made from your own files: it stays on this device and can't be published.",
                        "{n} are private packs made from your own files: they stay on this device and can't be published.",
                      )}
                    </li>
                  )}
                </ul>
              );
            })()}
            {batch.ok.some((p) => !p.private) && <p className="mt-2 text-sm text-madder">{t("Includes community packs nobody has reviewed. Import only if you trust where they came from.")}</p>}
            <Disclosure className="mt-2" summary={<span className="font-medium">{t("What each pack contains")}</span>}>
              <Paged items={batch.ok} size={10}>
                {(shown) => (
                  <ul className="divide-y divide-line rounded-md border border-line bg-surface text-sm">
                    {shown.map((p) => (
                      <li key={p.pack.manifest.id} className="px-3 py-1.5">
                        <strong>{p.pack.manifest.name}</strong>{" "}
                        <span className="text-ink-soft">
                          v{p.pack.manifest.version}, {p.private ? t("private") : t("community")}, {packRole(p.pack) === "ruleset" ? t("ruleset") : t("expansion")}
                        </span>
                        <p className="text-ink-soft">
                          {contentsOf(p.pack)
                            .map(([k, n]) => plural(k, n))
                            .join(", ") || t("empty")}
                        </p>
                        <p className="truncate text-xs text-ink-soft" title={p.sha256}>
                          SHA-256 {p.sha256}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </Paged>
            </Disclosure>
            <SafetyReport findings={batch.ok.flatMap((p) => p.findings)} />
            {batch.failed.length > 0 && (
              <>
                <p className="mt-2 text-sm font-medium">{tn(batch.failed.length, "{n} file can't be imported and will be skipped:", "{n} files can't be imported and will be skipped:")}</p>
                <pre className="mt-1 text-sm whitespace-pre-wrap">{batch.failed.join("\n")}</pre>
              </>
            )}
            <div className="mt-3 flex gap-2">
              <Button variant="primary" disabled={importing} onClick={confirmBatch}>
                {importing ? t("Importing…") : tn(batch.ok.length, "Import {n} pack", "Import {n} packs")}
              </Button>
              <Button disabled={importing} onClick={() => setBatch(null)}>
                {t("Cancel")}
              </Button>
            </div>
          </section>
        )}

        {pending && (
          <section className="rounded-md border border-indigo/50 bg-indigo-wash p-4">
            <p className="text-sm text-ink-soft">{t("Review before importing")}</p>
            <h3 className="font-serif text-2xl font-bold">
              {pending.pack.manifest.name} <span className="text-base font-normal text-ink-soft">v{pending.pack.manifest.version}</span>
            </h3>
            {pending.pack.manifest.description && <p className="mt-1 max-w-[72ch]">{pending.pack.manifest.description}</p>}
            <dl className="mt-3 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-ink-soft">{t("Contains")}</dt>
              <dd>
                {contentsOf(pending.pack)
                  .map(([k, n]) => plural(k, n))
                  .join(", ") || t("nothing")}
              </dd>
              <dt className="text-ink-soft">{t("Rules")}</dt>
              <dd>{t(rulesetDef(pending.pack.manifest.ruleset).name)}</dd>
              <dt className="text-ink-soft">{t("Needs")}</dt>
              <dd>
                {Object.entries(pending.pack.manifest.dependencies)
                  .map(([k, v]) => t("{pack} {version} or newer", { pack: nameOf(k), version: v }))
                  .join(", ") || t("nothing else")}
              </dd>
              <dt className="text-ink-soft">{t("Authors")}</dt>
              <dd>{pending.pack.manifest.authors.join(", ") || t("not given")}</dd>
              <dt className="text-ink-soft">{t("License")}</dt>
              <dd>{pending.pack.manifest.license}</dd>
              <dt className="text-ink-soft">{t("Id")}</dt>
              <dd>
                <code>{pending.pack.manifest.id}</code>
              </dd>
              <dt className="text-ink-soft">{t("SHA-256")}</dt>
              <dd className="break-all">
                <code>{pending.sha256}</code>
              </dd>
            </dl>
            <p className="mt-2 text-sm font-medium">{t(describeRole(pending.pack).summary)}</p>
            {pending.summary && <p className="mt-2 text-sm">{pending.summary}</p>}
            <SafetyReport findings={pending.findings} />
            <p className={cx("mt-2 text-sm", pending.private ? "text-ink-soft" : "text-madder")}>
              {pending.private
                ? t("Private pack: made on this device from your files. It stays here and can't be published or shared from Weaver.")
                : t("Community pack: nobody has reviewed it. Compare the SHA-256 with the one the author publishes, and import only if you trust the source.")}
            </p>
            <div className="mt-3 flex gap-2">
              <Button variant="primary" onClick={confirmImport}>
                {t("Import this pack")}
              </Button>
              <Button onClick={() => setPending(null)}>{t("Cancel")}</Button>
            </div>
          </section>
        )}

        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-serif text-xl font-bold">{t("Installed")}</h3>
            <p className="text-sm text-ink-soft">{tn(packs.length, "{n} pack, {on} turned on", "{n} packs, {on} turned on", { on: enabledCount })}</p>
          </div>
          <Disclosure summary={<span className="text-sm font-bold">{t("What the labels mean")}</span>}>
            <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              {Object.entries(TRUST).map(([k, [label, tone, meaning]]) => (
                <div key={k} className="flex items-baseline gap-2">
                  <dt>
                    <Badge tone={tone}>{t(label)}</Badge>
                  </dt>
                  <dd className="text-ink-soft">{t(meaning)}</dd>
                </div>
              ))}
            </dl>
          </Disclosure>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className={cx(inputClass, "min-w-[12rem] flex-1")}
              placeholder={t("Search packs by name…")}
              aria-label={t("Search packs")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <SelectBox
              className="w-auto"
              aria-label={t("Rules edition")}
              value={rulesetFilter}
              onValueChange={setRulesetFilter}
              options={[{ value: "all", label: t("All editions") }, ...editions.map((r) => ({ value: r.id, label: t(r.name) }))]}
            />
            <SelectBox
              className="w-auto"
              aria-label={t("Kind of pack")}
              value={roleFilter}
              onValueChange={setRoleFilter}
              options={[
                { value: "all", label: t("Rulesets and expansions") },
                { value: "ruleset", label: t("Rulesets and game systems") },
                { value: "expansion", label: t("Expansions") },
              ]}
            />
            <SelectBox
              className="w-auto"
              aria-label={t("Source")}
              value={trustFilter}
              onValueChange={setTrustFilter}
              options={[{ value: "all", label: t("All sources") }, ...Object.entries(TRUST).map(([k, [label]]) => ({ value: k, label: t(label) }))]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Button size="sm" disabled={shown.every((p) => p.enabled)} onClick={() => setEnabled(shown, true)}>
              {t("Turn on all shown")}
            </Button>
            <Button
              size="sm"
              disabled={shown.every((p) => !p.enabled || p.source === "bundled")}
              onClick={() =>
                setEnabled(
                  shown.filter((p) => p.source !== "bundled"),
                  false,
                )
              }
            >
              {t("Turn off all shown")}
            </Button>
            <InstalledCheck packs={packs} />
          </div>

          {(["ruleset", "expansion"] as const).map((role) => {
            const group = shown.filter((p) => packRole(p.pack) === role);
            if (group.length === 0) return null;
            return (
              <div key={role} className="flex flex-col gap-2">
                {roleFilter === "all" && (
                  <div className="mt-2">
                    <h4 className="font-serif text-lg font-bold">{role === "ruleset" ? t("Rulesets and game systems") : t("Expansions")}</h4>
                    <p className="max-w-[72ch] text-sm text-ink-soft">
                      {role === "ruleset"
                        ? t("A whole way to play: the 5e rules, or a game of its own. Each one is a choice when you start a character or a campaign.")
                        : t("More options for a ruleset you already play: subclasses, species, spells, items. They need the ruleset they build on.")}
                    </p>
                  </div>
                )}
                <ul className="flex flex-col gap-2">
                  {group.map((p) => {
                    const m = p.pack.manifest;
                    const [label, tone, meaning] = TRUST[trustOf(p)];
                    const contents = contentsOf(p.pack);
                    const deps = Object.entries(m.dependencies);
                    return (
                      <li key={m.id} className={cx("border-t border-line py-4 transition-opacity", !p.enabled && "opacity-70")}>
                        <div className="flex flex-wrap items-start gap-3">
                          <Switch
                            className="mt-1.5 data-[state=unchecked]:bg-line-strong"
                            checked={p.enabled}
                            onCheckedChange={() => toggle(p)}
                            aria-label={p.enabled ? t("{name} turned on", { name: m.name }) : t("{name} turned off", { name: m.name })}
                            title={p.enabled ? t("On: its content is available") : t("Off: its content is hidden")}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                              <strong className="font-serif text-lg leading-tight">{m.name}</strong>
                              <Badge tone={tone} title={t(meaning)}>
                                {t(label)}
                              </Badge>
                              <Badge tone="neutral">{packRole(p.pack) === "ruleset" ? t("Ruleset") : isAdventurePack(p.pack) ? t("Adventure") : t("Expansion")}</Badge>
                            </div>
                            <p className="text-sm text-ink-soft">
                              {p.registry
                                ? t("{rules}, version {version}, from {registry}", { rules: t(rulesetDef(m.ruleset).name), version: m.version, registry: p.registry.name })
                                : t("{rules}, version {version}", { rules: t(rulesetDef(m.ruleset).name), version: m.version })}
                            </p>
                            <p className="mt-1 text-sm">{contents.map(([k, n]) => plural(k, n)).join(", ") || t("No content yet")}</p>
                            {m.description && <p className="mt-1 max-w-[72ch] text-sm text-ink-soft">{m.description}</p>}
                            {p.enabled &&
                              p.pack.content
                                .filter((e) => e.kind === "adventure")
                                .map((e) => (
                                  <Button key={e.id} size="sm" className="mt-2 mr-2" onClick={() => onPlay(`${m.id}:${e.id}`)}>
                                    <Play /> {t("Start {name}", { name: e.name })}
                                  </Button>
                                ))}
                            <Disclosure className="mt-1" summary={<span className="text-sm font-bold">{t("Details and full contents")}</span>}>
                              <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
                                <dt className="text-ink-soft">{t("Needs")}</dt>
                                <dd>{deps.map(([k, v]) => t("{pack} {version} or newer", { pack: nameOf(k), version: v })).join(", ") || t("nothing else")}</dd>
                                <dt className="text-ink-soft">{t("Authors")}</dt>
                                <dd>{m.authors.join(", ") || t("not given")}</dd>
                                <dt className="text-ink-soft">{t("License")}</dt>
                                <dd>{m.license}</dd>
                                <dt className="text-ink-soft">{t("Id")}</dt>
                                <dd>
                                  <code>{m.id}</code>
                                </dd>
                                <dt className="text-ink-soft">{t("Added")}</dt>
                                <dd>{p.source === "bundled" ? t("Comes with Weaver") : new Date(p.importedAt).toLocaleString(getLocale())}</dd>
                                {p.sha256 !== "bundled" && (
                                  <>
                                    <dt className="text-ink-soft">{t("SHA-256")}</dt>
                                    <dd className="break-all">
                                      <code>{p.sha256}</code>
                                    </dd>
                                  </>
                                )}
                              </dl>
                              {m.attribution && <p className="mt-2 max-w-[72ch] text-xs text-ink-soft">{m.attribution}</p>}
                              <div className="mt-2 flex flex-col gap-1.5">
                                {contents.map(([k, n, names]) => (
                                  <p key={k} className="text-sm">
                                    <span className="font-medium">{plural(k, n)}:</span>{" "}
                                    <span className="text-ink-soft">
                                      {names.slice(0, 60).join(", ")}
                                      {n > 60 ? `, ${t("and {n} more", { n: n - 60 })}` : ""}
                                    </span>
                                  </p>
                                ))}
                              </div>
                            </Disclosure>
                          </div>
                          {p.source !== "bundled" && (
                            <Button size="sm" variant="danger" onClick={() => remove(p)}>
                              {t("Remove")}
                            </Button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                  {shown.length === 0 && <li className="rounded-md border border-dashed border-line p-4 text-ink-soft">{t("No packs match. Clear the search or filters.")}</li>}
                </ul>
              </div>
            );
          })}
        </section>

        <Registries packs={packs} onChange={onChange} />
      </div>
    </div>
  );
}
