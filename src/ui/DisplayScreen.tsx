/**
 * Display mode: what the GM puts on a TV (or any second screen) for the table. Only what players may see:
 * whose turn it is in a fight, the map it happens on (or, outside one, the map the GM is showing), and the party. It follows the GM's changes live,
 * from the window it was opened from. All that can be changed here is what it shows.
 */
import { useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2, X } from "lucide-react";
import { type Campaign, DisplayChoice, sharedCampaign } from "../core/campaign";
import { currentCombatant, turnOrder } from "../core/campaignTools";
import type { Character } from "../core/character";
import { playerView } from "../core/lore";
import { plainMentions } from "../core/mentions";
import { currentHp } from "../core/play";
import type { ContentRegistry } from "../core/registry";
import { rollFeed } from "../core/rollLog";
import { Button, cx } from "./kit";
import { MentionText } from "./mentions";
import { rollerName } from "./Rolls";
import { partyFace, PortraitPicture, type PortraitLook } from "./Portrait";
import type { CreatureName } from "./charts";
import { Creature, creatureOf } from "./Creature";
import { DisplayMenu } from "./DisplayControls";
import { HpYarn } from "./HpYarn";
import { Likeness } from "./Likeness";
import { FestiveScene } from "./festive/FestiveScene";
import { campaignLook, characterLook, fighterLook } from "./panels";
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

/** Asks the GM's window to change what the display shows: it holds the campaign, so only it may save the rest. */
export function askToShow(id: string, display: DisplayChoice) {
  const ch = channel();
  ch?.postMessage({ show: id, display });
  ch?.close();
}
/** Runs `onAsk` when a display window asks to show something else. */
export function useDisplayAsks(onAsk: (id: string, display: DisplayChoice) => void) {
  const latest = useRef(onAsk);
  latest.current = onAsk;
  useEffect(() => {
    const ch = channel();
    if (!ch) return;
    ch.onmessage = (e) => {
      const asked = DisplayChoice.safeParse(e.data?.display);
      if (typeof e.data?.show === "string" && asked.success) latest.current(e.data.show, asked.data);
    };
    return () => ch.close();
  }, []);
}

export function DisplayScreen({
  campaign: c,
  registry,
  onShow,
  onClose,
}: {
  campaign: Campaign;
  registry: ContentRegistry;
  /** Lets what it shows be picked here too (the GM's own window). */
  onShow?: (display: DisplayChoice) => void;
  onClose?: () => void;
}) {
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
  const combat = shared.combat?.active ? shared.combat : undefined;
  // In a fight only the map it happens on helps: the world's makes way for whoever acts, unless the GM asks for it.
  const useful = !combat || combat.mapId === c.showing?.entryId || c.display.scene === "map";
  const lineup = !pick && c.display.scene === "party" && c.party.length > 0;
  const shown = !pick && !lineup && useful && c.showing && lore.entries.find((e) => e.id === c.showing?.entryId && e.image);
  const now = currentCombatant(combat);
  const order = combat ? turnOrder(combat) : [];
  const acting =
    now &&
    fighterLook(
      now,
      c.party.find((p) => p.id === now.characterId),
      registry,
    );
  /** What fills the screen isn't whoever acts. */
  const elsewhere = !!(shown || pick || (lineup && !c.party.some((ch) => ch.id === now?.characterId)));
  const next = combat ? [1, 2].map((k) => order[(combat.turn + k) % order.length]).filter((x) => x && x.id !== now?.id) : [];

  const quiet = cx("px-2", !shown && "text-current hover:bg-current/15 hover:text-current");
  const controls = (
    <>
      {onShow && <DisplayMenu campaign={c} onShow={onShow} known={new Set(lore.entries.map((e) => e.id))} className={quiet} />}
      <Button
        size="sm"
        variant="quiet"
        className={quiet}
        aria-label={full ? t("Leave full screen") : t("Full screen")}
        title={full ? t("Leave full screen") : t("Full screen")}
        onClick={() => (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined)}
      >
        {full ? <Minimize2 /> : <Maximize2 />}
      </Button>
      {onClose && (
        <Button size="sm" variant="quiet" className={quiet} aria-label={t("Close")} title={t("Close")} onClick={onClose}>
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
        <header className="flex shrink-0 items-center gap-x-8 px-8 pt-5 pb-3 pr-40">
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-6 gap-y-1">
            <span className="font-serif text-4xl font-bold">{t("Round {n}", { n: combat.round })}</span>
            {elsewhere && <span className="font-serif text-5xl font-bold">{now.name}</span>}
            {next.length > 0 && <span className="ml-auto text-2xl">{t("Next: {name}", { name: next.map((x) => x.name).join(", ") })}</span>}
          </div>
          {/* Something else fills the screen: whoever acts is seen here. */}
          {elsewhere && acting && <Likeness key={now.id} portrait={acting.portrait} creature={acting.creature} className="h-[min(11rem,22vh)] w-[min(13rem,20vw)] shrink-0" />}
        </header>
      )}

      {/* Made anew after a map: its ink must not reach what is sewn next. */}
      <main key={shown ? "map" : "cloth"} className={cx("relative min-h-0 flex-1 [--world-map-h:100%]", shown && "text-ink")}>
        {pick ? (
          <Picked campaign={c} pick={pick} names={new Set(lore.entries.map((e) => e.id))} />
        ) : lineup ? (
          <Lineup party={c.party} registry={registry} now={now?.characterId} top={!now} />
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
          <Sewn title={now?.name ?? c.name} portrait={acting?.portrait} creature={acting?.creature ?? creatureOf(c)} hint={now ? undefined : t("Show a map from the World to put it here.")} />
        )}
      </main>

      {c.party.length > 0 && !lineup && (
        <footer className="flex justify-center gap-10 overflow-x-auto px-8 pt-3 pb-6 [scrollbar-width:none]">
          {c.party.map((ch) => {
            const hp = currentHp(ch, registry);
            return (
              <div key={ch.id} aria-current={now?.characterId === ch.id || undefined} className="shrink-0 border-t-4 border-transparent pt-2 aria-current:border-current">
                <p className="font-serif text-2xl font-bold whitespace-nowrap">{ch.name}</p>
                <HpYarn onPanel current={hp.current} max={hp.max} className="my-1.5 w-56" />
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

/** Everyone in the party side by side, each filling their place with their picture; whoever acts stands out. */
function Lineup({ party, registry, now, top }: { party: Character[]; registry: ContentRegistry; now?: string /** Nothing stands over it but the corner's buttons. */; top?: boolean }) {
  return (
    <ul aria-label={t("Party")} className={cx("flex size-full gap-3 px-8 pb-8", top ? "pt-14" : "pt-2")}>
      {party.map((ch) => {
        const hp = currentHp(ch, registry);
        const on = ch.id === now;
        return (
          <li
            key={ch.id}
            {...characterLook(ch, registry)}
            aria-current={on || undefined}
            className={cx(
              "panel relative isolate flex min-w-0 basis-0 flex-col justify-end overflow-hidden outline-[var(--on-banner)] transition-[flex-grow] duration-500 [container-type:inline-size]",
              on ? "grow-[1.7] outline-6" : "grow",
            )}
          >
            {ch.appearance.portrait ? (
              <PortraitPicture look={ch.appearance} className="-z-20" />
            ) : (
              <Creature name={creatureOf(ch)} dye={ch.accent} className="absolute inset-x-5 top-5 -z-20 h-[62%] w-[calc(100%-2.5rem)]" />
            )}
            <div className="on-shade relative px-6 pt-28 pb-6">
              {/* The picture blurs and darkens under the words, little by little. */}
              <span
                aria-hidden
                className="absolute inset-0 -z-10 bg-linear-to-t from-black/85 via-black/65 via-60% to-transparent backdrop-blur-lg [mask-image:linear-gradient(to_top,black_65%,transparent)]"
              />
              <p className="line-clamp-3 font-serif text-[clamp(1.6rem,12cqw,3.6rem)] leading-[1.08] font-bold [overflow-wrap:anywhere] [text-shadow:0_2px_12px_rgb(0_0_0/0.6)]">{ch.name}</p>
              <HpYarn current={hp.current} max={hp.max} className="mt-4" />
              <p className="mt-2 text-3xl">
                <b className="text-4xl">{hp.current}</b> / {hp.max}
              </p>
            </div>
            {/* Their colour, also under a picture. */}
            <span aria-hidden className="h-2.5 shrink-0 bg-[var(--banner)]" />
          </li>
        );
      })}
    </ul>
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

/** Someone, or a creature, as large as the screen allows, over a name. */
function Sewn({ title, creature, portrait, hint }: { title: string; creature: CreatureName; portrait?: PortraitLook; hint?: string }) {
  return (
    <div className="flex size-full flex-col items-center gap-4 px-8 pb-4 text-center">
      <FestiveScene on="cloth" className="absolute inset-0 -z-10" />
      <Likeness key={title} portrait={portrait} creature={creature} className="min-h-0 w-full flex-1" />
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
