/**
 * The battle map in players' hands (core/battle.ts): each moves their own token, taps whoever they hit, lays down a
 * spell's area, and sends the damage to the GM. On the GM's side, the damage waiting to be accepted.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Check, Grid3x3, Hourglass, Map as MapIcon, Shapes, X } from "lucide-react";
import { canAsk } from "../../core/asks";
import {
  areaInText,
  areasOf,
  battleScale,
  caughtIn,
  fighterOf,
  fromMap,
  fromSelf,
  layArea,
  liftArea,
  mayMove,
  moveSelf,
  myWaitingHits,
  refuseHit,
  sendHit,
  type Share,
  takeHit,
  toMap,
  waitingHits,
  type WaitingHit,
  withOwnActs,
} from "../../core/battle";
import type { BattleArea } from "../../core/battleRecords";
import { type Campaign, type Combat, type Combatant, sharedCampaign } from "../../core/campaign";
import { currentCombatant, moveToken, placeTokens, setBattleMap, showMap } from "../../core/campaignTools";
import type { Character } from "../../core/character";
import { type LoreEntry, newEntry, playerView } from "../../core/lore";
import { emptyMap, type MapData } from "../../core/mapData";
import type { ContentRegistry } from "../../core/registry";
import { deriveSheet } from "../../core/sheet";
import { findSystem } from "../../core/system";
import { characterSpells } from "../../core/turn";
import { revealContext } from "../../core/worldSearch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { list, t } from "@/i18n";
import { txName } from "@/i18n/content";
import { ask } from "../confirm";
import { Button, cx, inputClass, SelectBox } from "../kit";
import { partyFace } from "../Portrait";
import { watchHits } from "./hitsWatch";
import { emptyGround } from "./emptyGround";
import type { StageProps } from "./MapStage";
import { MapView } from "./MapView";

/** What the battle map lets whoever looks at it do, beyond looking. */
export interface MapBattle extends Pick<StageProps, "movable" | "reach" | "onPickToken" | "targets" | "areas" | "ownArea" | "onMoveArea"> {
  /** Players: their own fighter. */
  self?: string;
  /** Players: puts their own token somewhere. */
  onMoveOwn?: (id: string, pos: { x: number; y: number }) => void;
  /** What stands at the bottom of the map. */
  bar?: (map: MapData, aspect: number) => ReactNode;
}

/** Damage rolled this recently is offered for whoever is picked next. */
const RECENT_MS = 10 * 60_000;

/** The last damage a character rolled in Play and hasn't sent yet. */
function lastRoll(ch: Character): { amount: number; name: string } | undefined {
  const sent = ch.battle.hits.at(-1)?.at ?? "";
  const e = ch.log.filter((x) => x.kind === "roll" && !x.detail?.startsWith("d20")).at(-1);
  return e?.amount && e.amount > 0 && e.at > sent && Date.now() - Date.parse(e.at) < RECENT_MS ? { amount: e.amount, name: e.name ?? "" } : undefined;
}

/**
 * A player's side of the fight's map: the fight as they see it, and what they can do on it. Undefined when there's no
 * fight on a map, or nobody of theirs in it.
 */
export function usePlayerBattle(
  campaign: Campaign | undefined,
  mine: Character[],
  registry: ContentRegistry,
  onChange: (c: Character) => void,
): { combat: Combat; battle?: MapBattle; entries: LoreEntry[]; map?: LoreEntry } | undefined {
  const [targets, setTargets] = useState<string[]>([]);
  // The GM's own device, playing a character of theirs: they see what any player would.
  const shared = useMemo(() => (campaign?.combat?.active && campaign.combat.mapId ? (campaign.role === "dm" ? sharedCampaign(campaign) : campaign) : undefined), [campaign]);
  const entries = useMemo(() => (shared ? playerView(shared.lore, revealContext(shared, mine)).entries : []), [shared, mine]);
  if (!campaign || !shared?.combat) return undefined;
  const combat = withOwnActs(shared.combat, mine);
  const map = entries.find((e) => e.id === combat.mapId && e.image);
  const now = currentCombatant(combat);
  // Someone with several characters here plays whoever acts, else the first of them in the fight.
  const seated = mine.flatMap((ch) => {
    const x = fighterOf(combat, ch.id);
    return x ? [{ ch, x }] : [];
  });
  const me = seated.find(({ x }) => x.id === now?.id) ?? seated[0];
  const reaches = campaign.role === "dm" || !!campaign.link;
  if (!me || !reaches) return { combat, entries, map };
  const { ch, x } = me;
  const system = findSystem(registry, campaign.ruleset);
  const scale = battleScale(map?.map);
  const area = combat.areas?.find((a) => a.who === x.id);
  const may = mayMove({ ...shared, combat }, x.id);
  return {
    combat,
    entries,
    map,
    battle: {
      self: x.id,
      movable: new Set(may ? [x.id] : []),
      reach: system ? undefined : Math.round(deriveSheet(ch, registry).combat.speed * scale.foot * 10) / 10,
      onPickToken: (id) => setTargets((ids) => (ids.includes(id) ? ids.filter((k) => k !== id) : [...ids, id])),
      targets: new Set(targets),
      areas: combat.areas,
      ownArea: area?.id,
      onMoveArea: (_, to) => area && onChange(layArea(ch, { ...area, ...to })),
      onMoveOwn: (id, pos) => onChange(moveSelf(ch, id, pos)),
      bar: (m, aspect) => (
        <PlayerBar
          character={ch}
          fighter={x}
          combat={combat}
          may={may}
          acting={now}
          map={m}
          aspect={aspect}
          area={area}
          targets={targets}
          onTargets={setTargets}
          registry={registry}
          onChange={onChange}
        />
      ),
    },
  };
}

function PlayerBar({
  character: ch,
  fighter: x,
  combat,
  may,
  acting,
  map,
  aspect,
  area,
  targets,
  onTargets,
  registry,
  onChange,
}: {
  character: Character;
  fighter: Combatant;
  combat: Combat;
  may: boolean;
  acting?: Combatant;
  map: MapData;
  aspect: number;
  area?: BattleArea;
  targets: string[];
  onTargets: (ids: string[]) => void;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
}) {
  const [amount, setAmount] = useState("");
  const [what, setWhat] = useState("");
  // Whoever stands in an area is picked as it lands and moves; a tap still takes someone out, or adds them.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the area itself changes, or taps would be undone by the next update
  useEffect(() => {
    if (area) onTargets(caughtIn(area, combat, aspect).map((k) => k.id));
  }, [area?.id, area?.x, area?.y, area?.angle, area?.size, aspect]);
  const chosen = combat.combatants.filter((k) => targets.includes(k.id));
  const waiting = myWaitingHits({ combat }, ch);
  const rolled = lastRoll(ch);
  const n = Math.min(100_000, Math.max(0, parseInt(amount, 10) || 0));
  const send = (heals: boolean) => {
    onChange(sendHit(ch, { who: x.id, to: chosen.map((k) => k.id), amount: n, heals, what: area?.name || what }, combat));
    setAmount("");
    setWhat("");
    onTargets([]);
  };
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1" aria-live="polite">
          {!x.pos ? (
            t("Your GM hasn't put you on the map yet.")
          ) : chosen.length ? (
            <strong className="line-clamp-2">{list(chosen.map((k) => k.name))}</strong>
          ) : may ? (
            t("Drag {name} to move. Tap whoever you hit.", { name: x.name })
          ) : acting && acting.id !== x.id ? (
            t("{name} is acting.", { name: acting.name })
          ) : (
            t("Tap whoever you hit.")
          )}
        </p>
        {area ? (
          <Button size="sm" title={t("Take this area off the map")} onClick={() => (onChange(layArea(ch, undefined)), onTargets([]))}>
            <X /> {area.name || t("Area")}
          </Button>
        ) : (
          x.pos && <AreaPicker character={ch} fighter={x} combat={combat} map={map} aspect={aspect} first={chosen[0]} registry={registry} onLay={(a) => onChange(layArea(ch, a))} />
        )}
      </div>
      {chosen.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="number"
            min={0}
            aria-label={t("Amount")}
            placeholder="0"
            className={cx(inputClass, "w-20")}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && n && send(false)}
          />
          <Button size="sm" variant="danger" disabled={!n} onClick={() => send(false)}>
            {t("Damage")}
          </Button>
          <Button size="sm" disabled={!n} onClick={() => send(true)}>
            {t("Heal")}
          </Button>
          {rolled && !amount && (
            <Button
              size="sm"
              variant="quiet"
              title={rolled.name}
              onClick={() => {
                setAmount(String(rolled.amount));
                setWhat(rolled.name);
              }}
            >
              {t("You rolled {n}", { n: rolled.amount })}
            </Button>
          )}
        </div>
      )}
      {waiting.length > 0 && (
        <p className="flex items-center gap-1.5 text-ink-soft">
          <Hourglass aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate">{t("Waiting for your GM: {n} to {name}", { n: waiting.at(-1)!.hit.amount, name: list(waiting.at(-1)!.to.map((k) => k.name)) })}</span>
        </p>
      )}
    </div>
  );
}

const SHAPES: { id: BattleArea["shape"]; label: () => string; feet: number }[] = [
  { id: "circle", label: () => t("Circle (radius)"), feet: 20 },
  { id: "cone", label: () => t("Cone"), feet: 15 },
  { id: "line", label: () => t("Line"), feet: 60 },
  { id: "square", label: () => t("Square (side)"), feet: 15 },
];

/** Which area: one of the character's own spells, by what its text says, or any shape and size. */
function AreaPicker({
  character: ch,
  fighter: x,
  combat,
  map,
  aspect,
  first,
  registry,
  onLay,
}: {
  character: Character;
  fighter: Combatant;
  combat: Combat;
  map: MapData;
  aspect: number;
  /** Someone picked already: it lands on them, or points at them. */
  first?: Combatant;
  registry: ContentRegistry;
  onLay: (a: BattleArea) => void;
}) {
  const [open, setOpen] = useState(false);
  const [shape, setShape] = useState<BattleArea["shape"]>("circle");
  const scale = battleScale(map);
  const [size, setSize] = useState(() => String(20 * scale.foot));
  const spells = useMemo(
    () =>
      characterSpells(ch, registry).flatMap((s) => {
        const a = areaInText(s.def.description);
        return a ? [{ ref: s.ref, name: txName(s.def), ...a }] : [];
      }),
    [ch, registry],
  );
  const n = parseFloat(size) || 0;
  const lay = (kind: BattleArea["shape"], reach: number, name: string, wide = 5 * scale.foot) => {
    const own = x.pos!;
    // On whoever was picked, else on the nearest foe, so it's never far to drag.
    const far = (k: { x: number; y: number }) => Math.hypot(k.x - own.x, (k.y - own.y) * aspect);
    const foes = combat.combatants.flatMap((k) => (!k.characterId && k.pos ? [k.pos] : [])).sort((a, b) => far(a) - far(b));
    const there = first?.pos ?? foes[0];
    const at = fromSelf({ shape: kind }) ? own : (there ?? own);
    const angle = there ? Math.round((Math.atan2((there.y - own.y) * aspect, there.x - own.x) * 180) / Math.PI) : 0;
    onLay({ id: crypto.randomUUID(), who: x.id, mapId: combat.mapId!, shape: kind, x: at.x, y: at.y, size: toMap(reach, scale), wide: toMap(wide, scale), angle, name });
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm">
          <Shapes /> {t("Area")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-[min(20rem,calc(100vw-2rem))] flex-col gap-3">
        {spells.length > 0 && (
          <ul aria-label={t("Your spells")} className="flex max-h-52 flex-col overflow-y-auto">
            {spells.map((s) => (
              <li key={s.ref}>
                <button
                  type="button"
                  className="flex w-full items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-left hover:bg-sunken"
                  onClick={() => lay(s.shape, s.size * scale.foot, s.name, (s.wide ?? 5) * scale.foot)}
                >
                  <span className="font-serif font-bold">{s.name}</span>
                  <span className="text-sm whitespace-nowrap text-ink-soft">
                    {fromMap(toMap(s.size * scale.foot, scale), scale)} {scale.unit}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          className={cx("flex items-center gap-2", spells.length > 0 && "border-t border-line pt-3")}
          onSubmit={(e) => {
            e.preventDefault();
            if (n > 0) lay(shape, n, "");
          }}
        >
          <SelectBox
            size="sm"
            className="min-w-0 flex-1"
            aria-label={t("Shape")}
            value={shape}
            onValueChange={(v) => {
              setShape(v as BattleArea["shape"]);
              setSize(String((SHAPES.find((k) => k.id === v)?.feet ?? 20) * scale.foot));
            }}
            options={SHAPES.map((k) => ({ value: k.id, label: k.label() }))}
          />
          <input
            type="number"
            min={0}
            step="any"
            aria-label={t("Size ({unit})", { unit: scale.unit })}
            className={cx(inputClass, "w-18 py-1")}
            value={size}
            onChange={(e) => setSize(e.target.value)}
          />
          <Button size="sm" type="submit" variant="primary" disabled={!n}>
            {t("Place")}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

/** Play: a button to the fight's map, full screen, where the player moves and hits. */
export function BattleMapButton({ campaign, character, registry, onChange }: { campaign?: Campaign; character: Character; registry: ContentRegistry; onChange: (c: Character) => void }) {
  const [open, setOpen] = useState(false);
  const mine = useMemo(() => [character], [character]);
  const play = usePlayerBattle(campaign, mine, registry, onChange);
  if (!play?.map) return null;
  return (
    <>
      <Button size="sm" variant="primary" onClick={() => setOpen(true)}>
        <MapIcon /> {t("Battle map")}
      </Button>
      {open && (
        <MapView
          key={play.map.id}
          entries={play.entries}
          party={mine.map(partyFace)}
          startId={play.map.id}
          startFull
          onExitFull={() => setOpen(false)}
          onOpenEntry={() => setOpen(false)}
          combat={play.combat}
          battle={play.battle}
        />
      )}
    </>
  );
}

// ---------- the GM's side ----------

/** The damage players sent: who takes it, all or half, and one tap to take it. */
export function HitsWaiting({ campaign: c, own, onSave, className }: { campaign: Campaign; own: ReadonlySet<string>; onSave: (c: Campaign) => void; className?: string }) {
  const hits = waitingHits(c);
  useEffect(watchHits, []);
  if (!hits.length) return null;
  return (
    <ul aria-label={t("Damage from your players")} className={cx("flex flex-col gap-2", className)}>
      {hits.map((w) => (
        <HitCard key={w.hit.id} waiting={w} onTake={(shares) => onSave(takeHit(c, w, shares, (ch) => canAsk(c, ch, own)))} onRefuse={() => onSave(refuseHit(c, w.hit.id))} />
      ))}
    </ul>
  );
}

const NEXT: Record<Share, Share> = { 1: 0.5, 0.5: 0, 0: 1 };

function HitCard({ waiting: { hit, by, to }, onTake, onRefuse }: { waiting: WaitingHit; onTake: (shares: Record<string, Share>) => void; onRefuse: () => void }) {
  const [shares, setShares] = useState<Record<string, Share>>({});
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-gold bg-gold-wash px-3 py-2 text-ink">
      <p className="min-w-0 flex-1 basis-40 leading-tight">
        <strong className="font-serif text-lg">{by.name}</strong> {hit.heals ? t("heals {n}", { n: hit.amount }) : t("hits for {n}", { n: hit.amount })}
        {hit.what && <span className="block truncate text-sm text-ink-soft">{hit.what}</span>}
      </p>
      <span className="flex flex-wrap items-center gap-1.5">
        {to.map((x) => {
          const share = shares[x.id] ?? 1;
          const n = Math.floor(hit.amount * share);
          return (
            <button
              key={x.id}
              type="button"
              title={t("Tap for half, then none")}
              onClick={() => setShares({ ...shares, [x.id]: NEXT[share] })}
              className={cx("inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2 text-sm hover:border-indigo", !share && "line-through opacity-60")}
            >
              {x.name} <strong>{n}</strong>
              {share === 0.5 && <span className="text-xs text-ink-soft">½</span>}
            </button>
          );
        })}
      </span>
      <span className="flex items-center gap-1.5">
        <Button size="sm" variant="primary" onClick={() => onTake(shares)}>
          <Check /> {t("Accept")}
        </Button>
        <Button size="sm" variant="quiet" className="px-2" aria-label={t("Dismiss")} title={t("Dismiss")} onClick={onRefuse}>
          <X />
        </Button>
      </span>
    </li>
  );
}

/** What the GM's own map shows of the players' doings: their areas, and the damage they sent. */
export function gmBattle(c: Campaign, own: ReadonlySet<string>, onSave: (c: Campaign) => void): MapBattle {
  const areas = areasOf(c);
  const waiting = waitingHits(c).length > 0;
  return {
    areas,
    bar:
      waiting || areas.length
        ? () => (
            <div className="flex flex-col gap-2">
              <HitsWaiting campaign={c} own={own} onSave={onSave} className="max-h-56 overflow-y-auto" />
              {areas.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {areas.map((a) => (
                    <Button key={a.id} size="sm" title={t("Take this area off the map")} onClick={() => onSave(liftArea(c, a.id))}>
                      <X /> {a.name || t("Area")}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          )
        : undefined,
  };
}

/**
 * GM: the fight's map, one tap from the fight. Before there is one: any map of the world, or a plain one made on the
 * spot. Everyone is put on it at once.
 */
export function GmBattleMap({ campaign: c, own, onSave }: { campaign: Campaign; own: ReadonlySet<string>; onSave: (c: Campaign) => void }) {
  const [picking, setPicking] = useState(false);
  const [open, setOpen] = useState(false);
  const combat = c.combat;
  if (!combat?.combatants.length) return null;
  const maps = c.lore.entries.filter((e) => e.image);
  const map = maps.find((e) => e.id === combat.mapId);

  const start = (with_: Campaign, id: string) => {
    const same = combat.mapId === id && combat.combatants.some((x) => x.pos);
    const cleared: Campaign = same ? with_ : { ...with_, combat: { ...combat, combatants: combat.combatants.map((x) => ({ ...x, pos: undefined })) } };
    onSave(same ? with_ : placeTokens(setBattleMap(cleared, id)));
    setPicking(false);
    setOpen(true);
  };
  const choose = async (e: LoreEntry) => {
    const reveal = e.reveal.mode === "hidden" && (await askReveal(e.name));
    start(reveal ? revealed(c, e.id) : c, e.id);
  };
  const plain = () => {
    const type = c.lore.types.find((k) => k.icon === "map") ?? c.lore.types[0];
    if (!type) return;
    const e: LoreEntry = {
      ...newEntry(type, t("Battle map")),
      image: emptyGround(),
      reveal: { mode: "everyone" },
      map: { ...emptyMap(), grid: { kind: "square", cells: 20, offsetX: 0, offsetY: 0, show: true } },
    };
    start({ ...c, lore: { ...c.lore, entries: [...c.lore.entries, e] } }, e.id);
  };
  const button = (
    <Button size="sm" onClick={combat.active && map ? () => setOpen(true) : undefined}>
      <MapIcon /> {t("Battle map")}
    </Button>
  );
  const change = (id: string, patch: Partial<LoreEntry>) =>
    onSave({ ...c, lore: { ...c.lore, entries: c.lore.entries.map((e) => (e.id === id ? { ...e, ...patch, updatedAt: new Date().toISOString() } : e)) } });
  return (
    <>
      {combat.active && map ? (
        button
      ) : (
        <Popover open={picking} onOpenChange={setPicking}>
          <PopoverTrigger asChild>{button}</PopoverTrigger>
          <PopoverContent align="start" className="flex w-[min(20rem,calc(100vw-2rem))] flex-col gap-2">
            <p className="font-serif text-lg font-bold">{t("Where does it happen?")}</p>
            <Button variant="primary" onClick={plain}>
              <Grid3x3 /> {t("On an empty grid")}
            </Button>
            {maps.length > 0 && (
              <ul aria-label={t("Maps")} className="flex max-h-60 flex-col overflow-y-auto">
                {maps.map((e) => (
                  <li key={e.id}>
                    <button type="button" className="flex w-full items-center gap-3 rounded-md p-1.5 text-left hover:bg-sunken" onClick={() => void choose(e)}>
                      <img src={e.image} alt="" className="h-10 w-14 shrink-0 rounded object-cover" />
                      <span className="min-w-0 truncate font-serif font-bold">{e.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </PopoverContent>
        </Popover>
      )}
      {open && map && (
        <MapView
          key={map.id}
          entries={c.lore.entries}
          party={c.party.map(partyFace)}
          startId={map.id}
          startFull
          onExitFull={() => setOpen(false)}
          onOpenEntry={() => setOpen(false)}
          onChangeEntry={change}
          opts={{ characters: c.party, roles: c.roles, flags: c.lore.flags, entries: c.lore.entries }}
          types={c.lore.types}
          combat={combat}
          onMoveToken={(id, pos) => onSave(moveToken(c, id, pos))}
          onBattle={(id) => onSave(setBattleMap(c, id))}
          onPlaceTokens={() => onSave(placeTokens(c))}
          battle={gmBattle(c, own, onSave)}
          tokenMoves={c.rules.tokenMoves}
          onTokenMoves={(tokenMoves) => onSave({ ...c, rules: { ...c.rules, tokenMoves } })}
          showingId={c.showing?.entryId}
          onShow={(id, reveal) => onSave(showMap(reveal && id ? revealed(c, id) : c, id))}
        />
      )}
    </>
  );
}

/** The world with one entry shown to everyone. */
export const revealed = (c: Campaign, id: string): Campaign => ({
  ...c,
  lore: { ...c.lore, entries: c.lore.entries.map((e) => (e.id === id ? { ...e, reveal: { mode: "everyone" as const } } : e)) },
});

/** A fight on a map its players can't see would leave them out: offers to reveal it. */
export const askReveal = (name: string): Promise<boolean> =>
  ask({
    title: t("Reveal {name} to everyone?", { name }),
    body: t("Players can't see a hidden map, so they couldn't move or hit anyone on it."),
    action: t("Reveal it"),
  });
