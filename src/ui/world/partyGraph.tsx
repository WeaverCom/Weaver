/**
 * The party in the world graph: each party member a node, and what they call and think of each other as
 * arrows, only as far as the one looking may see (core/party.ts `visibleTies`). These nodes are drawn from
 * the party, not saved in the world.
 */
import type { EntryType, Lore, LoreEntry } from "../../core/lore";
import type { Tie } from "../../core/party";
import { MentionText } from "../mentions";
import { t } from "@/i18n";

export const PARTY_NODE = "party:";
const PARTY_TYPE = "__party";
export const isPartyNode = (id: string | undefined) => !!id?.startsWith(PARTY_NODE);

/** What an arrow between two party members says: the nickname, then how one feels about the other. */
const tieLabel = (x: Tie) => [x.nickname && `“${x.nickname}”`, x.label].filter(Boolean).join(", ") || t("knows");

/** The world's entries and kinds with the party added, for the graph. */
export function withParty(lore: Pick<Lore, "entries" | "types">, members: { id: string; name: string; nickname?: string }[], ties: Tie[]): { entries: LoreEntry[]; types: EntryType[] } {
  if (!members.length) return lore;
  const ids = new Set(members.map((m) => m.id));
  const nodes: LoreEntry[] = members.map((m) => ({
    id: PARTY_NODE + m.id,
    typeId: PARTY_TYPE,
    name: m.nickname?.trim() ? `${m.name} “${m.nickname.trim()}”` : m.name,
    fields: [],
    pins: [],
    links: ties
      .filter((x) => x.from === m.id && ids.has(x.to))
      .map((x) => ({ id: `${x.from}>${x.to}`, to: PARTY_NODE + x.to, label: x.secret ? t("{tie} (secret)", { tie: tieLabel(x) }) : tieLabel(x), reveal: { mode: "inherit" as const } })),
    tags: [],
    reveal: { mode: "everyone" },
    dmNote: "",
  }));
  return {
    entries: [...lore.entries, ...nodes],
    types: [...lore.types, { id: PARTY_TYPE, name: t("Party"), icon: "users", fields: [], zoomIn: false }],
  };
}

/** The panel beside the graph for a party member: the ties to and from them that may be seen. */
export function PartySide({ id, members, ties }: { id: string; members: { id: string; name: string; nickname?: string }[]; ties: Tie[] }) {
  const memberId = id.slice(PARTY_NODE.length);
  const nameOf = (x: string) => members.find((m) => m.id === x)?.name ?? "?";
  const me = members.find((m) => m.id === memberId);
  const mine = ties.filter((x) => x.from === memberId || x.to === memberId);
  return (
    <>
      <p className="font-serif text-xl font-bold">{me ? (me.nickname?.trim() ? `${me.name} “${me.nickname.trim()}”` : me.name) : "?"}</p>
      {mine.length === 0 ? (
        <p className="text-sm text-ink-soft">{t("Nothing shared about them yet.")}</p>
      ) : (
        <ul className="flex flex-col gap-1.5 text-sm">
          {mine.map((x) => (
            <li key={`${x.from}>${x.to}`}>
              <span className="font-medium">{nameOf(x.from)}</span> → <span className="font-medium">{nameOf(x.to)}</span>: {tieLabel(x)}
              {x.secret && <span className="text-ink-soft"> ({t("only them and the GM")})</span>}
              {x.note && (
                <span className="block font-serif text-ink-soft">
                  <MentionText text={x.note} />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
