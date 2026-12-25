/** Finding a place, a person or any other entry of the campaigns' worlds by name. Players only find what their GM revealed to them. */
import type { Campaign } from "./campaign";
import { totalLevel, type Character } from "./character";
import { playerView, type RevealContext } from "./lore";

/** What decides which entries these characters may see. */
export function revealContext(c: Campaign, chars: Character[]): RevealContext {
  return {
    characters: chars.map((ch) => ({ id: ch.id, level: totalLevel(ch), roles: { ...ch.campaignRoles, ...(c.roleValues[ch.id] ?? {}) } })),
    flags: Object.fromEntries(c.lore.flags.map((f) => [f.id, f.on])),
    session: Math.max(c.sessionsHeld, c.sessions.length),
    entries: c.lore.entries,
  };
}

export interface WorldFind {
  campaignId: string;
  campaign: string;
  entryId: string;
  name: string;
}

/** Entries whose name has these words, names that start with them first. */
export function findInWorlds(campaigns: Campaign[], characters: Character[], query: string, limit = 8): WorldFind[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  return campaigns
    .filter((c) => c.lore.entries.some((e) => e.name.toLowerCase().includes(q)))
    .flatMap((c) => {
      const lore =
        c.role === "dm"
          ? c.lore
          : playerView(
              c.lore,
              revealContext(
                c,
                characters.filter((x) => x.campaignId === c.id),
              ),
            );
      return lore.entries.filter((e) => e.name.toLowerCase().includes(q)).map((e) => ({ campaignId: c.id, campaign: c.name, entryId: e.id, name: e.name }));
    })
    .sort((a, b) => Number(!a.name.toLowerCase().startsWith(q)) - Number(!b.name.toLowerCase().startsWith(q)) || a.name.localeCompare(b.name))
    .slice(0, limit);
}
