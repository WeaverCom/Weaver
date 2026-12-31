/**
 * Finding campaigns online: the same lists as packs (core/registryClient.ts), showing only those to start from.
 * Nothing is fetched until the user opens it. Whatever else a campaign needs is found too, and added after a yes.
 */
import { useEffect, useRef, useState } from "react";
import { Check, Download, Flag } from "lucide-react";
import {
  downloadPack,
  findNeeded,
  findPacks,
  gatherNeeds,
  isCommunityList,
  loadLists,
  newer,
  RegistryFetchError,
  type InstallResult,
  type LoadedRegistry,
  type Needs,
  type RegistryEntry,
} from "../core/registryClient";
import { isPrivatePack } from "../core/importPack";
import { isAdventurePack } from "../core/packRole";
import { rulesetDef } from "../core/rulesets";
import { importPackFile } from "../platform/packs";
import { db, type StoredPack } from "../storage/db";
import { adventureFacts, languageName } from "./Adventures";
import { ask } from "./confirm";
import { Badge, Button, cx, Disclosure, inputClass, Note, Paged, SelectBox } from "./kit";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { list as listed, t, tn } from "@/i18n";

type AddPack = (p: StoredPack) => Promise<void>;

/** A downloaded pack as it's kept here. Never in place of one that came with Weaver or that the user made. */
export function asStored(r: InstallResult, from: LoadedRegistry, packs: readonly StoredPack[]): StoredPack {
  const id = r.pack.manifest.id;
  const old = packs.find((p) => p.pack.manifest.id === id);
  if (old && old.source !== "imported") throw new RegistryFetchError(t('You already have a {source} pack with the id "{id}".', { source: t(old.source), id }));
  return {
    pack: r.pack,
    sha256: r.sha256,
    enabled: old?.enabled ?? true,
    source: "imported",
    private: isPrivatePack(r.pack),
    importedAt: new Date().toISOString(),
    registry: { url: from.url, name: from.name, ...(r.verifiedBy ? { verifiedBy: r.verifiedBy } : {}) },
  };
}

const download = (entry: RegistryEntry) => downloadPack(entry, undefined, undefined, importPackFile);

const gather = (dependencies: Record<string, string>, packs: readonly StoredPack[], lists: readonly LoadedRegistry[], from?: string) =>
  gatherNeeds(
    dependencies,
    packs.map(({ pack: { manifest: m }, enabled, source }) => ({ id: m.id, version: m.version, enabled, replaceable: source === "imported", dependencies: m.dependencies })),
    lists,
    download,
    from,
  );

const nameIn = (id: string, packs: readonly StoredPack[], lists: readonly LoadedRegistry[]) =>
  packs.find((p) => p.pack.manifest.id === id)?.pack.manifest.name ?? lists.flatMap((l) => l.packs).find((p) => p.id === id)?.name ?? id;

/** Says what would be added besides the campaign, and adds it after a yes. False when they'd rather not. */
async function addNeeds(needs: Needs, name: string, packs: readonly StoredPack[], lists: readonly LoadedRegistry[], onAddPack: AddPack): Promise<boolean> {
  if (needs.missing.length) throw new RegistryFetchError(t("{name} needs packs that no list has: {packs}.", { name, packs: listed(needs.missing.map((id) => nameIn(id, packs, lists))) }));
  const add = needs.add.map(({ result, list }) => ({ ...asStored(result, list, packs), enabled: true }));
  const turnOn = packs.filter((p) => needs.turnOn.includes(p.pack.manifest.id));
  if (!add.length && !turnOn.length) return true;
  const yes = await ask({
    title: t("Add what {name} needs?", { name }),
    body: (
      <ul className="flex flex-col gap-1">
        {add.map(({ pack: { manifest: m }, registry }) => (
          <li key={m.id}>
            <strong>{m.name}</strong> {t("(by {authors}, from {list})", { authors: m.authors.join(", ") || t("unknown"), list: registry!.name })}
          </li>
        ))}
        {turnOn.map((p) => (
          <li key={p.pack.manifest.id}>
            <strong>{p.pack.manifest.name}</strong> {t("(yours, turned on again)")}
          </li>
        ))}
      </ul>
    ),
    action: t("Add"),
  });
  if (!yes) return false;
  for (const p of [...add, ...turnOn.map((x) => ({ ...x, enabled: true }))]) await onAddPack(p);
  return true;
}

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** For an adventure that is here without the packs it needs: looks for them in the lists. */
export function FindNeeds({ adventure, packs, onAddPack }: { adventure: StoredPack; packs: StoredPack[]; onAddPack: AddPack }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  async function look() {
    setBusy(true);
    setProblem(undefined);
    try {
      const { name, dependencies } = adventure.pack.manifest;
      const { lists, errors } = await loadLists(await db.getRegistries());
      if (!lists.length) throw new RegistryFetchError(errors.join("\n"));
      await addNeeds(await gather(dependencies, packs, lists, adventure.registry?.url), name, packs, lists, onAddPack);
    } catch (e) {
      setProblem(said(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-2 flex flex-col items-start gap-2">
      <Button size="sm" onClick={look} disabled={busy}>
        <Download /> {busy ? t("Looking…") : t("Find them online")}
      </Button>
      {problem && (
        <p role="alert" className="text-sm whitespace-pre-line">
          {problem}
        </p>
      )}
    </div>
  );
}

const ANY = "__any__";

type Entry = { entry: RegistryEntry; list: LoadedRegistry };

export const SignedBadge = ({ entry: e, list }: Entry) => (
  <Badge
    tone={e.signature ? "official" : "community"}
    title={e.signature ? t("Signed by its publisher") : isCommunityList(list.url) ? t("Shared by its author in Weaver's list. Not signed.") : t("Not signed: nobody has reviewed it")}
  >
    {e.signature ? t("Signed") : t("Community")}
  </Badge>
);

/** Only for Weaver's own list: other lists answer for theirs. */
export const ReportIt = ({ entry: e, list }: Entry) =>
  isCommunityList(list.url) && (
    <a className="inline-flex items-center gap-1 text-sm text-indigo underline" href={reportLink(e)} target="_blank" rel="noreferrer">
      <Flag aria-hidden className="size-3.5" /> {t("Report it")}
    </a>
  );

const reportLink = (e: RegistryEntry) => `https://github.com/WeaverCom/Weaver/issues/new?${new URLSearchParams({ template: "content_report.yml", title: e.name, where: `${e.id} ${e.version}` })}`;

export function OnlineCampaigns({ packs, onAddPack, onPick, onClose }: { packs: StoredPack[]; onAddPack: AddPack; onPick: (ref: string) => void; onClose: () => void }) {
  const [lists, setLists] = useState<LoadedRegistry[]>();
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState<string>();
  const [query, setQuery] = useState("");
  const [ruleset, setRuleset] = useState(ANY);
  /** False once closed: a download that ends later changes nothing. */
  const open = useRef(true);

  async function look() {
    setErrors([]);
    setLists(undefined);
    const r = await loadLists(await db.getRegistries());
    if (!open.current) return;
    setLists(r.lists);
    setErrors(r.errors);
  }
  useEffect(() => {
    open.current = true;
    void look();
    return () => {
      open.current = false;
    };
  }, []);

  const pick = (p: StoredPack) => {
    const a = p.pack.content.find((e) => e.kind === "adventure");
    if (!a) return;
    onPick(`${p.pack.manifest.id}:${a.id}`);
    onClose();
  };

  async function get(entry: RegistryEntry, from: LoadedRegistry) {
    setBusy(entry.id);
    setErrors([]);
    try {
      const result = await download(entry);
      if (!isAdventurePack(result.pack)) throw new RegistryFetchError(t("This pack also changes the rules. Add it in Packs, where you can see what's in it, then start the adventure here."));
      const stored = { ...asStored(result, from, packs), enabled: true };
      const needs = await gather(result.pack.manifest.dependencies, packs, lists ?? [], from.url);
      if (!open.current || !(await addNeeds(needs, entry.name, packs, lists ?? [], onAddPack))) return;
      await onAddPack(stored);
      if (open.current) pick(stored);
    } catch (e) {
      if (open.current) setErrors([said(e)]);
    } finally {
      if (open.current) setBusy(undefined);
    }
  }

  const all = findPacks(lists ?? [], "").filter((x) => x.entry.adventure);
  const rulesets = [...new Set(all.map((x) => x.entry.ruleset))];
  const found = findPacks(lists ?? [], query, ruleset === ANY ? undefined : ruleset).filter((x) => x.entry.adventure);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl">{t("Find campaigns online")}</DialogTitle>
          <DialogDescription>{t("Prepared by other GMs, with every secret in them. Get one only if you'll run it.")}</DialogDescription>
        </DialogHeader>
        {!lists && (
          <p role="status" className="text-ink-soft">
            {t("Looking…")}
          </p>
        )}
        {errors.length > 0 && (
          <Note tone="error">
            <p className="text-sm whitespace-pre-line">{errors.join("\n")}</p>
            {!lists?.length && (
              <Button size="sm" className="mt-2" onClick={look}>
                {t("Try again")}
              </Button>
            )}
          </Note>
        )}
        {all.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <input
              className={cx(inputClass, "min-w-[min(14rem,100%)] flex-1")}
              aria-label={t("Search online campaigns")}
              placeholder={t("Name, author, what it's about…")}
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
        {!!lists?.length && !found.length && <p className="text-ink-soft">{all.length ? t("No campaigns match.") : t("Nobody has shared a campaign here yet.")}</p>}
        {found.length > 0 && (
          <Paged items={found} size={6} pageKey={`${query}|${ruleset}`}>
            {(shown) => (
              <ul className="divide-y divide-line rounded-lg border border-line">
                {shown.map(({ entry, list }) => (
                  <Row key={`${list.url} ${entry.id}`} entry={entry} list={list} lists={lists!} packs={packs} busy={busy} onGet={() => get(entry, list)} onPick={pick} onAddPack={onAddPack} />
                ))}
              </ul>
            )}
          </Paged>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Row({
  entry: e,
  list,
  lists,
  packs,
  busy,
  onGet,
  onPick,
  onAddPack,
}: {
  entry: RegistryEntry;
  list: LoadedRegistry;
  lists: LoadedRegistry[];
  packs: StoredPack[];
  busy: string | undefined;
  onGet: () => void;
  onPick: (p: StoredPack) => void;
  onAddPack: AddPack;
}) {
  const a = e.adventure!;
  const have = packs.find((p) => p.pack.manifest.id === e.id);
  const update = !!have && newer(e.version, have.pack.manifest.version);
  const needed = Object.entries(e.dependencies).filter(([id]) => !packs.some((p) => p.pack.manifest.id === id));
  const nowhere = needed.filter(([id, min]) => !findNeeded(id, min, lists, list.url)).map(([id]) => nameIn(id, packs, lists));
  const extra = needed.map(([id]) => nameIn(id, packs, lists)).filter((n) => !nowhere.includes(n));
  const choose = async (p: StoredPack) => {
    if (!p.enabled) await onAddPack({ ...p, enabled: true });
    onPick(p);
  };
  return (
    <li className="flex flex-col gap-1 px-3 py-2.5">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-[min(14rem,100%)] flex-1">
          <h3 data-written className="font-serif text-lg leading-tight font-bold [overflow-wrap:anywhere]">
            {e.name}
          </h3>
          <p className="text-sm text-ink-soft">{[adventureFacts({ adventure: a, ruleset: e.ruleset }), a.language && languageName(a.language)].filter(Boolean).join(", ")}</p>
        </div>
        <span className="flex gap-2">
          {have && (
            <Button size="sm" variant={update ? "secondary" : "primary"} aria-label={t("Choose {name}", { name: e.name })} onClick={() => choose(have)}>
              <Check /> {t("Choose")}
            </Button>
          )}
          {(!have || (update && have.source === "imported")) && (
            <Button size="sm" variant="primary" disabled={!!busy || nowhere.length > 0} aria-label={update ? t("Update {name}", { name: e.name }) : t("Get {name}", { name: e.name })} onClick={onGet}>
              <Download /> {busy === e.id ? t("Getting it…") : update ? t("Update") : t("Get")}
            </Button>
          )}
        </span>
      </div>
      {nowhere.length > 0 && <p className="text-sm text-madder">{t("It needs packs that no list has: {packs}.", { packs: listed(nowhere) })}</p>}
      {extra.length > 0 && <p className="text-sm">{t("Also adds: {packs}", { packs: listed(extra) })}</p>}
      <Disclosure summary={<span className="text-sm font-bold">{t("About it")}</span>}>
        <div className="mt-1 flex flex-col gap-2 text-sm">
          {e.description && (
            <p data-written className="whitespace-pre-line [overflow-wrap:anywhere]">
              {e.description}
            </p>
          )}
          {a.heroes > 0 && <p>{tn(a.heroes, "Comes with a ready hero", "Comes with {n} ready heroes")}</p>}
          <p className="text-ink-soft" title={`SHA-256 ${e.sha256}`}>
            {t("Version {version}, {license}, by {authors}", { version: e.version, license: e.license, authors: e.authors.join(", ") || t("unknown") })}
            {lists.length > 1 && ` · ${list.name}`}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <SignedBadge entry={e} list={list} />
            <ReportIt entry={e} list={list} />
          </div>
        </div>
      </Disclosure>
    </li>
  );
}
