/**
 * Finding packs online: Weaver's own community list and any other list (registry) the user adds, searched
 * together. Nothing is fetched until they press the button; every download is hash- and signature-checked.
 */
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { availableUpdates, COMMUNITY_LIST, downloadPack, findPacks, loadRegistry, RegistryFetchError, type LoadedRegistry, type RegistryEntry } from "../core/registryClient";
import { rulesetDef } from "../core/rulesets";
import { db, type StoredPack } from "../storage/db";
import { importPackFile } from "../platform/packs";
import { Badge, Button, cx, Disclosure, inputClass, Note, Paged, SelectBox } from "./kit";
import { t, tn } from "@/i18n";

interface Props {
  packs: StoredPack[];
  onChange: (packs: StoredPack[]) => void;
}

const ANY = "__any__";

export function Registries({ packs, onChange }: Props) {
  const [urls, setUrls] = useState<string[]>([]);
  const [newUrl, setNewUrl] = useState("");
  const [loaded, setLoaded] = useState<LoadedRegistry[]>();
  const [errors, setErrors] = useState<string[]>([]);
  const [looking, setLooking] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [ruleset, setRuleset] = useState(ANY);

  useEffect(() => {
    db.getRegistries().then(setUrls);
  }, []);

  async function look(list = urls) {
    setErrors([]);
    setLooking(true);
    const all = [...new Set([COMMUNITY_LIST, ...list])];
    const results = await Promise.allSettled(all.map((u) => loadRegistry(u)));
    setLoaded(results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])));
    setErrors(results.flatMap((r) => (r.status === "rejected" ? [r.reason instanceof Error ? r.reason.message : String(r.reason)] : [])));
    setLooking(false);
  }

  async function addUrl() {
    const u = newUrl.trim();
    if (!/^https?:\/\//.test(u) || urls.includes(u)) return;
    const next = [...urls, u];
    setUrls(next);
    await db.saveRegistries(next);
    setNewUrl("");
    void look(next);
  }

  async function removeUrl(u: string) {
    const next = urls.filter((x) => x !== u);
    setUrls(next);
    await db.saveRegistries(next);
    setLoaded(loaded?.filter((r) => r.url !== u));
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
    loaded ?? [],
  );
  const updateFor = new Map(updates.map((u) => [u.entry.id, u]));
  const all = findPacks(loaded ?? [], "");
  const rulesets = [...new Set(all.map((x) => x.entry.ruleset))];
  const found = findPacks(loaded ?? [], query, ruleset === ANY ? undefined : ruleset).sort((a, b) => Number(updateFor.has(b.entry.id)) - Number(updateFor.has(a.entry.id)));

  return (
    <section id="find-packs" aria-label={t("Find packs online")} className="flex flex-col gap-3 rounded-md border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-[min(16rem,100%)] flex-1">
          <h3 className="font-serif text-xl font-bold">{t("Find packs online")}</h3>
          <p className="max-w-[72ch] text-sm text-ink-soft">{t("Packs people share, for your kind of game. Every download goes through the same safety checks as a file.")}</p>
        </div>
        <Button variant={loaded ? "secondary" : "primary"} onClick={() => look()} disabled={looking}>
          <Search /> {looking ? t("Looking…") : loaded ? t("Look again") : t("Look for packs")}
        </Button>
      </div>
      {errors.map((e) => (
        <Note key={e} tone="error">
          {e}
        </Note>
      ))}
      {updates.length > 0 && <Note tone="info">{tn(updates.length, "{n} update available", "{n} updates available")}</Note>}
      {loaded && all.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <input
            className={cx(inputClass, "min-w-[min(14rem,100%)] flex-1")}
            aria-label={t("Search online packs")}
            placeholder={t("Name, author, what it adds…")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {rulesets.length > 1 && (
            <SelectBox
              className="w-auto"
              aria-label={t("Rules")}
              value={ruleset}
              onValueChange={setRuleset}
              options={[{ value: ANY, label: t("Any rules") }, ...rulesets.map((r) => ({ value: r, label: t(rulesetDef(r).name) }))]}
            />
          )}
        </div>
      )}
      {loaded && !looking && !found.length && <p className="text-ink-soft">{all.length ? t("No packs match.") : errors.length ? "" : t("The lists are empty.")}</p>}
      {found.length > 0 && (
        <Paged items={found} size={8} pageKey={`${query}|${ruleset}`}>
          {(shown) => (
            <ul className="divide-y divide-line rounded-md border border-line">
              {shown.map(({ entry: p, list }) => {
                const have = installed.get(p.id);
                const update = updateFor.get(p.id);
                return (
                  <li key={`${list.url} ${p.id}`} className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="font-serif text-lg">{p.name}</strong>
                      <Badge tone={p.signature ? "official" : "community"} title={p.signature ? t("Signed by its publisher") : t("Not signed: nobody has reviewed it")}>
                        {p.signature ? t("Signed") : t("Community")}
                      </Badge>
                      <span className="ml-auto flex items-center gap-2">
                        {have && <span className="text-sm text-ink-soft">{t("Installed (version {version})", { version: have.pack.manifest.version })}</span>}
                        {(!have || update) && (
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={busy === p.id}
                            aria-label={update ? t("Update {name}", { name: p.name }) : t("Install {name}", { name: p.name })}
                            onClick={() => install(p, list)}
                          >
                            {busy === p.id ? t("Installing…") : update ? t("Update") : t("Install")}
                          </Button>
                        )}
                      </span>
                    </div>
                    {p.description && <p className="max-w-[72ch] text-sm">{p.description}</p>}
                    <p className="text-sm text-ink-soft" title={`SHA-256 ${p.sha256}`}>
                      {t("Version {version}, {rules}, {license}, by {authors}", {
                        version: p.version,
                        rules: t(rulesetDef(p.ruleset).name),
                        license: p.license,
                        authors: p.authors.join(", ") || t("unknown"),
                      })}
                      {loaded!.length > 1 && ` · ${list.name}`}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </Paged>
      )}
      <Disclosure summary={<span className="text-sm font-medium text-indigo">{t("Other pack lists")}</span>}>
        <div className="mt-2 flex flex-col gap-2">
          <p className="max-w-[72ch] text-sm text-ink-soft">{t("Anyone can publish a list of packs. Add its address and it's searched too.")}</p>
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
          </div>
        </div>
      </Disclosure>
    </section>
  );
}
