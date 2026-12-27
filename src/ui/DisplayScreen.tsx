/**
 * Display mode: what the GM puts on a TV (or any second screen) for the table. Only what players may see:
 * the map the GM is showing, whose turn it is in a fight, and the party. It follows the GM's changes live,
 * from the window it was opened from. Nothing here can be edited.
 */
import { useEffect, useState } from "react";
import { Maximize2, Minimize2, X } from "lucide-react";
import { type Campaign, type DisplayChoice, sharedCampaign } from "../core/campaign";
import { currentCombatant, turnOrder } from "../core/campaignTools";
import { playerView } from "../core/lore";
import { plainMentions } from "../core/mentions";
import { currentHp } from "../core/play";
import type { ContentRegistry } from "../core/registry";
import { rollFeed } from "../core/rollLog";
import { Button, cx } from "./kit";
import { MentionText } from "./mentions";
import { rollerName } from "./Rolls";
import { partyFace } from "./Portrait";
import type { CreatureName } from "./charts";
import { Creature, creatureOf } from "./Creature";
import { FestiveScene } from "./festive/FestiveScene";
import { campaignLook, fighterLook, HpLine } from "./panels";
import { MapView } from "./world/MapView";
import { revealContext } from "../core/worldSearch";
import { useWakeLock } from "./wakeLock";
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
  useWakeLock();
  const [full, setFull] = useState(false);
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  // Players' view only: the shared copy, then what's revealed to this party.
  const shared = sharedCampaign(c);
  const lore = playerView(shared.lore, revealContext(c, c.party));
  // Picked by the GM (a handout, a picture…); on "auto", the map being shown.
  const pick = c.display.show === "auto" ? undefined : c.display;
  const shown = !pick && c.showing && lore.entries.find((e) => e.id === c.showing?.entryId && e.image);
  const combat = shared.combat?.active ? shared.combat : undefined;
  const now = currentCombatant(combat);
  const order = combat ? turnOrder(combat) : [];
  const acting =
    now &&
    fighterLook(
      now,
      c.party.find((p) => p.id === now.characterId),
      registry,
    );
  const next = combat ? [1, 2].map((k) => order[(combat.turn + k) % order.length]).filter((x) => x && x.id !== now?.id) : [];

  const controls = (
    <>
      <Button
        size="sm"
        variant="quiet"
        className={cx("px-2", !shown && "text-current hover:bg-current/15 hover:text-current")}
        aria-label={full ? t("Leave full screen") : t("Full screen")}
        title={full ? t("Leave full screen") : t("Full screen")}
        onClick={() => (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined)}
      >
        {full ? <Minimize2 /> : <Maximize2 />}
      </Button>
      {onClose && (
        <Button size="sm" variant="quiet" className={cx("px-2", !shown && "text-current hover:bg-current/15 hover:text-current")} aria-label={t("Close")} title={t("Close")} onClick={onClose}>
          <X />
        </Button>
      )}
    </>
  );

  return (
    // The whole screen takes the colour of whoever's turn it is; between fights, the campaign's own.
    <div {...(acting?.look ?? campaignLook(c))} className="panel fixed inset-0 isolate z-50 flex flex-col">
      {/* The GM's own controls, quiet in a corner. A map has them in its own bar, next to its buttons. */}
      {!shown && <div className="absolute top-2 right-2 z-20 flex gap-1 p-1 opacity-50 transition-opacity hover:opacity-100 focus-within:opacity-100">{controls}</div>}

      {combat && now && (
        <header className="flex flex-wrap items-baseline gap-x-6 gap-y-1 px-8 pt-6 pb-2 pr-28">
          <span className="font-serif text-4xl font-bold">{t("Round {n}", { n: combat.round })}</span>
          {(shown || pick) && <span className="font-serif text-5xl font-bold">{now.name}</span>}
          {next.length > 0 && <span className="ml-auto text-2xl">{t("Next: {name}", { name: next.map((x) => x.name).join(", ") })}</span>}
        </header>
      )}

      <main className={cx("relative min-h-0 flex-1 [--world-map-h:100%]", shown && "text-ink")}>
        {pick ? (
          <Picked campaign={c} pick={pick} names={new Set(lore.entries.map((e) => e.id))} />
        ) : shown ? (
          <MapView
            key={`${shown.id}:${c.showing?.since}`}
            entries={lore.entries}
            party={c.party.map(partyFace)}
            startId={shown.id}
            onOpenEntry={() => undefined}
            combat={combat}
            showingId={shown.id}
            corner={controls}
          />
        ) : (
          // Nothing to show but the game itself: who acts, or the campaign.
          <Sewn title={now?.name ?? c.name} creature={acting?.creature ?? creatureOf(c)} hint={now ? undefined : t("Show a map from the World to put it here.")} />
        )}
      </main>

      {c.party.length > 0 && (
        <footer className="flex justify-center gap-10 overflow-x-auto px-8 pt-3 pb-6 [scrollbar-width:none]">
          {c.party.map((ch) => {
            const hp = currentHp(ch, registry);
            return (
              <div key={ch.id} aria-current={now?.characterId === ch.id || undefined} className="shrink-0 border-t-4 border-transparent pt-2 aria-current:border-current">
                <p className="font-serif text-2xl font-bold whitespace-nowrap">{ch.name}</p>
                <HpLine onPanel current={hp.current} max={hp.max} className="my-1 [--stitch:0.8rem]" />
                <p className="text-lg">
                  {hp.current} / {hp.max}
                </p>
              </div>
            );
          })}
        </footer>
      )}
    </div>
  );
}

/** What the GM picked for the display. `names`: entries the party knows, the only ones named here. */
function Picked({ campaign: c, pick, names }: { campaign: Campaign; pick: DisplayChoice; names: ReadonlySet<string> }) {
  if (pick.show === "picture") {
    const entry = c.lore.entries.find((e) => e.id === pick.id);
    return entry?.image ? (
      <figure className="flex size-full flex-col items-center gap-3 p-6">
        <img src={entry.image} alt={names.has(entry.id) ? entry.name : ""} className="min-h-0 w-full flex-1 object-contain" />
        {names.has(entry.id) && <figcaption className="font-serif text-4xl font-bold">{entry.name}</figcaption>}
      </figure>
    ) : (
      <Sewn title={c.name} creature={creatureOf(c)} />
    );
  }
  if (pick.show === "handout") {
    const h = c.veiled ? undefined : c.handouts.find((x) => x.id === pick.id && !x.hidden && !x.to.length);
    return h ? (
      <article className="grid size-full place-items-center overflow-y-auto p-10">
        <div className="max-w-[60ch] min-w-[min(44rem,100%)] bg-surface px-12 py-10 text-ink">
          <h1 className="mb-4 font-serif text-5xl font-bold">{h.title}</h1>
          <MentionText text={h.body} className="font-serif text-3xl leading-relaxed" />
        </div>
      </article>
    ) : (
      <Sewn title={c.name} creature={creatureOf(c)} />
    );
  }
  if (pick.show === "recap") {
    const lines = (c.sessions.find((s) => s.id === pick.id)?.recap ?? "").split("\n").filter((l) => l.trim());
    return lines.length ? (
      <article className="grid size-full place-items-center overflow-y-auto p-10">
        <div className="max-w-[34ch] text-center font-serif text-[min(3rem,4.5vw)] leading-snug">
          <h1 className="mb-8 text-[min(4.5rem,7vw)] leading-tight font-bold">{t("Last time on {name}", { name: c.name })}</h1>
          {lines.map((l, i) => (
            <p key={i} className="mt-4">
              {plainMentions(l)}
            </p>
          ))}
        </div>
      </article>
    ) : (
      <Sewn title={c.name} creature={creatureOf(c)} />
    );
  }
  if (pick.show === "rolls") {
    // Never the secret ones. The GM chose to put them here, so players needn't share theirs with each other for it.
    const rolls = rollFeed(c)
      .filter((r) => !r.secret)
      .slice(0, 6);
    return rolls.length ? (
      <ol className="flex size-full flex-col justify-center gap-4 overflow-hidden p-10">
        {rolls.map((r, i) => (
          <li key={r.id} className={cx("flex items-center gap-8 border-t border-current/40 px-8", i === 0 ? "py-6" : "py-2")}>
            <span className={cx("min-w-28 text-right font-serif font-bold tabular-nums", i === 0 ? "text-8xl" : "text-4xl")}>{r.total}</span>
            <span className={cx("min-w-0 truncate", i === 0 ? "text-4xl" : "text-2xl")}>
              <strong className="font-serif">{rollerName(c, r)}</strong> {r.label}
            </span>
          </li>
        ))}
      </ol>
    ) : (
      <Sewn title={c.name} creature={creatureOf(c)} />
    );
  }
  return <Countdown key={pick.until} until={pick.until} label={pick.label} />;
}

/** A creature as large as the screen allows, over a name. */
function Sewn({ title, creature, hint }: { title: string; creature: CreatureName; hint?: string }) {
  return (
    <div className="flex size-full flex-col items-center gap-4 px-8 pb-4 text-center">
      <FestiveScene on="cloth" className="absolute inset-0 -z-10" />
      <Creature key={title} name={creature} className="min-h-0 w-full flex-1" />
      <h1 className="font-serif text-[min(6.5rem,9vw)] leading-none font-bold">{title}</h1>
      {hint && <p className="text-2xl">{hint}</p>}
    </div>
  );
}

function Countdown({ until, label }: { until?: string; label: string }) {
  const end = until ? Date.parse(until) : 0;
  const [now, setNow] = useState(Date.now);
  const over = now >= end;
  useEffect(() => {
    if (over) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [over]);
  const left = Math.max(0, Math.ceil((end - now) / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(left / 3600);
  return (
    <div role="timer" className="grid size-full place-items-center p-8 text-center">
      <div>
        {label && <p className="mb-4 font-serif text-5xl font-bold">{label}</p>}
        <p className={cx("font-serif text-[min(16rem,28vw)] leading-none font-bold tabular-nums", left <= 10 && "underline")}>
          {over ? t("Time's up") : `${hours ? `${hours}:` : ""}${two(Math.floor((left % 3600) / 60))}:${two(left % 60)}`}
        </p>
      </div>
    </div>
  );
}
