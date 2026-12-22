/**
 * Display mode: what the GM puts on a TV (or any second screen) for the table. Only what players may see:
 * the map the GM is showing, whose turn it is in a fight, and the party. It follows the GM's changes live,
 * from the window it was opened from. Nothing here can be edited.
 */
import { useEffect, useState } from "react";
import { Maximize2, Minimize2, Presentation, X } from "lucide-react";
import { type Campaign, sharedCampaign } from "../core/campaign";
import { currentCombatant, turnOrder } from "../core/campaignTools";
import { playerView } from "../core/lore";
import { currentHp } from "../core/play";
import type { ContentRegistry } from "../core/registry";
import { cx } from "./kit";
import { partyFace } from "./Portrait";
import { Sigil } from "./Sigil";
import { MapView } from "./world/MapView";
import { revealContext } from "./world/WorldView";
import { t } from "@/i18n";

/** The address that opens a campaign's display in a window of its own. */
export const DISPLAY_PARAM = "display";
export const displayUrl = (campaignId: string) => {
  const u = new URL(location.href);
  u.search = "";
  u.hash = "";
  u.searchParams.set(DISPLAY_PARAM, campaignId);
  return u.toString();
};
/** The campaign this window displays, when it was opened as a display. */
export const displayedCampaign = () => (typeof location === "undefined" ? null : new URLSearchParams(location.search).get(DISPLAY_PARAM));

/** Tells display windows a campaign changed (same browser, any window). */
const channel = () => (typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel("weaver.display"));
export function announceCampaign(id: string) {
  const ch = channel();
  ch?.postMessage({ campaign: id });
  ch?.close();
}
/** Runs `onChange` when the GM's window saves this campaign. */
export function useCampaignChanges(id: string, onChange: () => void) {
  useEffect(() => {
    const ch = channel();
    if (!ch) return;
    ch.onmessage = (e) => e.data?.campaign === id && onChange();
    return () => ch.close();
  }, [id, onChange]);
}

export function DisplayScreen({ campaign: c, registry, onClose }: { campaign: Campaign; registry: ContentRegistry; onClose?: () => void }) {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  // Players' view only: the shared copy, then what's revealed to this party.
  const shared = sharedCampaign(c);
  const lore = playerView(shared.lore, revealContext(c, c.party));
  const shown = c.showing && lore.entries.find((e) => e.id === c.showing?.entryId && e.image);
  const combat = shared.combat?.active ? shared.combat : undefined;
  const now = currentCombatant(combat);
  const order = combat ? turnOrder(combat) : [];
  const next = combat ? [1, 2].map((k) => order[(combat.turn + k) % order.length]).filter((x) => x && x.id !== now?.id) : [];

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-rail text-rail-ink">
      {/* The GM's own controls, quiet in a corner: full screen and close. */}
      <div className="absolute top-2 right-2 z-20 flex gap-1 opacity-40 transition-opacity hover:opacity-100 focus-within:opacity-100">
        <button
          type="button"
          aria-label={full ? t("Leave full screen") : t("Full screen")}
          title={full ? t("Leave full screen") : t("Full screen")}
          onClick={() => (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined)}
          className="grid size-10 place-items-center rounded-md bg-rail-raised hover:bg-rail-line"
        >
          {full ? <Minimize2 className="size-5" /> : <Maximize2 className="size-5" />}
        </button>
        {onClose && (
          <button type="button" aria-label={t("Close")} title={t("Close")} onClick={onClose} className="grid size-10 place-items-center rounded-md bg-rail-raised hover:bg-rail-line">
            <X className="size-5" />
          </button>
        )}
      </div>

      {combat && now && (
        <header className="flex flex-wrap items-baseline gap-x-6 gap-y-1 border-b border-rail-line px-8 py-4 pr-28">
          <span className="font-serif text-4xl font-bold text-gold-rail">{t("Round {n}", { n: combat.round })}</span>
          <span className="font-serif text-5xl font-bold">{now.name}</span>
          {next.length > 0 && <span className="text-2xl text-rail-soft">{t("Next: {name}", { name: next.map((x) => x.name).join(", ") })}</span>}
        </header>
      )}

      <main className="relative min-h-0 flex-1 [--world-map-h:100%]">
        {shown ? (
          <MapView
            key={`${shown.id}:${c.showing?.since}`}
            entries={lore.entries}
            party={c.party.map(partyFace)}
            startId={shown.id}
            onOpenEntry={() => undefined}
            combat={combat}
            showingId={shown.id}
          />
        ) : (
          // Nothing shown yet: the campaign's name, woven.
          <div className="weave grid size-full place-items-center p-8 text-center">
            <div>
              <Presentation aria-hidden className="mx-auto mb-4 size-12 text-gold-rail" />
              <h1 className="font-serif text-7xl font-bold">{c.name}</h1>
              <p className="mt-4 text-2xl text-rail-soft">{t("Show a map from the World to put it here.")}</p>
            </div>
          </div>
        )}
      </main>

      {c.party.length > 0 && (
        <footer className="flex gap-3 overflow-x-auto border-t border-rail-line px-6 py-3 [scrollbar-width:none]">
          {c.party.map((ch) => {
            const hp = currentHp(ch, registry);
            const pct = hp.max ? Math.min(100, (hp.current / hp.max) * 100) : 0;
            const acting = now?.characterId === ch.id;
            return (
              <div key={ch.id} className={cx("flex min-w-60 shrink-0 items-center gap-3 rounded-lg bg-rail-raised px-3 py-2", acting && "ring-2 ring-gold-rail")}>
                <Sigil character={ch} registry={registry} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-serif text-2xl font-bold">{ch.name}</p>
                  <div className="mt-1 h-3 overflow-hidden rounded-full bg-rail" aria-hidden>
                    <div className={cx("h-full rounded-full", pct > 50 ? "bg-moss" : pct > 0 ? "bg-gold" : "bg-madder")} style={{ width: `${pct}%` }} />
                  </div>
                  <p className="text-lg text-rail-soft">
                    {hp.current} / {hp.max}
                  </p>
                </div>
              </div>
            );
          })}
        </footer>
      )}
    </div>
  );
}
