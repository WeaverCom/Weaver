/**
 * Player side of "Show players": when the GM shows a map, a notice offers it, and the first time each
 * showing arrives it opens by itself, full screen, following the GM's changes as they sync.
 */
import { useEffect, useState } from "react";
import { Presentation } from "lucide-react";
import type { Campaign } from "../../core/campaign";
import type { Character } from "../../core/character";
import { playerView } from "../../core/lore";
import { Button, Note } from "../kit";
import { partyFace } from "../Portrait";
import type { ContentRegistry } from "../../core/registry";
import { usePlayerBattle } from "./Battle";
import { MapView } from "./MapView";
import { revealContext } from "../../core/worldSearch";
import { t } from "@/i18n";

const seenKey = (campaignId: string) => `weaver.shownMap.${campaignId}`;

export function ShownMapNotice({ campaign: c, characters, registry, onChange }: { campaign?: Campaign; characters: Character[]; registry: ContentRegistry; onChange: (c: Character) => void }) {
  const play = usePlayerBattle(c, characters, registry, onChange);
  const [open, setOpen] = useState(false);
  const showing = c?.role === "player" ? c.showing : undefined;
  const lore = c && showing ? playerView(c.lore, revealContext(c, characters)) : undefined;
  const entry = showing && lore?.entries.find((e) => e.id === showing.entryId && e.image);

  // A new showing opens once by itself; after that the notice stays until the GM stops showing it.
  useEffect(() => {
    if (!c || !showing || !entry) return;
    let seen: string | null = null;
    try {
      seen = localStorage.getItem(seenKey(c.id));
    } catch {}
    if (seen === showing.since) return;
    try {
      localStorage.setItem(seenKey(c.id), showing.since);
    } catch {}
    setOpen(true);
  }, [c, showing, entry]);

  if (!c || !showing || !entry || !lore) return null;
  return (
    <>
      <Note tone="info">
        <span className="flex flex-wrap items-center gap-2">
          <Presentation className="size-4" /> {t("Your GM is showing you {name}.", { name: entry.name })}
          <Button size="sm" variant="primary" onClick={() => setOpen(true)}>
            {t("Open the map")}
          </Button>
        </span>
      </Note>
      {open && (
        <MapView
          key={showing.since}
          entries={lore.entries}
          party={characters.map(partyFace)}
          startId={entry.id}
          startFull
          onExitFull={() => setOpen(false)}
          onOpenEntry={() => setOpen(false)}
          combat={play?.combat ?? c.combat}
          battle={play?.battle}
          showingId={showing.entryId}
        />
      )}
    </>
  );
}
