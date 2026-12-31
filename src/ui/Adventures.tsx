/** Adventures (core/adventure.ts): choosing one to start a campaign from, and making one out of a campaign. */
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, ExternalLink, FolderOpen, Globe, HeartHandshake, Package } from "lucide-react";
import { toast } from "sonner";
import { type Adventure, adventureContents, canHandOut, findAdventures, type FoundAdventure, makeAdventure, packsNeeded } from "../core/adventure";
import { newManifest, validatePack } from "../core/authoring";
import type { Campaign } from "../core/campaign";
import { type Character, totalLevel } from "../core/character";
import { askToShare, mayGo, type Permission, permissionOf } from "../core/lending";
import { MAX_SUBMISSION, namesLeft, nextVersion, packsAlong, stayingHome, submissionFile, submissionLink } from "../core/shareCampaign";
import { isPrivatePack, LIMITS, PackImportError } from "../core/importPack";
import { isAdventurePack } from "../core/packRole";
import { rulesetDef } from "../core/rulesets";
import { Pack } from "../core/schema";
import { saveBytes } from "../platform/files";
import { importPackFile } from "../platform/packs";
import type { StoredPack } from "../storage/db";
import { ask } from "./confirm";
import { openShared, saveShared } from "./filePassword";
import { OnlineCampaigns } from "./OnlineCampaigns";
import { Button, Chip, cx, Field, inputClass, Note, SelectBox } from "./kit";
import { Button as UIButton } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getLocale, list as listed, msg, t, tn } from "@/i18n";

const range = (r: { min: number; max: number }) => (r.min === r.max ? `${r.min}` : `${r.min}–${r.max}`);

/** "Levels 1–3, 3–5 players, about 2 sessions": what someone choosing wants to know first. */
export function adventureFacts({ adventure: a, ruleset }: { adventure: Pick<Adventure, "levels" | "players" | "sessions">; ruleset: string }): string {
  return [
    t(rulesetDef(ruleset).name),
    a.levels && (a.levels.min === a.levels.max ? t("Level {n}", { n: a.levels.min }) : t("Levels {range}", { range: range(a.levels) })),
    a.players && (a.players.max === 1 ? tn(1, "{n} player", "{n} players") : t("{range} players", { range: range(a.players) })),
    a.sessions && tn(a.sessions, "about {n} session", "about {n} sessions"),
  ]
    .filter(Boolean)
    .join(", ");
}

/** Who and what an adventure brings, in a line. */
function adventureBrings(a: FoundAdventure): string {
  const x = adventureContents(a.adventure, a.ruleset);
  if (!x) return "";
  return [x.scenes && tn(x.scenes, "{n} scene", "{n} scenes"), x.places && tn(x.places, "{n} world entry", "{n} world entries"), x.fights && tn(x.fights, "{n} fight", "{n} fights")]
    .filter(Boolean)
    .join(", ");
}

/** A choice in the list: a line to press, with what it is under its name. */
function Choice({ on, name, facts, text, onPick }: { on: boolean; name: string; facts?: string; text?: string; onPick: () => void }) {
  const row = useRef<HTMLLabelElement>(null);
  // One that was just added is chosen too, and may be further down the list.
  useEffect(() => {
    if (on) row.current?.scrollIntoView?.({ block: "nearest" });
  }, [on]);
  return (
    <label ref={row} className={cx("flex cursor-pointer items-start gap-3 border-t border-line px-3 py-2.5 first:border-t-0", on ? "bg-indigo-wash" : "hover:bg-sunken")}>
      <input type="radio" name="start-from" className="mt-1.5 size-4 shrink-0 accent-indigo" checked={on} onChange={onPick} />
      <span className="min-w-0 flex-1">
        <span className="block font-serif text-lg leading-tight font-bold [overflow-wrap:anywhere]">{name}</span>
        {facts && <span className="block text-sm text-ink-soft">{facts}</span>}
        {text && <span className={cx("mt-0.5 block text-sm whitespace-pre-line", !on && "line-clamp-2")}>{text}</span>}
      </span>
    </label>
  );
}

export const EMPTY = "";
export const SAMPLE = "sample";

/** What a new campaign starts from: nothing, the sample that comes with Weaver, or an adventure from a pack or a file. */
export function StartFrom({
  value,
  onChange,
  adventures,
  packs,
  onAddPack,
}: {
  value: string;
  onChange: (ref: string) => void;
  adventures: FoundAdventure[];
  packs: StoredPack[];
  onAddPack: (p: StoredPack) => Promise<void>;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string>();
  const [online, setOnline] = useState(false);

  async function add(chosen: File) {
    setProblem(undefined);
    try {
      const f = await openShared(chosen);
      if (!f) return;
      const { pack, sha256 } = await importPackFile(new Uint8Array(await f.arrayBuffer()), f.name);
      const found = pack.content.find((e) => e.kind === "adventure");
      if (!found) throw new PackImportError(t("There's no adventure in this file."));
      if (!isAdventurePack(pack)) throw new PackImportError(t("This pack also changes the rules. Add it in Packs, where you can see what's in it, then start the adventure here."));
      const id = pack.manifest.id;
      const old = packs.find((p) => p.pack.manifest.id === id);
      if (old?.source === "bundled") throw new PackImportError(t("A bundled pack with this id already exists."));
      if (
        old &&
        !(await ask({
          title: t("Replace {name}?", { name: old.pack.manifest.name }),
          body: t("You already have a pack with this id. Campaigns you started from it stay as they are."),
          action: t("Replace"),
        }))
      )
        return;
      await onAddPack({ pack, sha256, enabled: true, source: "imported", private: isPrivatePack(pack), importedAt: new Date().toISOString() });
      onChange(`${id}:${found.id}`);
    } catch (e) {
      setProblem(e instanceof PackImportError ? t(e.message) : String(e));
    }
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{t("Start from")}</legend>
      <div className="max-h-[min(22rem,40vh)] overflow-y-auto rounded-lg border border-line">
        <Choice on={value === EMPTY} name={t("An empty campaign")} facts={t("A world and a story of your own")} onPick={() => onChange(EMPTY)} />
        <Choice
          on={value === SAMPLE}
          name={t("The Drowned Bell")}
          facts={t("Comes with Weaver, with four ready heroes")}
          text={t("Fog, cold water and a village that has lost its voice. A short adventure for four new characters.")}
          onPick={() => onChange(SAMPLE)}
        />
        {adventures.map((a) => (
          <Choice
            key={a.ref}
            on={value === a.ref}
            name={a.adventure.name}
            facts={[adventureFacts(a), a.author].filter(Boolean).join(". ")}
            text={[a.adventure.description, value === a.ref && adventureBrings(a)].filter(Boolean).join("\n")}
            onPick={() => onChange(a.ref)}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-2 gap-y-1">
        <Button size="sm" variant="quiet" onClick={() => setOnline(true)}>
          <Globe /> {t("Find campaigns online…")}
        </Button>
        <Button size="sm" variant="quiet" onClick={() => file.current?.click()}>
          <FolderOpen /> {t("An adventure from a file…")}
        </Button>
        <input
          ref={file}
          type="file"
          accept=".json,.zip,application/json"
          hidden
          aria-label={t("An adventure from a file…")}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void add(f);
          }}
        />
      </div>
      {online && <OnlineCampaigns packs={packs} onAddPack={onAddPack} onPick={onChange} onClose={() => setOnline(false)} />}
      {problem && (
        <Note tone="error" title={t("Couldn't open it")} onDismiss={() => setProblem(undefined)}>
          <p className="text-sm whitespace-pre-wrap">{problem}</p>
        </Note>
      )}
    </fieldset>
  );
}

export const useAdventures = (packs: StoredPack[]) => useMemo(() => findAdventures(packs), [packs]);

const slug = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^(srd|local)-/, "my-")
    .slice(0, 50)
    .replace(/-+$/, "") || "adventure";

const number = (s: string, max: number) => {
  const n = Math.round(Number(s));
  return s.trim() && Number.isFinite(n) ? Math.min(max, Math.max(1, n)) : undefined;
};
const between = (a: string, b: string, max: number) => {
  const [x, y] = [number(a, max), number(b, max)];
  const [min, top] = [x ?? y, y ?? x];
  return min && top ? { min: Math.min(min, top), max: Math.max(min, top) } : undefined;
};
const size = (bytes: number) => new Intl.NumberFormat(getLocale(), { style: "unit", unit: "megabyte", maximumFractionDigits: 1 }).format(bytes / 1024 / 1024);

/** Languages an adventure can say it's written in. */
const WRITTEN_IN = ["en", "pt", "es", "ca", "cs", "da", "de", "el", "fi", "fr", "gl", "hu", "it", "ja", "ko", "nb", "nl", "pl", "ro", "ru", "sv", "tr", "uk", "zh"];

/** A language's name, in the reader's own. */
export const languageName = (tag: string) => {
  try {
    return new Intl.DisplayNames([getLocale()], { type: "language" }).of(tag) ?? tag;
  } catch {
    return tag;
  }
};

/** What whoever opens it may do with it: the pack's license, and what that means. */
const LICENSES: [string, string][] = [
  ["All rights reserved", msg("Play it, nothing more")],
  ["CC-BY-4.0", msg("Share and change it, if they credit you (CC-BY-4.0)")],
  ["CC-BY-SA-4.0", msg("Share and change it under the same terms (CC-BY-SA-4.0)")],
];

/** What a license lets others do, in plain words. */
export const termsText = (license: string) => {
  const known = LICENSES.find(([id]) => id === license);
  return known ? t(known[1]) : license;
};

/** Where a hero stands, for the GM (core/lending.ts). */
const STANDING: Record<Permission, string> = {
  mine: msg("Your own character"),
  ready: msg("Came with the adventure"),
  yes: msg("The player said yes"),
  no: msg("The player said no"),
  waiting: msg("Waiting for the player's answer"),
  changed: msg("Changed since the player said yes"),
  unasked: msg("The player hasn't been asked"),
};

/** The same list as before while nothing in it changed, so what's worked out from it isn't worked out again. */
function useSame(ids: string[]): string[] {
  const key = ids.join("|");
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key is the list
  return useMemo(() => ids, [key]);
}

/** The last step before a campaign is online: what goes, who will see it, and handing it in on GitHub. */
function ShareOnline({
  pack,
  heroes,
  packs,
  onSavePack,
  onBack,
  onClose,
}: {
  pack: Pack;
  heroes: string[];
  packs: StoredPack[];
  onSavePack: (p: Pack) => Promise<void>;
  onBack: () => void;
  onClose: () => void;
}) {
  const [saved, setSaved] = useState(false);
  const { name, id, version, dependencies } = pack.manifest;
  const { own, stuck } = useMemo(() => packsAlong(dependencies, packs), [dependencies, packs]);
  const file = useMemo(() => submissionFile([pack, ...own]), [pack, own]);
  const tooBig = file.byteLength > MAX_SUBMISSION;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl">{t("Share {name} online", { name })}</DialogTitle>
          <DialogDescription>{t("Someone from Weaver looks at it first. Then every GM can find it in New campaign.")}</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5">
          <dt className="text-ink-soft">{t("Version")}</dt>
          <dd>{version}</dd>
          <dt className="text-ink-soft">{t("Heroes")}</dt>
          <dd className="[overflow-wrap:anywhere]">{heroes.length ? listed(heroes) : t("None, only the world")}</dd>
          {own.length > 0 && (
            <>
              <dt className="text-ink-soft">{t("Your packs")}</dt>
              <dd className="[overflow-wrap:anywhere]">{listed(own.map((p) => `${p.manifest.name} (${p.manifest.license})`))}</dd>
            </>
          )}
        </dl>
        {stuck.length > 0 ? (
          <Note tone="error" title={t("It needs packs others can't get")}>
            {t("{packs}: made by someone else and not in Weaver's list. Take out what comes from there, or ask the author to share it.", { packs: listed(stuck) })}
          </Note>
        ) : tooBig ? (
          <Note tone="error" title={t("Too big to share")}>
            {t("It takes {size}, and GitHub takes up to {max}. Smaller pictures in the world bring it down.", { size: size(file.byteLength), max: size(MAX_SUBMISSION) })}
          </Note>
        ) : (
          <>
            <Note tone="warn" title={t("Everyone can see it")}>
              {t("The file and your GitHub name are public as soon as you send the form. Weaver sends nothing by itself.")}
            </Note>
            <ol className="flex flex-col gap-3">
              <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <Button
                  variant={saved ? "secondary" : "primary"}
                  onClick={async () => {
                    if (!(await saveBytes(`${id}-${version}.zip`, new Blob([file], { type: "application/zip" }), { name: "Weaver campaign", ext: "zip" }))) return;
                    // Kept here too: sharing it again later makes the next version of it.
                    await onSavePack(pack);
                    setSaved(true);
                  }}
                >
                  <Download /> {t("1. Save the file")}
                </Button>
                {saved && (
                  <span role="status" className="text-sm text-moss">
                    {t("Saved")}
                  </span>
                )}
              </li>
              <li className="flex flex-col items-start gap-1.5">
                <UIButton asChild variant={saved ? "default" : "outline"}>
                  <a href={submissionLink(pack)} target="_blank" rel="noreferrer">
                    <ExternalLink /> {t("2. Open the form on GitHub")}
                  </a>
                </UIButton>
                <p className="text-sm text-ink-soft">{t("Add the file there and send it. You need a GitHub account.")}</p>
              </li>
            </ol>
          </>
        )}
        <DialogFooter>
          <Button onClick={onBack}>{t("Back")}</Button>
          <Button onClick={onClose}>{t("Close")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Makes an adventure out of a campaign: what others read before choosing it, and which heroes go along. */
export function MakeAdventure({
  campaign: c,
  packs,
  mine,
  onSave,
  onSavePack,
  onClose,
}: {
  campaign: Campaign;
  packs: StoredPack[];
  /** The characters on this device: the GM's own. */
  mine: ReadonlySet<string>;
  onSave: (c: Campaign) => void;
  onSavePack: (p: Pack) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(c.name);
  const [description, setDescription] = useState(c.description);
  const [author, setAuthor] = useState("");
  const levels = c.party.map(totalLevel).filter(Boolean);
  const [low, setLow] = useState(String(levels.length ? Math.min(...levels) : c.rules.startingLevel));
  const [high, setHigh] = useState(String(levels.length ? Math.max(...levels) : c.rules.startingLevel));
  const [few, setFew] = useState("3");
  const [many, setMany] = useState("5");
  const [sessions, setSessions] = useState("");
  const [license, setLicense] = useState(LICENSES[0][0]);
  const [language, setLanguage] = useState<string>(getLocale());
  /** Whether heroes go along at all, and which of those who may are left out anyway. */
  const [withParty, setWithParty] = useState(!!c.shareAsk);
  const [without, setWithout] = useState<string[]>([]);
  /** Going online: the pack as it was when they chose to. */
  const [online, setOnline] = useState<Pack>();
  const info = useMemo(() => packs.map((p) => ({ id: p.pack.manifest.id, private: isPrivatePack(p.pack) })), [packs]);
  const own = packs.filter((p) => isPrivatePack(p.pack));
  const standing = (p: Character) => permissionOf(c, p, mine, license);
  const allowed = (p: Character) => canHandOut(p, info) && mayGo(standing(p));
  const going = withParty ? c.party.filter((p) => allowed(p) && !without.includes(p.id)).map((p) => p.id) : [];
  const heroes = useSame(going);
  const toAsk = c.party.filter((p) => canHandOut(p, info) && ["unasked", "changed"].includes(standing(p)));
  const askPlayers = () => {
    onSave(
      askToShare(
        c,
        toAsk.map((p) => p.id),
        license,
      ),
    );
    toast.success(c.link ? t("Asked. You'll be told when they answer.") : t("Now share the campaign with your players again. Their answer comes back in their character file."));
  };

  const pack = useMemo((): Pack | undefined => {
    const id = slug(name);
    const entry = makeAdventure(
      c,
      { id, name: name.trim() || c.name, description, levels: between(low, high, 20), players: between(few, many, 20), sessions: number(sessions, 200), language },
      info,
      heroes,
    );
    const manifest = newManifest(id, name.trim() || c.name, c.ruleset);
    const versions = new Map(packs.map((p) => [p.pack.manifest.id, p.pack.manifest.version]));
    const dependencies = { ...manifest.dependencies, ...Object.fromEntries(packsNeeded(entry).flatMap((p) => (versions.has(p) && p !== id ? [[p, versions.get(p)!]] : []))) };
    // A game system's rules come from the pack that defines it, whether or not the adventure names anything in it.
    if (!rulesetDef(c.ruleset).corePackId && versions.has(c.ruleset)) dependencies[c.ruleset] = versions.get(c.ruleset)!;
    const old = packs.find((p) => p.pack.manifest.id === id && p.source === "authored")?.pack.manifest.version;
    const r = Pack.safeParse({
      manifest: { ...manifest, version: old ?? "1.0.0", description: description.slice(0, 2000), authors: author.trim() ? [author.trim()] : [], license, dependencies },
      content: [entry],
    });
    return r.success ? r.data : undefined;
  }, [c, name, description, author, low, high, few, many, sessions, language, heroes, license, info, packs]);
  const text = useMemo(() => pack && JSON.stringify(pack), [pack]);
  const stillNamed = useMemo(() => {
    const entry = pack?.content[0];
    return entry?.kind === "adventure" ? namesLeft({ description: entry.description, ...entry.campaign }, stayingHome(c, heroes)) : [];
  }, [pack, c, heroes]);
  const bytes = useMemo(() => (text ? new TextEncoder().encode(text).byteLength : 0), [text]);
  const tooBig = bytes > LIMITS.maxJsonBytes;
  const named = pack && JSON.stringify(c);
  const usesOwn = named ? own.filter((p) => named.includes(`"${p.pack.manifest.id}:`)).map((p) => p.pack.manifest.name) : [];
  const taken = packs.some((p) => p.pack.manifest.id === pack?.manifest.id && p.source !== "authored");
  const errors =
    pack && !tooBig
      ? validatePack(
          pack,
          packs.filter((p) => p.enabled && p.pack.manifest.id !== pack.manifest.id).map((p) => p.pack),
        ).errors
      : [];
  const ready = !!pack && !tooBig && !errors.length;

  if (online)
    return (
      <ShareOnline pack={online} heroes={c.party.filter((p) => heroes.includes(p.id)).map((p) => p.name)} packs={packs} onSavePack={onSavePack} onBack={() => setOnline(undefined)} onClose={onClose} />
    );

  const small = cx(inputClass, "w-16");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl">{t("Make an adventure of it")}</DialogTitle>
          <DialogDescription>{t("A file other GMs can start this campaign from: the world, scenes, fights, secrets and your notes. Session notes and players stay with you.")}</DialogDescription>
        </DialogHeader>
        <Field label={t("Name")}>
          <input className={cx(inputClass, "font-serif font-bold")} maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t("What it's about")}>
          <textarea
            rows={3}
            maxLength={2000}
            className={cx(inputClass, "font-serif")}
            placeholder={t("A few lines for a GM choosing what to run…")}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
        <div className="flex flex-wrap gap-x-5 gap-y-3">
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">{t("Levels")}</legend>
            <span className="flex items-center gap-1.5">
              <input type="number" min={1} max={20} aria-label={t("Lowest level")} className={small} value={low} onChange={(e) => setLow(e.target.value)} /> –
              <input type="number" min={1} max={20} aria-label={t("Highest level")} className={small} value={high} onChange={(e) => setHigh(e.target.value)} />
            </span>
          </fieldset>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">{t("Players")}</legend>
            <span className="flex items-center gap-1.5">
              <input type="number" min={1} max={20} aria-label={t("Fewest players")} className={small} value={few} onChange={(e) => setFew(e.target.value)} /> –
              <input type="number" min={1} max={20} aria-label={t("Most players")} className={small} value={many} onChange={(e) => setMany(e.target.value)} />
            </span>
          </fieldset>
          <Field label={t("Sessions, about")}>
            <input type="number" min={1} max={200} className={small} value={sessions} onChange={(e) => setSessions(e.target.value)} />
          </Field>
          <Field label={t("Author")} className="min-w-40 flex-1">
            <input className={inputClass} maxLength={200} placeholder={t("How you want to be credited")} value={author} onChange={(e) => setAuthor(e.target.value)} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-3">
          <Field label={t("Language")} className="min-w-32">
            <SelectBox value={language} onValueChange={setLanguage} options={WRITTEN_IN.map((value) => ({ value, label: languageName(value) }))} />
          </Field>
          <Field label={t("Others may")} className="min-w-[min(16rem,100%)] flex-1">
            <SelectBox value={license} onValueChange={setLicense} options={LICENSES.map(([value, label]) => ({ value, label: t(label) }))} />
          </Field>
        </div>
        {c.party.length > 0 && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-sm font-medium">{t("What goes along")}</legend>
            <div className="flex flex-wrap gap-1.5">
              <Chip on={!withParty} onClick={() => setWithParty(false)}>
                {t("Only the world")}
              </Chip>
              <Chip on={withParty} onClick={() => setWithParty(true)}>
                {t("The world and its heroes")}
              </Chip>
            </div>
            {withParty && (
              <>
                <ul className="divide-y divide-line rounded-lg border border-line">
                  {c.party.map((p) => {
                    const may = allowed(p);
                    return (
                      <li key={p.id}>
                        <label className={cx("flex items-start gap-2.5 px-3 py-2", !may && "text-ink-soft")}>
                          <input
                            type="checkbox"
                            className="mt-1 size-4 shrink-0"
                            disabled={!may}
                            checked={heroes.includes(p.id)}
                            onChange={() => setWithout(without.includes(p.id) ? without.filter((x) => x !== p.id) : [...without, p.id])}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium [overflow-wrap:anywhere]">{p.name}</span>
                            <span className="block text-sm text-ink-soft">{canHandOut(p, info) ? t(STANDING[standing(p)]) : t("Unfinished, or made with a private pack")}</span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
                {toAsk.length > 0 && (
                  <div className="flex flex-col items-start gap-1.5">
                    <Button size="sm" onClick={askPlayers}>
                      <HeartHandshake /> {tn(toAsk.length, "Ask {n} player", "Ask {n} players")}
                    </Button>
                    <p className="text-sm text-ink-soft">{t("Each one sees what would be shared of their hero, and says yes or no. You can finish this later.")}</p>
                  </div>
                )}
              </>
            )}
          </fieldset>
        )}
        {stillNamed.length > 0 && (
          <Note tone="warn" title={t("The world still names heroes who stay home")}>
            <ul className="text-sm">
              {stillNamed.map((n) => (
                <li key={n.hero}>
                  <strong>{n.hero}</strong>
                  {n.places.length > 0 && `: ${n.places.slice(0, 5).join(", ")}${n.places.length > 5 ? `, ${t("and {n} more", { n: n.places.length - 5 })}` : ""}`}
                </li>
              ))}
            </ul>
          </Note>
        )}
        {usesOwn.length > 0 && (
          <Note tone="warn" title={t("Private packs stay with you")}>
            {t("From {packs}, only the names you see go along. Check that your own notes don't copy their text.", { packs: usesOwn.join(", ") })}
          </Note>
        )}
        {taken && <Note tone="warn">{t("Another pack here is already called {id}. Give the adventure a name of its own.", { id: pack!.manifest.id })}</Note>}
        {tooBig && (
          <Note tone="error" title={t("Too big to share")}>
            {t("It takes {size}, and a pack holds up to {max}. Smaller pictures in the world bring it down.", { size: size(bytes), max: size(LIMITS.maxJsonBytes) })}
          </Note>
        )}
        {errors.length > 0 && (
          <Note tone="error" title={t("Something needs fixing first")}>
            <ul className="list-disc pl-4 text-sm">
              {errors.slice(0, 5).map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Note>
        )}
        <DialogFooter>
          <Button
            disabled={!ready || taken}
            onClick={async () => {
              await onSavePack(pack!);
              toast.success(t("{name} is in your packs. Start it from New campaign.", { name: pack!.manifest.name }));
              onClose();
            }}
          >
            <Package /> {t("Keep in my packs")}
          </Button>
          <Button
            disabled={!ready}
            onClick={async () => {
              if (!(await saveShared(`${pack!.manifest.id}.weaver-adventure.json`, text!, "weaver-pack"))) return;
              toast.success(t("Saved. Another GM opens it from New campaign."));
              onClose();
            }}
          >
            <Download /> {t("Save the file")}
          </Button>
          <Button
            variant="primary"
            disabled={!ready || taken}
            onClick={() => {
              const old = packs.find((p) => p.pack.manifest.id === pack!.manifest.id)?.pack.manifest.version;
              setOnline(old ? { ...pack!, manifest: { ...pack!.manifest, version: nextVersion(old) } } : pack);
            }}
          >
            <Globe /> {t("Share online…")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
