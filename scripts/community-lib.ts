/**
 * The community list (github.com/WeaverCom/community): packs and campaigns people share, a folder each, and the
 * `index.json` Weaver reads (core/registryClient.ts). Everything is checked the way the app checks a download, so
 * what is listed can be installed.
 *
 *   index.json
 *   packs/<id>/<id>-<version>.json      one file per folder: the version on offer
 *
 * The version is in the file's name so a list someone still has never points at a file that changed under it.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { validatePack } from "../src/core/authoring.ts";
import { importPack, isPrivatePack, LIMITS } from "../src/core/importPack.ts";
import { listingOf } from "../src/core/listing.ts";
import type { Finding } from "../src/core/packSecurity.ts";
import { newer } from "../src/core/registryClient.ts";
import { Pack } from "../src/core/schema.ts";

export interface Listed {
  pack: Pack;
  sha256: string;
  /** Things a person should look at: links, invisible characters. */
  findings: Finding[];
}

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
const pathOf = ({ manifest: m }: Pack) => `packs/${m.id}/${m.id}-${m.version}.json`;

/** The packs that come with Weaver: others may build on them, and none may take their place. */
export function bundledPacks(root = join(import.meta.dirname, "..", "packs")): Pack[] {
  return readdirSync(root).map((id) => Pack.parse(JSON.parse(readFileSync(join(root, id, "pack.json"), "utf8"))));
}

/** What's wrong with these packs as a list, one line each. */
export function problemsIn(listed: readonly Listed[], bundled: readonly Pack[]): string[] {
  const all = [...bundled, ...listed.map((l) => l.pack)];
  return listed.flatMap(({ pack }) => {
    const m = pack.manifest;
    const out: string[] = [];
    if (bundled.some((b) => b.manifest.id === m.id)) out.push(`the id "${m.id}" belongs to a pack that comes with Weaver`);
    if (isPrivatePack(pack)) out.push("private packs can't be published");
    for (const [id, min] of Object.entries(m.dependencies)) {
      const found = all.find((p) => p.manifest.id === id);
      if (!found) out.push(`needs ${id}, which is neither in Weaver nor in the list`);
      else if (newer(min, found.manifest.version)) out.push(`needs ${id} ${min}, but only ${found.manifest.version} can be had`);
    }
    out.push(...validatePack(pack, [...all.filter((p) => p !== pack)]).errors);
    return [...new Set(out)].map((x) => `${m.id}: ${x}`);
  });
}

/** Reads every pack in the folder. A file that is misplaced or that Weaver would refuse is a problem, not a crash. */
export async function readList(dir: string): Promise<{ listed: Listed[]; problems: string[] }> {
  const root = join(dir, "packs");
  const [listed, problems]: [Listed[], string[]] = [[], []];
  for (const id of existsSync(root) ? readdirSync(root).sort() : []) {
    const folder = join(root, id);
    const files = statSync(folder).isDirectory() ? readdirSync(folder) : [];
    if (files.length !== 1) {
      problems.push(`packs/${id}: must be a folder with one file, the version on offer`);
      continue;
    }
    try {
      const { pack, sha256, findings } = await importPack(new Uint8Array(readFileSync(join(folder, files[0]))), files[0]);
      if (pathOf(pack) !== `packs/${id}/${files[0]}`) problems.push(`packs/${id}/${files[0]}: must be ${pathOf(pack)}`);
      listed.push({ pack, sha256, findings });
    } catch (e) {
      problems.push(`packs/${id}/${files[0]}: ${said(e)}`);
    }
  }
  return { listed, problems };
}

export const indexOf = (listed: readonly Listed[]): string =>
  `${JSON.stringify({ format: "weaver.registry", version: 1, name: "Weaver community", packs: listed.map((l) => listingOf(l.pack, pathOf(l.pack), l.sha256)) }, null, 2)}\n`;

/** Everything wrong with the folder, `index.json` included. Empty: Weaver can offer all of it. */
export async function checkList(dir: string, bundled = bundledPacks()): Promise<string[]> {
  const { listed, problems } = await readList(dir);
  const at = join(dir, "index.json");
  const same = existsSync(at) && readFileSync(at, "utf8") === indexOf(listed);
  return [...problems, ...problemsIn(listed, bundled), ...(same ? [] : ["index.json doesn't match the packs: write it again with `index`"])];
}

/** The packs in a file someone handed in: what Weaver saves (a zip with a folder for each pack), or one pack as it is. */
export function handedIn(bytes: Uint8Array, name: string): Uint8Array[] {
  if (/\.json$/i.test(name)) return [bytes];
  if (bytes.byteLength > LIMITS.maxFileBytes) throw new Error("the file is too large");
  let total = 0;
  const files = unzipSync(bytes, {
    filter: (f) => {
      if (f.name.endsWith("/")) return false;
      if (!/^[a-z0-9-]+\/pack\.json$/.test(f.name)) throw new Error(`unexpected file in the zip: ${JSON.stringify(f.name)}`);
      total += f.originalSize;
      if (total > LIMITS.maxUnzippedBytes) throw new Error("the zip is too large when unpacked");
      return true;
    },
  });
  if (!Object.keys(files).length) throw new Error("the zip has no packs in it");
  return Object.values(files);
}

export interface Added extends Listed {
  /** The one it takes the place of. */
  before?: Pack;
}

/** Adds what was handed in, or changes nothing and says why. */
export async function addToList(dir: string, packs: readonly Uint8Array[], bundled = bundledPacks()): Promise<Added[]> {
  const now = await readList(dir);
  if (now.problems.length) throw new Error(now.problems.join("\n"));
  const added: (Added & { bytes: Uint8Array })[] = [];
  for (const bytes of packs) {
    const { pack, sha256, findings } = await importPack(bytes, "pack.json");
    const { id, version } = pack.manifest;
    if (added.some((a) => a.pack.manifest.id === id)) throw new Error(`${id} is in it twice`);
    const before = now.listed.find((l) => l.pack.manifest.id === id);
    if (before?.sha256 === sha256) continue;
    if (before && !newer(version, before.pack.manifest.version)) throw new Error(`${id}: ${before.pack.manifest.version} is listed already, so this one needs a higher version than ${version}`);
    added.push({ pack, sha256, findings, bytes, ...(before ? { before: before.pack } : {}) });
  }
  const ids = new Set(added.map((a) => a.pack.manifest.id));
  const problems = problemsIn([...now.listed.filter((l) => !ids.has(l.pack.manifest.id)), ...added], bundled);
  if (problems.length) throw new Error(problems.join("\n"));
  for (const { pack, bytes } of added) {
    const folder = join(dir, "packs", pack.manifest.id);
    rmSync(folder, { recursive: true, force: true });
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(dir, pathOf(pack)), bytes);
  }
  await writeIndex(dir);
  return added.map(({ bytes: _, ...a }) => a);
}

export async function writeIndex(dir: string): Promise<void> {
  const { listed, problems } = await readList(dir);
  if (problems.length) throw new Error(problems.join("\n"));
  writeFileSync(join(dir, "index.json"), indexOf(listed));
}
