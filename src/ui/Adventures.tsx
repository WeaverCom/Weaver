/** Adventures (core/adventure.ts): choosing one to start a campaign from, and making one out of a campaign. */
import { useMemo, useRef, useState } from "react";
import { Download, FolderOpen, Package } from "lucide-react";
import { toast } from "sonner";
import { adventureContents, canHandOut, findAdventures, type FoundAdventure, makeAdventure, packsNeeded } from "../core/adventure";
import { newManifest, validatePack } from "../core/authoring";
import type { Campaign } from "../core/campaign";
import { totalLevel } from "../core/character";
import { isPrivatePack, LIMITS, PackImportError } from "../core/importPack";
import { isAdventurePack } from "../core/packRole";
import { rulesetDef } from "../core/rulesets";
import { Pack } from "../core/schema";
import { importPackFile } from "../platform/packs";
import type { StoredPack } from "../storage/db";
import { ask } from "./confirm";
import { openShared, saveShared } from "./filePassword";
import { Button, cx, Field, inputClass, Note, SelectBox } from "./kit";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getLocale, msg, t, tn } from "@/i18n";

const range = (r: { min: number; max: number }) => (r.min === r.max ? `${r.min}` : `${r.min}–${r.max}`);

/** "Levels 1–3, 3–5 players, about 2 sessions": what someone choosing wants to know first. */
export function adventureFacts({ adventure: a, ruleset }: Pick<FoundAdventure, "adventure" | "ruleset">): string {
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
  return (
    <label className={cx("flex cursor-pointer items-start gap-3 border-t border-line px-3 py-2.5 first:border-t-0", on ? "bg-indigo-wash" : "hover:bg-sunken")}>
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
      <div>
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

/** What whoever opens it may do with it: the pack's license, and what that means. */
const LICENSES: [string, string][] = [
  ["All rights reserved", msg("Play it, nothing more")],
  ["CC-BY-4.0", msg("Share and change it, if they credit you (CC-BY-4.0)")],
  ["CC-BY-SA-4.0", msg("Share and change it under the same terms (CC-BY-SA-4.0)")],
];

/** Makes an adventure out of a campaign: what others read before choosing it, and which heroes go along. */
export function MakeAdventure({ campaign: c, packs, onSavePack, onClose }: { campaign: Campaign; packs: StoredPack[]; onSavePack: (p: Pack) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState(c.name);
  const [description, setDescription] = useState(c.description);
  const [author, setAuthor] = useState("");
  const levels = c.party.map(totalLevel).filter(Boolean);
  const [low, setLow] = useState(String(levels.length ? Math.min(...levels) : c.rules.startingLevel));
  const [high, setHigh] = useState(String(levels.length ? Math.max(...levels) : c.rules.startingLevel));
  const [few, setFew] = useState("3");
  const [many, setMany] = useState("5");
  const [sessions, setSessions] = useState("");
  const [heroes, setHeroes] = useState<string[]>([]);
  const [license, setLicense] = useState(LICENSES[0][0]);
  const info = useMemo(() => packs.map((p) => ({ id: p.pack.manifest.id, private: isPrivatePack(p.pack) })), [packs]);
  const own = packs.filter((p) => isPrivatePack(p.pack));

  const pack = useMemo((): Pack | undefined => {
    const id = slug(name);
    const entry = makeAdventure(c, { id, name: name.trim() || c.name, description, levels: between(low, high, 20), players: between(few, many, 20), sessions: number(sessions, 200) }, info, heroes);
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
  }, [c, name, description, author, low, high, few, many, sessions, heroes, license, info, packs]);
  const text = useMemo(() => pack && JSON.stringify(pack), [pack]);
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
        <Field label={t("Others may")}>
          <SelectBox value={license} onValueChange={setLicense} options={LICENSES.map(([value, label]) => ({ value, label: t(label) }))} />
        </Field>
        {c.party.length > 0 && (
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-sm font-medium">{t("Ready heroes to hand out")}</legend>
            {c.party.map((p) => {
              const can = canHandOut(p, info);
              return (
                <label key={p.id} className={cx("flex items-center gap-2", !can && "text-ink-soft")}>
                  <input
                    type="checkbox"
                    className="size-4"
                    disabled={!can}
                    checked={heroes.includes(p.id)}
                    onChange={() => setHeroes(heroes.includes(p.id) ? heroes.filter((x) => x !== p.id) : [...heroes, p.id])}
                  />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{p.name}</span>
                  {!can && <span className="text-sm">{t("(unfinished, or made with a private pack)")}</span>}
                </label>
              );
            })}
            <p className="text-sm text-ink-soft">{t("Their story and picture go along. Ask first if a hero is someone else's.")}</p>
          </fieldset>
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
            variant="primary"
            disabled={!ready}
            onClick={async () => {
              if (!(await saveShared(`${pack!.manifest.id}.weaver-adventure.json`, text!, "weaver-pack"))) return;
              toast.success(t("Saved. Another GM opens it from New campaign."));
              onClose();
            }}
          >
            <Download /> {t("Save the file")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
