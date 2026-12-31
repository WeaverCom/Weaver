/**
 * Sharing a campaign or a pack online. Weaver has no server: it checks what goes along and puts it in one file, and the
 * author hands that file in on GitHub (WeaverCom/community), where someone looks at it before it's in the list others
 * find it in (core/registryClient.ts).
 */
import { strToU8, zipSync } from "fflate";
import type { Campaign } from "./campaign";
import type { Character } from "./character";
import { isPrivatePack } from "./importPack";
import { isCommunityList } from "./registryClient";
import type { Pack } from "./schema";

/** GitHub takes files up to 25 MB. */
export const MAX_SUBMISSION = 25 * 1024 * 1024;

/** A pack on this device, as far as sharing minds. */
export interface PackHere {
  pack: Pack;
  source: "bundled" | "imported" | "authored";
  registry?: { url: string };
}

/**
 * What the packs it needs mean for whoever gets it: the author's own go along, those in Weaver or its list are
 * had there, and the rest (`stuck`, by name) are someone else's and in no list, so nobody could use it.
 */
export function packsAlong(dependencies: Record<string, string>, packs: readonly PackHere[]): { own: Pack[]; stuck: string[] } {
  const here = new Map(packs.map((p) => [p.pack.manifest.id, p]));
  const seen = new Set<string>();
  const [own, stuck]: [Pack[], string[]] = [[], []];
  const queue = Object.keys(dependencies);
  for (let id = queue.shift(); id; id = queue.shift()) {
    if (seen.has(id)) continue;
    seen.add(id);
    const p = here.get(id);
    if (p?.source === "bundled" || (p?.source === "imported" && isCommunityList(p.registry?.url))) continue;
    if (p?.source !== "authored" || isPrivatePack(p.pack)) {
      stuck.push(p?.pack.manifest.name ?? id);
      continue;
    }
    own.push(p.pack);
    queue.push(...Object.keys(p.pack.manifest.dependencies));
  }
  return { own, stuck };
}

/** One file to hand in: a folder for each pack, as `npm run community` takes it (scripts/community-lib.ts). */
export const submissionFile = (packs: readonly Pack[]): Uint8Array<ArrayBuffer> =>
  zipSync(Object.fromEntries(packs.map((p) => [`${p.manifest.id}/pack.json`, strToU8(`${JSON.stringify(p, null, 2)}\n`)])));

/** The form on GitHub, with what Weaver knows filled in. */
export const submissionLink = ({ manifest: m }: Pick<Pack, "manifest">): string =>
  `https://github.com/WeaverCom/community/issues/new?${new URLSearchParams({ template: "share.yml", title: m.name, what: `${m.name} (${m.id} ${m.version})` })}`;

/** The next version of something shared before: others see there's an update. */
export const nextVersion = (v: string) => {
  const [major, minor] = v.split(".").map(Number);
  return `${major}.${minor + 1}.0`;
};

/** What a hero is called: the full name, what the party calls them, and the first name alone. */
function namesOf(ch: Pick<Character, "name" | "nickname">): string[] {
  const first = ch.name.trim().split(/\s+/)[0];
  return [...new Set([ch.name.trim(), ch.nickname.trim(), first.length > 2 && !/^the$/i.test(first) ? first : ""])].filter(Boolean);
}

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Where the text of a shared campaign still names heroes who stay home: the GM reads those places before sharing. */
export function namesLeft(campaign: Record<string, unknown>, staying: readonly Pick<Character, "name" | "nickname">[]): { hero: string; places: string[] }[] {
  const { party: _, name: title, ruleset: __, ...parts } = campaign;
  /** Every entry of the campaign's lists, by the name the GM knows it by, and all the text in it. */
  const places: { name: string; text: string }[] = [];
  const words = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(words) : v && typeof v === "object" ? Object.values(v).flatMap(words) : []);
  const walk = (v: unknown, depth: number) => {
    if (Array.isArray(v) && v.some((x) => x && typeof x === "object")) {
      for (const x of v) {
        const text = words(x);
        const o = x as { name?: unknown; title?: unknown; text?: unknown };
        const label = [o?.name, o?.title, o?.text].find((n) => typeof n === "string" && n.trim()) as string | undefined;
        places.push({ name: (label ?? text[0] ?? "").slice(0, 60), text: text.join("\n") });
      }
    } else if (v && typeof v === "object" && depth < 2) for (const x of Object.values(v)) walk(x, depth + 1);
    else if (typeof v === "string" || Array.isArray(v)) places.push({ name: "", text: words(v).join("\n") });
  };
  walk({ title, ...parts }, 0);
  return staying.flatMap((ch) => {
    const name = new RegExp(`(?<![\\p{L}\\p{N}])(?:${namesOf(ch).map(escaped).join("|")})(?![\\p{L}\\p{N}])`, "u");
    const found = places.filter((p) => name.test(p.text)).map((p) => p.name);
    return found.length ? [{ hero: ch.name, places: [...new Set(found)].filter(Boolean) }] : [];
  });
}

/** Heroes of the party who aren't going along. */
export const stayingHome = (c: Pick<Campaign, "party">, going: readonly string[]) => c.party.filter((p) => !going.includes(p.id));
