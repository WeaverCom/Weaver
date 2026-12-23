import { useEffect, useState } from "react";
import { availableUpdates, downloadPack, loadRegistry, RegistryFetchError, type LoadedRegistry, type RegistryEntry } from "../core/registryClient";
import { db, type StoredPack } from "../storage/db";
import { importPackFile } from "../platform/packs";
import { Badge, Button, cx, inputClass, Note, Paged } from "./kit";
import { t, tn } from "@/i18n";

interface Props {
  packs: StoredPack[];
  onChange: (packs: StoredPack[]) => void;
}

/** Add registry URLs, browse their packs, install and update (hash- and signature-checked). */
export function Registries({ packs, onChange }: Props) {
  const [urls, setUrls] = useState<string[]>([]);
  const [newUrl, setNewUrl] = useState("");
  const [loaded, setLoaded] = useState<LoadedRegistry[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    db.getRegistries().then(setUrls);
  }, []);

  async function refresh(list = urls) {
    setErrors([]);
    const results = await Promise.allSettled(list.map((u) => loadRegistry(u)));
    setLoaded(results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])));
    setErrors(results.flatMap((r, i) => (r.status === "rejected" ? [`${list[i]}: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`] : [])));
  }

  async function addUrl() {
    const u = newUrl.trim();
    if (!/^https?:\/\//.test(u) || urls.includes(u)) return;
    const next = [...urls, u];
    setUrls(next);
    await db.saveRegistries(next);
    setNewUrl("");
    refresh(next);
  }

  async function removeUrl(u: string) {
    const next = urls.filter((x) => x !== u);
    setUrls(next);
    await db.saveRegistries(next);
    setLoaded(loaded.filter((r) => r.url !== u));
  }

  async function install(entry: RegistryEntry, reg: LoadedRegistry) {
    setBusy(entry.id);
    setErrors([]);
    try {
      const r = await downloadPack(entry, undefined, undefined, importPackFile);
      const existing = packs.find((p) => p.pack.manifest.id === entry.id);
      if (existing && existing.source !== "imported") throw new RegistryFetchError(t('You already have a {source} pack with the id "{id}".', { source: t(existing.source), id: entry.id }));
      const stored: StoredPack = {
        pack: r.pack,
        sha256: r.sha256,
        enabled: existing?.enabled ?? true,
        source: "imported",
        importedAt: new Date().toISOString(),
        registry: { url: reg.url, name: reg.name, ...(r.verifiedBy ? { verifiedBy: r.verifiedBy } : {}) },
      };
      await db.savePack(stored);
      onChange([...packs.filter((p) => p.pack.manifest.id !== entry.id), stored]);
    } catch (e) {
      setErrors([e instanceof Error ? e.message : String(e)]);
    } finally {
      setBusy(null);
    }
  }

  const installed = new Map(packs.map((p) => [p.pack.manifest.id, p]));
  const updates = availableUpdates(
    packs.filter((p) => p.registry).map((p) => ({ id: p.pack.manifest.id, version: p.pack.manifest.version })),
    loaded,
  );
  const q = filter.trim().toLowerCase();

  return (
    <section className="flex flex-col gap-3 rounded-md border border-line bg-surface p-4">
      <div>
        <h3 className="font-serif text-xl font-bold">{t("Online pack lists")}</h3>
        <p className="max-w-[72ch] text-sm text-ink-soft max-md:hidden">
          {t(
            "A pack list (registry) is an index of packs someone publishes online. Add its address to browse and install its packs, and to get updates. Every download is checked against the list's SHA-256 and goes through the same safety checks as a file. Only packs signed with a key built into Weaver are marked Official.",
          )}
        </p>
      </div>
      {urls.length > 0 && (
        <ul className="flex flex-col gap-1">
          {urls.map((u) => (
            <li key={u} className="flex items-center gap-2 text-sm">
              <code className="min-w-0 flex-1 truncate">{u}</code>
              <Button size="sm" variant="quiet" aria-label={t("Remove registry {url}", { url: u })} onClick={() => removeUrl(u)}>
                {t("Remove")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <input
          className={cx(inputClass, "min-w-[min(16rem,100%)] flex-1")}
          aria-label={t("Registry URL")}
          placeholder="https://example.org/weaver/index.json"
          value={newUrl}
          onChange={(e) => setNewUrl(e.target.value)}
        />
        <Button onClick={addUrl} disabled={!/^https?:\/\//.test(newUrl.trim())}>
          {t("Add list")}
        </Button>
        <Button onClick={() => refresh()} disabled={urls.length === 0}>
          {t("Check for packs and updates")}
        </Button>
      </div>
      {errors.map((e) => (
        <Note key={e} tone="error">
          {e}
        </Note>
      ))}
      {updates.length > 0 && (
        <Note tone="info" title={tn(updates.length, "{n} update available", "{n} updates available")}>
          <ul className="mt-1 flex flex-col gap-1">
            {updates.map((u) => {
              const reg = loaded.find((r) => r.name === u.registry)!;
              return (
                <li key={u.entry.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="flex-1">{t("{name}: {from} to {to}", { name: u.entry.name, from: u.installed, to: u.entry.version })}</span>
                  <Button size="sm" variant="primary" disabled={busy === u.entry.id} onClick={() => install(u.entry, reg)}>
                    {t("Update")}
                  </Button>
                </li>
              );
            })}
          </ul>
        </Note>
      )}
      {loaded.length > 0 && (
        <input className={inputClass} aria-label={t("Filter registry packs")} placeholder={t("Filter the listed packs…")} value={filter} onChange={(e) => setFilter(e.target.value)} />
      )}
      {loaded.map((reg) => (
        <div key={reg.url}>
          <h4 className="font-medium">
            {reg.name}{" "}
            <span className="text-sm font-normal text-ink-soft">
              {tn(reg.packs.length, "{n} pack", "{n} packs")}
              {reg.skipped ? `, ${t("{n} unreadable", { n: reg.skipped })}` : ""}
            </span>
          </h4>
          <Paged items={reg.packs.filter((p) => !q || `${p.name} ${p.description}`.toLowerCase().includes(q))} size={10} pageKey={q}>
            {(shown) => (
              <ul className="mt-1 divide-y divide-line rounded-md border border-line">
                {shown.map((p) => {
                  const have = installed.get(p.id);
                  return (
                    <li key={p.id} className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="font-serif text-lg">{p.name}</strong>
                        <Badge tone={p.signature ? "official" : "community"} title={p.signature ? t("Signed by its publisher") : t("Not signed: nobody has reviewed it")}>
                          {p.signature ? t("Signed") : t("Community")}
                        </Badge>
                        <span className="ml-auto">
                          {have ? (
                            <span className="text-sm text-ink-soft">{t("Installed (version {version})", { version: have.pack.manifest.version })}</span>
                          ) : (
                            <Button size="sm" variant="primary" disabled={busy === p.id} onClick={() => install(p, reg)}>
                              {busy === p.id ? t("Installing…") : t("Install")}
                            </Button>
                          )}
                        </span>
                      </div>
                      <p className="text-sm text-ink-soft">
                        {t("Version {version}, {rules}, {license}, by {authors}", { version: p.version, rules: t(p.ruleset), license: p.license, authors: p.authors.join(", ") || t("unknown") })}
                      </p>
                      {p.description && <p className="mt-1 max-w-[72ch] text-sm">{p.description}</p>}
                      <p className="mt-1 truncate text-xs text-ink-soft" title={p.sha256}>
                        SHA-256 {p.sha256}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </Paged>
        </div>
      ))}
    </section>
  );
}
