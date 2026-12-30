/**
 * GM only: the fight. One line per fighter in turn order; tick those something happens to, and the bar at the
 * bottom does it to all of them: damage, healing, a condition, a save. Party members stay their players' own:
 * what happens to them is asked of their player (core/asks.ts) and their hit points come from their character.
 * Players see names and order, never monsters' numbers.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Dices, EllipsisVertical, Eye, EyeOff, Hourglass, Pin, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { ABILITIES, ABILITY_NAMES } from "../core/abilities";
import { answerOf, ask as askPlayers, canAsk, fightWorth, type NewAsk } from "../core/asks";
import type { Campaign, Combatant } from "../core/campaign";
import {
  addCombatant,
  addCondition,
  clearFoes,
  currentCombatant,
  endCombat,
  hurtCombatant,
  nextTurn,
  removeCombatant,
  rollInitiative,
  setConditions,
  startCombat,
  togglePinned,
  turnOrder,
  updateCombatant,
} from "../core/campaignTools";
import { abilityModifier, type Character } from "../core/character";
import { fightGuide } from "../core/difficulty";
import { foeUses, LEGENDARY } from "../core/foeUses";
import { currentHp } from "../core/play";
import type { ContentRegistry, IndexedEntity } from "../core/registry";
import type { Ability } from "../core/schema";
import { deriveSheet } from "../core/sheet";
import { findSystem, initiativeFor, systemCombat } from "../core/system";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { t, tn } from "@/i18n";
import { txName } from "@/i18n/content";
import { AskParty, AskResults, OwnAsks } from "./Asks";
import { setLiveSync } from "./campaignSync";
import { rollDie } from "./dice";
import { partyCombatant, PreparedFights } from "./Encounters";
import { EntityDetail } from "./EntityDetail";
import { EventsEditor, RoundNews } from "./FightEvents";
import { FighterSheet } from "./FighterSheet";
import { UseDots } from "./foeUses";
import { Badge, Button, cx, Disclosure, inputClass, SelectBox } from "./kit";
import { LOOKUP_KINDS, LookupPanel, type LookupAction } from "./Lookup";
import { FoeTurn } from "./FoeTurn";
import type { FoeTurn as Turn } from "../core/foeTurn";
import { HpYarn } from "./HpYarn";
import { fighterLook, TurnPanel } from "./panels";
import { TacticLine } from "./Tactics";
import { GmBattleMap, HitsWaiting } from "./world/Battle";

/** How a fighter did on the last save: what damage halves for. */
interface SaveMark {
  total: number;
  passed: boolean;
}
/** `none`: a save means no damage at all, not half. */
type Saves = { ability: Ability; dc: number; marks: Record<string, SaveMark>; askId?: string; none?: boolean };

export function CombatTracker({
  campaign: c,
  own,
  registry,
  onSave,
  beside,
  tactics,
  solo,
}: {
  /** Played without a GM: this device's own characters answer for themselves here. */
  solo?: { mine: Character[]; onChange: (c: Character) => void; onOpen: (id: string) => void };
  campaign: Campaign;
  own: ReadonlySet<string>;
  registry: ContentRegistry;
  onSave: (c: Campaign) => void;
  /** Where the panel of whoever's turn it is goes; null: a band above the list. */
  beside: HTMLElement | null | undefined;
  /** Opens on how the foes of the first prepared fight will fight. */
  tactics?: boolean;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [amount, setAmount] = useState("");
  const [saves, setSaves] = useState<Saves | null>(null);
  const [reading, setReading] = useState<IndexedEntity | null>(null);
  const [ending, setEnding] = useState(false);
  const [sheet, setSheet] = useState<{ id: string; tab: "actions" | "tactics" } | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  const combat = c.combat;
  const order = combat ? turnOrder(combat) : [];
  const now = currentCombatant(combat);
  const system = findSystem(registry, c.ruleset);
  const member = (x: Combatant): Character | undefined => (x.characterId ? c.party.find((p) => p.id === x.characterId) : undefined);
  const missing = c.party.filter((p) => p.status === "active" && !combat?.combatants.some((x) => x.characterId === p.id));

  /** The party's numbers, from their characters. A homebrew system's sit on the fighter itself. */
  const numbers = useMemo(() => new Map(system ? [] : c.party.map((p) => [p.id, { ...currentHp(p, registry), ac: deriveSheet(p, registry).combat.ac }] as const)), [c.party, registry, system]);
  const stats = (x: Combatant) => {
    const live = x.characterId ? numbers.get(x.characterId) : undefined;
    // Once its player can be reached, their character has the last word over what the GM counted before.
    if (live && asked(x)) return { hp: live.current, hpMax: live.max, ac: x.ac ?? live.ac };
    return { hp: x.hp ?? live?.current, hpMax: x.hpMax ?? live?.max, ac: x.ac ?? live?.ac };
  };
  /** Its player answers for it; the others are the GM's to change. */
  const asked = (x: Combatant): Character | undefined => {
    const p = system ? undefined : member(x);
    return p && canAsk(c, p, own) ? p : undefined;
  };

  const creature = (x: Combatant) => (x.creatureRef ? registry.getKind(x.creatureRef, "creature") : undefined);
  /** A party member of a homebrew system rolls the system's own initiative; anyone else a d20 plus a bonus. */
  const initiativeRoll = (x: Combatant) => {
    const p = member(x);
    if (system && p) return initiativeFor(p, system, registry, rollDie);
    const dex = creature(x)?.abilities?.dex;
    return rollDie(20) + (p ? (system ? systemCombat(p, system, registry).initiative : deriveSheet(p, registry).combat.initiative) : dex ? abilityModifier(dex) : 0);
  };

  const chosen = order.filter((x) => picked.includes(x.id));
  const n = Math.max(0, parseInt(amount, 10) || 0);
  const pick = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  /** The save each fighter made: rolled here for foes, answered by the players for theirs. */
  const markOf = (x: Combatant): SaveMark | undefined => {
    if (!saves) return undefined;
    const p = member(x);
    const a = saves.askId ? c.asks.find((k) => k.id === saves.askId) : undefined;
    const total = p && a?.to.includes(p.id) ? answerOf(a, p) : undefined;
    return saves.marks[x.id] ?? (total === undefined ? undefined : { total, passed: total >= saves.dc });
  };

  /** Without a GM they're asked right here, in plain sight. */
  const sent = () => !solo && toast(t("Sent to the players."));

  /** Damage (or healing, `sign` -1) for everyone ticked: half for those who made the save. */
  const apply = (sign: 1 | -1) => {
    let next = c;
    const byAmount = new Map<number, string[]>();
    for (const x of chosen) {
      const own = sign > 0 && markOf(x)?.passed ? (saves?.none ? 0 : Math.floor(n / 2)) : n;
      const p = asked(x);
      if (p) byAmount.set(own, [...(byAmount.get(own) ?? []), p.id]);
      else {
        // A party member whose player can't be reached: the GM keeps count from here.
        const s = stats(x);
        if (x.hp === undefined && s.hp !== undefined) next = updateCombatant(next, x.id, { hp: s.hp, hpMax: s.hpMax });
        next = hurtCombatant(next, x.id, own * sign);
      }
    }
    for (const [value, to] of byAmount) if (value) next = askPlayers(next, { to, kind: sign > 0 ? "damage" : "heal", amount: value });
    onSave(next);
    if (byAmount.size) sent();
    setAmount("");
    setSaves(null);
    setPicked([]);
  };

  /** What a foe's own roll comes to: it walks, spends what it used, and hurts; a save goes to the bar, to roll and halve. */
  const doTurn = (x: Combatant, turn: Turn) => {
    let next = updateCombatant(c, x.id, { ...(turn.move ? { pos: { x: turn.move.x, y: turn.move.y } } : {}), ...(turn.used ? { used: turn.used } : {}) });
    if (turn.save) {
      setAmount(String(turn.damage));
      setPicked(turn.targets);
      return rollSaves(turn.save.ability, turn.save.dc, { from: next, who: turn.targets, half: turn.save.half });
    }
    if (turn.damage) next = hurt(next, turn.targets, turn.damage);
    onSave(next);
  };
  const hurt = (from: Campaign, ids: string[], value: number): Campaign => {
    let next = from;
    const to: string[] = [];
    for (const x of order.filter((k) => ids.includes(k.id))) {
      const p = asked(x);
      if (p) to.push(p.id);
      else {
        const s = stats(x);
        if (x.hp === undefined && s.hp !== undefined) next = updateCombatant(next, x.id, { hp: s.hp, hpMax: s.hpMax });
        next = hurtCombatant(next, x.id, value);
      }
    }
    if (!to.length) return next;
    sent();
    return askPlayers(next, { to, kind: "damage", amount: value });
  };

  const putCondition = (name: string, rounds: number) => {
    let next = c;
    for (const x of chosen) next = addCondition(next, x.id, name, rounds || undefined);
    const to = chosen.flatMap((x) => asked(x)?.id ?? []);
    if (to.length) next = askPlayers(next, { to, kind: "condition", what: name });
    onSave(next);
    setPicked([]);
  };

  const rollSaves = (ability: Ability, dc: number, foe?: { from: Campaign; who: string[]; half: boolean }) => {
    const marks: Saves["marks"] = {};
    const those = foe ? order.filter((x) => foe.who.includes(x.id)) : chosen;
    const now = foe?.from ?? c;
    for (const x of those) {
      if (asked(x)) continue;
      const def = creature(x);
      const p = member(x);
      const listed = def?.saves[ability];
      const bonus =
        p && !system
          ? (deriveSheet(p, registry).abilities.find((a) => a.ability === ability)?.save ?? 0)
          : listed
            ? Number(listed.replace("−", "-")) || 0
            : def
              ? abilityModifier(def.abilities[ability])
              : 0;
      const total = rollDie(20) + bonus;
      marks[x.id] = { total, passed: total >= dc };
    }
    const to = those.flatMap((x) => asked(x)?.id ?? []);
    const next = to.length ? askPlayers(now, { to, kind: "roll", what: `save:${ability}`, dc }) : now;
    if (next !== c) onSave(next);
    setSaves({ ability, dc, marks, none: foe && !foe.half, askId: next === now ? undefined : next.asks.at(-1)?.id });
    amountRef.current?.focus();
  };

  const findCondition = (name: string) => registry.all("condition").find((x) => x.name.toLowerCase() === name.toLowerCase() || txName(x).toLowerCase() === name.toLowerCase());
  const active = !!combat?.active;
  // Turns and damage travel right away while a fight is on.
  const live = active && !!c.link;
  useEffect(() => {
    if (!live) return;
    setLiveSync(true);
    return () => setLiveSync(false);
  }, [live]);

  const waitingOn = (x: Combatant) => {
    const p = member(x);
    return !!p && c.asks.some((a) => a.to.includes(p.id) && answerOf(a, p) === undefined && (a.kind === "damage" || a.kind === "heal"));
  };

  const turnPanel = () => {
    if (!active || !now) return null;
    const p = member(now);
    const s = stats(now);
    const cls = p?.classes.map((cl) => `${registry.get(cl.classRef) ? txName(registry.get(cl.classRef)!) : ""} ${cl.level}`.trim()).join(" / ");
    return (
      <TurnPanel
        wide={!!beside}
        name={now.name}
        {...fighterLook(now, p, registry)}
        about={[cls, s.ac !== undefined && `${t("AC")} ${s.ac}`].filter(Boolean).join(", ")}
        hp={s.hp === undefined ? undefined : { current: s.hp, max: s.hpMax }}
        waiting={waitingOn(now)}
        round={combat!.round}
        onNext={() => onSave(nextTurn(c))}
        onEnd={() => setEnding(true)}
      />
    );
  };

  const header = (
    <div className="flex flex-wrap items-center gap-2 empty:hidden max-md:[&>button]:flex-1">
      {!active && (
        <Button variant="primary" disabled={!order.length} onClick={() => onSave(startCombat(c))}>
          {t("Start the fight")}
        </Button>
      )}
      {order.some((x) => x.initiative === undefined) && (
        <Button onClick={() => onSave(rollInitiative(c, initiativeRoll))}>
          <Dices /> {t("Roll initiative")}
        </Button>
      )}
      {missing.length > 0 && !active && (
        <Button onClick={() => onSave(missing.reduce((next, p) => addCombatant(next, partyCombatant(p, system, registry)), c))}>
          <Plus /> {t("Add the party")}
        </Button>
      )}
      <GmBattleMap campaign={c} own={own} onSave={onSave} />
    </div>
  );

  const fighter = (x: Combatant) => {
    const isNow = now?.id === x.id;
    const s = stats(x);
    const mark = markOf(x);
    const waiting = waitingOn(x);
    const { look } = fighterLook(x, member(x), registry);
    const def = isNow ? creature(x) : undefined;
    const uses = foeUses(def);
    return (
      <li
        key={x.id}
        className={cx(
          "group/fighter relative flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line max-md:gap-x-2 max-md:py-2",
          isNow ? "py-4" : "py-3",
          picked.includes(x.id) && "bg-gold-wash shadow-[-0.5rem_0_0_var(--gold-wash),0.5rem_0_0_var(--gold-wash)]",
          (s.hp === 0 || x.hidden) && "opacity-60",
        )}
      >
        <input type="checkbox" className="size-5 shrink-0" aria-label={t("Select {name}", { name: x.name })} checked={picked.includes(x.id)} onChange={() => pick(x.id)} />
        <input
          type="number"
          aria-label={t("Initiative of {name}", { name: x.name })}
          title={t("Initiative")}
          placeholder="–"
          // A number in the margin, until it's pointed at.
          className={cx(
            inputClass,
            "w-11 [appearance:textfield] border-transparent bg-transparent px-1 py-1 text-center text-lg placeholder:text-ink-soft hover:border-input max-md:w-10 [&::-webkit-inner-spin-button]:hidden",
            isNow ? "font-bold" : "text-ink-soft",
          )}
          value={x.initiative ?? ""}
          onChange={(e) => onSave(updateCombatant(c, x.id, { initiative: e.target.value === "" ? undefined : Math.max(-20, Math.min(60, Math.round(Number(e.target.value) || 0))) }))}
        />
        <span className="flex min-w-0 flex-1 basis-20 flex-wrap items-center gap-x-2 gap-y-1 leading-snug">
          <button
            type="button"
            onClick={() => setSheet({ id: x.id, tab: "actions" })}
            title={t("What {name} can do", { name: x.name })}
            className={cx("text-left font-serif font-bold [overflow-wrap:anywhere] underline-offset-4 hover:underline", isNow ? "text-3xl leading-tight max-md:text-2xl" : "text-xl")}
          >
            {x.name}
          </button>
          {isNow && <span className="sr-only">{t("acting now")}</span>}
          {x.hidden && <EyeOff role="img" aria-label={t("Hidden from the players")} className="size-4 text-ink-soft" />}
          {x.notes && (
            <span className="max-w-48 truncate text-xs text-ink-soft" title={x.notes}>
              {x.notes}
            </span>
          )}
          {x.conditions.map((name) => {
            const rule = findCondition(name);
            const end = x.conditionEnds[name];
            return (
              <span key={name} className="inline-flex items-center rounded-md bg-sunken text-sm">
                <button type="button" disabled={!rule} title={rule && t("Read the rules")} className="rounded-l-md py-0.5 pl-2 enabled:hover:text-indigo" onClick={() => rule && setReading(rule)}>
                  {rule ? txName(rule) : name}
                  {end ? `, ${t("until round {n}", { n: end })}` : ""}
                </button>
                <button
                  type="button"
                  aria-label={t("Remove {condition} from {name}", { condition: name, name: x.name })}
                  className="rounded-r-md py-1 pr-1.5 pl-1 text-ink-soft hover:text-ink"
                  onClick={() =>
                    onSave(
                      setConditions(
                        c,
                        x.id,
                        x.conditions.filter((k) => k !== name),
                      ),
                    )
                  }
                >
                  <X className="size-3" />
                </button>
              </span>
            );
          })}
          {mark && (
            <button
              type="button"
              title={t("Tap to change")}
              onClick={() => setSaves({ ...saves!, marks: { ...saves!.marks, [x.id]: { ...mark, passed: !mark.passed } } })}
              className={cx("rounded-md px-2 py-0.5 text-xs font-semibold", mark.passed ? "bg-moss/15 text-moss" : "bg-madder-wash text-madder")}
            >
              {mark.total}: {mark.passed ? (saves?.none ? t("saved") : t("saved, half")) : t("failed")}
            </button>
          )}
        </span>
        {/* Phones: the armour class over the hit points, so a fighter keeps to one line. */}
        <span className="flex items-center gap-3 max-md:flex-col max-md:items-end max-md:gap-0">
          {s.ac !== undefined && (
            <span className="text-sm whitespace-nowrap text-ink-soft max-md:px-1 max-md:text-xs">
              {t("AC")} {s.ac}
            </span>
          )}
          {s.hp !== undefined && (
            <button
              type="button"
              {...look}
              aria-label={t("Hit points of {name}: {hp} of {max}", { name: x.name, hp: s.hp, max: s.hpMax ?? s.hp })}
              title={t("Change its hit points")}
              onClick={() => {
                setPicked([x.id]);
                setTimeout(() => amountRef.current?.focus());
              }}
              className="flex items-center gap-4 px-1 hover:bg-sunken max-md:flex-col max-md:items-end max-md:gap-0"
            >
              <span className="flex max-md:order-last md:w-40 xl:w-56">
                <HpYarn current={s.hp} max={s.hpMax ?? s.hp} className="w-full max-md:hidden" />
                <HpYarn short current={s.hp} max={s.hpMax ?? s.hp} className="w-13 md:hidden" />
              </span>
              <span className="flex min-w-20 items-baseline justify-end gap-1 leading-none max-md:min-w-0">
                {waiting && <Hourglass role="img" aria-label={t("waiting for the player")} className="size-3 self-center text-gold" />}
                <strong className="text-lg leading-none">{s.hp}</strong>
                <span className="text-ink-soft">/ {s.hpMax}</span>
              </span>
            </button>
          )}
        </span>
        {isNow && solo?.mine.some((m) => m.id === x.characterId) && (
          <span className="basis-full">
            <Button size="sm" onClick={() => solo.onOpen(x.characterId!)}>
              {t("Open the sheet")}
            </Button>
          </span>
        )}
        {isNow && !x.characterId && (
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2">
            <TacticLine campaign={c} foe={x} registry={registry} round={combat?.round ?? 1} onOpen={() => setSheet({ id: x.id, tab: "tactics" })} />
            {/* A new turn starts without the last one's roll. */}
            {x.hp !== 0 && <FoeTurn key={`${x.id} ${combat?.round}`} campaign={c} foe={x} standing={order.map((k) => ({ ...k, ...stats(k) }))} registry={registry} onDo={(turn) => doTurn(x, turn)} />}
          </div>
        )}
        {uses.length > 0 && (
          <span className="flex basis-full flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            {uses.map((u) => (
              <span key={u.key} className="inline-flex items-center gap-1">
                {u.key === LEGENDARY ? t("Legendary actions") : u.key.replace(/\s*\(.*$/, "")}
                <UseDots use={u} fighter={x} onChange={(used) => onSave(updateCombatant(c, x.id, { used }))} />
              </span>
            ))}
          </span>
        )}
      </li>
    );
  };

  /** What happens to whoever's ticked. */
  const bar = chosen.length > 0 && (
    <div
      data-foot
      role="group"
      aria-label={t("Selected fighters")}
      className="sticky bottom-2 z-20 flex flex-wrap items-center gap-2 rounded-lg border-2 border-ink bg-card p-2 max-md:bottom-[calc(var(--bottom-bar,0px)+4.25rem)] max-md:gap-1.5"
    >
      <span className="min-w-0 truncate px-1 text-sm font-semibold max-md:sr-only">{chosen.length === 1 ? chosen[0].name : t("{n} selected", { n: chosen.length })}</span>
      <input
        ref={amountRef}
        type="number"
        min={0}
        aria-label={t("Amount")}
        placeholder="0"
        className={cx(inputClass, "w-16")}
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && n && apply(1)}
      />
      <Button size="sm" variant="quiet" className="px-2" disabled={n < 2} aria-label={t("Half")} title={t("Half: resistance, or a save made")} onClick={() => setAmount(String(Math.floor(n / 2)))}>
        ½
      </Button>
      <Button size="sm" variant="danger" disabled={!n} onClick={() => apply(1)}>
        {t("Damage")}
      </Button>
      <Button size="sm" disabled={!n} onClick={() => apply(-1)}>
        {t("Heal")}
      </Button>
      <ConditionPicker registry={registry} onPick={putCondition} />
      {!system && <SavePicker onRoll={rollSaves} />}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="quiet" className="px-1.5" aria-label={t("More")}>
            <EllipsisVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {chosen.some((x) => !x.characterId) && (
            <DropdownMenuItem
              onSelect={() => {
                const hide = chosen.some((x) => !x.characterId && !x.hidden);
                onSave(chosen.reduce((next, x) => (x.characterId ? next : updateCombatant(next, x.id, { hidden: hide || undefined })), c));
                setPicked([]);
              }}
            >
              {chosen.some((x) => !x.characterId && !x.hidden) ? (
                <>
                  <EyeOff /> {t("Hide from the players")}
                </>
              ) : (
                <>
                  <Eye /> {t("Show to the players")}
                </>
              )}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => onSave(chosen.reduce((next, x) => updateCombatant(next, x.id, { initiative: initiativeRoll(x) }), c))}>
            <Dices /> {t("Roll initiative")}
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => {
              onSave(chosen.reduce((next, x) => removeCombatant(next, x.id), c));
              setPicked([]);
            }}
          >
            <X /> {t("Remove from the fight")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      {beside ? createPortal(turnPanel(), beside) : beside === null && active && <div className="-mx-4 -mt-3 max-md:sticky max-md:top-[3.25rem] max-md:z-20 md:-mx-6 md:-mt-5">{turnPanel()}</div>}
      {header}
      {!active && order.length > 0 && <p className="text-xs text-ink-soft">{t("Players see the fight once you start it.")}</p>}
      {combat && <RoundNews combat={combat} />}
      {active && <HitsWaiting campaign={c} own={own} onSave={onSave} />}
      {solo && active && <OwnAsks campaign={c} mine={solo.mine} registry={registry} onChange={solo.onChange} />}
      {active && <AskResults campaign={c} onSave={onSave} />}
      {order.length > 0 && <ol className="flex flex-col">{order.map(fighter)}</ol>}
      {bar}
      {!system && active && <AskParty campaign={c} own={own} registry={registry} onSave={onSave} className="self-start max-md:hidden" />}
      <AddToFight key={active ? "going" : "before"} open={!active} campaign={c} registry={registry} onSave={onSave} onRead={setReading} />
      {active && missing.length > 0 && (
        <Button className="self-start" onClick={() => onSave(missing.reduce((next, p) => addCombatant(next, partyCombatant(p, system, registry)), c))}>
          <Plus /> {t("Add the party")}
        </Button>
      )}
      {combat && order.length > 0 && (
        <Disclosure
          summary={
            <span className="font-bold">
              {t("As the fight goes on")}
              {combat.events?.length ? ` (${combat.events.length})` : ""}
            </span>
          }
        >
          <EventsEditor from={combat.round} events={combat.events ?? []} onChange={(events) => onSave({ ...c, combat: { ...combat, events } })} />
        </Disclosure>
      )}
      <PreparedFights campaign={c} registry={registry} onSave={onSave} tactics={tactics} />

      <EndFight
        open={ending}
        campaign={c}
        registry={registry}
        reach={system || c.rules.advancement !== "xp" ? [] : c.party.filter((p) => combat?.combatants.some((x) => x.characterId === p.id) && canAsk(c, p, own))}
        onSave={onSave}
        onClose={() => setEnding(false)}
      />
      <FighterSheet start={sheet?.tab} campaign={c} fighter={combat?.combatants.find((x) => x.id === sheet?.id)} registry={registry} onSave={onSave} onClose={() => setSheet(null)} />
      <Dialog open={!!reading} onOpenChange={(o) => !o && setReading(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogTitle className="sr-only">{reading && txName(reading)}</DialogTitle>
          <DialogDescription className="sr-only">{t("Rules text from {source}.", { source: reading ? registry.packName(reading.packId) : "" })}</DialogDescription>
          {reading && <EntityDetail e={reading} registry={registry} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Conditions to put on: the packs', or any words, for some rounds or until removed. */
function ConditionPicker({ registry, onPick }: { registry: ContentRegistry; onPick: (name: string, rounds: number) => void }) {
  const [open, setOpen] = useState(false);
  const [rounds, setRounds] = useState("");
  const [text, setText] = useState("");
  const put = (name: string) => {
    onPick(name, Math.max(0, parseInt(rounds, 10) || 0));
    setOpen(false);
    setText("");
    setRounds("");
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm">{t("Condition")}</Button>
      </PopoverTrigger>
      <PopoverContent className="flex w-[min(20rem,calc(100vw-2rem))] flex-col gap-3">
        <label className="flex items-center gap-2 text-sm">
          {t("for rounds")}
          <input type="number" min={0} placeholder="∞" className={cx(inputClass, "w-16 py-1")} value={rounds} onChange={(e) => setRounds(e.target.value)} />
        </label>
        <div className="flex max-h-56 flex-wrap gap-1.5 overflow-y-auto">
          {registry.all("condition").map((x) => (
            <button key={x.ref} type="button" className="rounded-md border border-line px-2.5 py-0.5 text-sm hover:border-indigo hover:text-indigo max-md:py-1" onClick={() => put(x.name)}>
              {txName(x)}
            </button>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) put(text.trim().slice(0, 60));
          }}
        >
          <input aria-label={t("Another condition")} placeholder={t("Or your own words")} className={cx(inputClass, "py-1")} value={text} onChange={(e) => setText(e.target.value)} />
          <Button size="sm" className="h-auto" type="submit" disabled={!text.trim()}>
            {t("Add")}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

/** A save for everyone ticked: foes roll here, players on their own sheet. */
function SavePicker({ onRoll }: { onRoll: (ability: Ability, dc: number) => void }) {
  const [open, setOpen] = useState(false);
  const [ability, setAbility] = useState<Ability>("dex");
  const [dc, setDc] = useState("");
  const n = parseInt(dc, 10) || 0;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm">{t("Save")}</Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto">
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (n < 1) return;
            onRoll(ability, Math.min(100, n));
            setOpen(false);
          }}
        >
          <SelectBox
            size="sm"
            className="w-auto"
            aria-label={t("Ability")}
            value={ability}
            onValueChange={(v) => setAbility(v as Ability)}
            options={ABILITIES.map((a) => ({ value: a, label: t(ABILITY_NAMES[a]) }))}
          />
          <input type="number" min={1} aria-label={t("DC")} placeholder={t("DC")} className={cx(inputClass, "w-18 py-1")} value={dc} onChange={(e) => setDc(e.target.value)} />
          <Button size="sm" variant="primary" type="submit" disabled={n < 1}>
            {t("Roll")}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

/** Searching the compendium, naming someone, pinned rules: open while there's no fight yet, folded after. */
function AddToFight({
  open,
  campaign: c,
  registry,
  onSave,
  onRead,
}: {
  open: boolean;
  campaign: Campaign;
  registry: ContentRegistry;
  onSave: (c: Campaign) => void;
  onRead: (e: IndexedEntity) => void;
}) {
  const [count, setCount] = useState("1");
  const [name, setName] = useState("");
  const n = Math.min(20, Math.max(1, parseInt(count, 10) || 1));
  const add = (base: Omit<Parameters<typeof addCombatant>[1], "name">, label: string) => {
    onSave(Array.from({ length: n }, (_, i) => (n > 1 ? `${label} ${i + 1}` : label)).reduce((next, x) => addCombatant(next, { ...base, name: x }), c));
    toast.success(t("Added {name} to the fight.", { name: label }));
  };
  const actionsFor = (e: IndexedEntity): LookupAction[] => {
    if (e.kind === "creature") {
      const m = e as IndexedEntity<"creature">;
      return [{ label: n > 1 ? t("Add {n} to the fight", { n }) : t("Add to the fight"), run: () => add({ creatureRef: m.ref, hp: m.hp.average, hpMax: m.hp.average, ac: m.ac }, m.name) }];
    }
    return e.kind === "condition" || e.kind === "rule" ? [{ label: c.pinned.includes(e.ref) ? t("Unpin") : t("Pin"), run: () => onSave(togglePinned(c, e.ref)) }] : [];
  };
  return (
    <>
      {c.pinned.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("Pinned rules")}>
          <Pin className="size-4 text-ink-soft" aria-hidden />
          {c.pinned.map((ref) => {
            const e = registry.get(ref);
            return e ? (
              <span key={ref} className="inline-flex items-center rounded-md bg-sunken text-sm">
                <button type="button" className="rounded-l-md px-2.5 py-0.5 hover:text-indigo" onClick={() => onRead(e)}>
                  {txName(e)}
                </button>
                <button type="button" aria-label={t("Unpin {name}", { name: e.name })} className="rounded-r-md px-1.5 py-0.5 text-ink-soft hover:text-ink" onClick={() => onSave(togglePinned(c, ref))}>
                  <X className="size-3" />
                </button>
              </span>
            ) : null;
          })}
        </div>
      )}
      <Disclosure open={open} summary={<span className="font-bold">{t("Add fighters, look up rules")}</span>}>
        <div className="flex flex-col gap-3">
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              add({}, name.trim());
              setName("");
            }}
          >
            <input
              type="number"
              min={1}
              max={20}
              aria-label={t("How many creatures")}
              title={t("How many creatures")}
              className={cx(inputClass, "w-16")}
              value={count}
              onChange={(e) => setCount(e.target.value)}
            />
            <span aria-hidden className="text-ink-soft">
              ×
            </span>
            <input aria-label={t("Name your own")} placeholder={t("Name your own")} className={cx(inputClass, "max-w-xs min-w-24 flex-1")} value={name} onChange={(e) => setName(e.target.value)} />
            <Button type="submit" disabled={!name.trim()}>
              {t("Add")}
            </Button>
          </form>
          <LookupPanel registry={registry} kinds={LOOKUP_KINDS.combat} actionsFor={actionsFor} />
        </div>
      </Disclosure>
    </>
  );
}

/** How the fight went, and what it was worth. */
function EndFight({
  open,
  campaign: c,
  registry,
  reach,
  onSave,
  onClose,
}: {
  open: boolean;
  campaign: Campaign;
  registry: ContentRegistry;
  /** Who can be given XP here. */
  reach: Character[];
  onSave: (c: Campaign) => void;
  onClose: () => void;
}) {
  const guide = fightGuide(registry);
  const worth = fightWorth(c, (ref) => {
    const cr = registry.getKind(ref, "creature")?.cr;
    return cr === undefined ? undefined : guide?.worth[cr];
  });
  const each = reach.length ? Math.floor(worth.total / reach.length) : 0;
  const [xp, setXp] = useState<string | null>(null);
  const give = Math.max(0, parseInt(xp ?? String(each), 10) || 0);
  const end = (clear: boolean) => {
    let next = endCombat(c);
    if (clear) next = clearFoes(next);
    if (give && reach.length) next = askPlayers(next, { to: reach.map((p) => p.id), kind: "xp", amount: give } satisfies NewAsk);
    onSave(next);
    setXp(null);
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle className="font-serif text-2xl font-bold">{t("End the fight?")}</DialogTitle>
        <DialogDescription asChild>
          <div className="flex flex-wrap gap-2">
            <Badge>{tn(c.combat?.round ?? 0, "{n} round", "{n} rounds")}</Badge>
            {worth.foes > 0 && <Badge>{t("{n} of {of} foes down", { n: worth.fallen, of: worth.foes })}</Badge>}
            {worth.total > 0 && guide && (
              <Badge>
                {worth.total} {guide.unit}
              </Badge>
            )}
          </div>
        </DialogDescription>
        {reach.length > 0 && (
          <label className="flex items-center gap-2">
            {t("XP each")}
            <input type="number" min={0} className={cx(inputClass, "w-24")} value={xp ?? each} onChange={(e) => setXp(e.target.value)} />
          </label>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="quiet" onClick={() => end(false)}>
            {t("End, keep the list")}
          </Button>
          <Button variant="primary" onClick={() => end(true)}>
            {t("End the fight")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
