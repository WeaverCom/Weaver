/**
 * What an online list says about a pack (core/registryClient.ts), read from the pack itself. Used where lists are
 * made: the website's build (vite.config.ts) and `npm run sign`. It imports nothing, so a build script can load it.
 */
interface RawPack {
  manifest: Record<string, unknown> & { id: string; version: string; description?: string; dependencies?: Record<string, string> };
  content?: (Record<string, unknown> & { kind?: unknown; campaign?: { party?: unknown } })[];
}

export function listingOf(pack: RawPack, url: string, sha256: string): Record<string, unknown> {
  const { id, name, version, license, ruleset, authors, description = "", dependencies = {} } = pack.manifest;
  const a = pack.content?.find((e) => e.kind === "adventure");
  const party = a?.campaign?.party;
  return {
    id,
    name,
    version,
    url,
    sha256,
    license,
    ruleset,
    authors,
    description: description.slice(0, 2000),
    ...(Object.keys(dependencies).length ? { dependencies } : {}),
    // Undefined parts aren't written to the list.
    ...(a ? { adventure: { levels: a.levels, players: a.players, sessions: a.sessions, language: a.language, heroes: Array.isArray(party) ? party.length : 0 } } : {}),
  };
}
