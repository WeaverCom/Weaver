import { HpYarn } from "./HpYarn";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { nameFromRef } from "../core/registry";
import { MentionArea } from "./mentions";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { Character } from "../core/character";
import type { Campaign } from "../core/campaign";
import { accept, answerRoll, asksFor, turnDown } from "../core/asks";
import { AskCards, rollName } from "./Asks";
import { stillActive } from "../core/rest";
import { RestDialog } from "./RestDialog";
import { TypedRoll } from "./typedRoll";
import { useWakeLock } from "./wakeLock";
import { setLiveSync } from "./campaignSync";
import { inventoryItem } from "../core/modifiers";
import {
  clearTempHp,
  consumeItem,
  currentHp,
  endConcentration,
  resolveConcentration,
  rollDeathSave,
  setDeathSave,
  damage,
  fullRecover,
  heal,
  hitDice,
  longRest,
  addEffect,
  regainWithSlot,
  removeEffect,
  resources,
  itemSource,
  setToggle,
  toggleFeatures,
  setPlay,
  setTempHp,
  shortRest,
  spendHitDie,
  togglePactSlot,
  toggleSlot,
  useResource as spendResource,
  type ResourceState,
} from "../core/play";
import type { ContentRegistry } from "../core/registry";
import { deriveSheet } from "../core/sheet";
import { parseDice } from "../core/dice";
import { resistances } from "../core/resistances";
import { rollHints, type RollAbout } from "../core/rollHints";
import { castingSources, spellSlots } from "../core/spellcasting";
import { recoverable, recoverPact, recoverSlots, slotRecoveries, type SlotRecovery } from "../core/slotRecovery";
import { masterySlots } from "../core/masteries";
import { activeEffects } from "../core/active";
import { nextRound, startRounds, stopRounds } from "../core/durations";
import { addCompanion, hurtCompanion, removeCompanion, updateCompanion } from "../core/companions";
import { setStatus } from "../core/progress";
import { characterSpells, TIMING_LABELS, timingOfText, turnOptions, type PlaySpell, type Timing, type TurnOption } from "../core/turn";
import { untrainedArmor, untrainedText } from "../core/proficiencies";
import { describeModifier } from "../core/modifiers";
import { Switch } from "@/components/ui/switch";
import { togglePin } from "../core/layout";
import { Customize, useParts } from "./Arrange";
import { LOOKUP_KINDS, LookupButton } from "./Lookup";
import { loadUndo, saveUndo } from "./undoStore";
import { rollDie } from "./dice";
import { Corner, DiceTray, noteRoll, onRoll, rollDice, rollTest, type TrayCheck, type TrayHint, UndoButton } from "./DiceTray";
import { Rollable } from "./rollable";
import { RollButton, SpellControls } from "./spellControls";
import { ItemActions, lengthText } from "./itemActions";
import { newEvents, switchEvents, withEvents } from "../core/activity";
import { announceToPlayer } from "./activity";
import { Dices, Lock, Moon, Shield, Sparkles, Star, Swords, Tent, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { list, msg, t, tn } from "@/i18n";
import { Badge, Button, Chip, Clamp, Count, cx, Disclosure, fmtMod, inputClass, RulesText, Tabs, SelectBox, spellLevelName, Pager } from "./kit";
import { Term } from "./rules";
import { CoinPurse } from "./StartingEquipment";
import { clearArrived, useArrived } from "./arrived";
import { ask } from "./confirm";
import { tr } from "@/i18n/rich";
import { tx, txName, txPart } from "@/i18n/content";

interface Props {
  character: Character;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
  /** The campaign it plays in, on this device: what its GM asks for shows here. */
  campaign?: Campaign;
  /** Opens a step of Build. */
  onBuild?: (step: "spells" | "masteries") => void;
}

type PlayTab = "actions" | "spells" | "features" | "equipment" | "companions" | "active" | "rest";

/** Pips: filled = available, empty = used. Clicking spends or restores one. */
export function Pips({
  max,
  used,
  label,
  onSpend,
  onRestore,
  tone = "indigo",
}: {
  max: number;
  used: number;
  label: string;
  onSpend: () => void;
  onRestore: () => void;
  tone?: "indigo" | "madder" | "moss" | "gold";
}) {
  const fill = { indigo: "border-indigo bg-indigo", madder: "border-madder bg-madder", moss: "border-moss bg-moss", gold: "border-gold bg-gold" }[tone];
  return (
    <span className="inline-flex flex-wrap " role="group" aria-label={t("{label}: {n} of {max} left", { label, n: max - used, max })}>
      {Array.from({ length: max }, (_, i) => {
        const available = i < max - used;
        return (
          <button
            key={i}
            type="button"
            // The dot is small, the area that takes the tap is not.
            className="group/pip grid size-6 place-items-center rounded-full max-md:size-8"
            aria-label={available ? t("Use {name}", { name: label }) : t("Restore {name}", { name: label })}
            onClick={available ? onSpend : onRestore}
          >
            <span aria-hidden className={cx("size-[1.1rem] rounded-full border-2 transition-colors", available ? fill : "border-line bg-transparent group-hover/pip:border-ink-soft")} />
          </button>
        );
      })}
    </span>
  );
}

/** A counter shown with its pips (or a number for big pools) and how it comes back. */
function Uses({ r, c, registry, onChange }: { r: ResourceState; c: Character; registry: ContentRegistry; onChange: (c: Character) => void }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-sm">
      {r.max <= 12 ? (
        <Pips tone="gold" max={r.max} used={r.used} label={r.name} onSpend={() => onChange(spendResource(c, r.id, 1, registry))} onRestore={() => onChange(spendResource(c, r.id, -1, registry))} />
      ) : (
        <span className="inline-flex items-center gap-1.5">
          <Button size="sm" aria-label={t("Use {name}", { name: r.name })} onClick={() => onChange(spendResource(c, r.id, 1, registry))}>
            −
          </Button>
          <strong>{r.max - r.used}</strong>/{r.max}
          <Button size="sm" aria-label={t("Restore {name}", { name: r.name })} onClick={() => onChange(spendResource(c, r.id, -1, registry))}>
            +
          </Button>
        </span>
      )}
      <span className="text-xs text-ink-soft">
        {r.die ? `d${r.die}, ` : ""}
        {t("{left} of {max} left,", { left: r.max - r.used, max: r.max })}{" "}
        {r.recharge === "short"
          ? t("back on a short rest")
          : r.recharge === "long"
            ? r.shortRestRegain
              ? t("back on a long rest ({n} on a short rest)", { n: r.shortRestRegain })
              : t("back on a long rest")
            : t("doesn't recharge")}
      </span>
    </span>
  );
}

export function PlayView({ character: c, registry, onChange, campaign, onBuild }: Props) {
  if (c.classes.length === 0)
    return (
      <div className="rounded-lg border border-dashed border-line p-6">
        <h3 className="font-serif text-2xl font-bold">{t("Not ready to play yet")}</h3>
        <p className="mt-1 max-w-[60ch] text-ink-soft">{t("Take a first class level in Build. Hit points, actions and spells all come from your class, species and background.")}</p>
      </div>
    );
  return (
    <Rollable onRoll={noteRoll}>
      <PlayScreen c={c} registry={registry} onChange={onChange} campaign={campaign} onBuild={onBuild} />
    </Rollable>
  );
}

/** What's carried right now, in short: to tell whether it changed. */
const carriedKey = (c: Character) => JSON.stringify([Object.values(c.coins), c.inventory.map((e) => [e.id, e.quantity, +e.equipped, +e.attuned])]);

/**
 * Saves a Play change and records what happened: the switches compared before/after (conditions,
 * death saves…) join the events the action itself logged; the player gets a pop-up for each.
 */
function useRecorder(c: Character, registry: ContentRegistry, save: (c: Character) => void) {
  const latest = useRef(c);
  latest.current = c;
  /** What Play looked like before each change, newest last, for Undo (kept for this browser tab). */
  type Step = {
    play: Character["play"];
    log: Character["log"];
    tapestry?: Character["tapestry"];
    carried?: { before: Pick<Character, "inventory" | "coins"> & Partial<Pick<Character, "sales">>; after: string };
  };
  const history = useRef<{ id: string; steps: Step[] }>({ id: c.id, steps: loadUndo<Step>("play", c.id) });
  if (history.current.id !== c.id) history.current = { id: c.id, steps: loadUndo<Step>("play", c.id) };
  const [depth, setDepth] = useState(history.current.steps.length);
  const record = useCallback(
    (next: Character) => {
      const before = latest.current;
      const fresh = newEvents(before.log, next.log);
      const rested = fresh.some((e) => e.kind === "short-rest" || e.kind === "long-rest");
      const out = rested
        ? next
        : withEvents(
            next,
            switchEvents(before.play, next.play, (ref) => registry.get(ref)?.name),
          );
      announceToPlayer(newEvents(before.log, out.log), registry);
      // What was used, dropped or sold comes back too. Not what was handed to someone: it may be theirs already.
      const moved = before.inventory !== out.inventory && before.party.outbox === out.party.outbox && carriedKey(before) !== carriedKey(out);
      if (moved || JSON.stringify(before.play) !== JSON.stringify(out.play)) {
        const h = history.current;
        const carried = moved ? { before: { inventory: before.inventory, coins: before.coins, sales: before.sales }, after: carriedKey(out) } : undefined;
        h.steps = [...h.steps.slice(-24), { play: before.play, log: before.log, tapestry: before.tapestry, ...(carried ? { carried } : {}) }];
        setDepth(h.steps.length);
        saveUndo("play", h.id, h.steps);
      }
      latest.current = out;
      save(out);
    },
    [registry, save],
  );
  const undo = useCallback(() => {
    const h = history.current;
    const prev = h.steps.at(-1);
    if (!prev) return;
    h.steps = h.steps.slice(0, -1);
    setDepth(h.steps.length);
    saveUndo("play", h.id, h.steps);
    // Something else has come or gone since: leave what's carried as it is, so nothing is lost or doubled.
    const carried = prev.carried?.after === carriedKey(latest.current) ? prev.carried.before : {};
    const restored: Character = { ...latest.current, ...carried, play: prev.play, log: prev.log, ...(prev.tapestry ? { tapestry: prev.tapestry } : {}), updatedAt: new Date().toISOString() };
    latest.current = restored;
    save(restored);
  }, [save]);
  // Rolls from the dice tray join the log too.
  useEffect(() => onRoll((r) => record(withEvents(latest.current, [{ kind: "roll", name: r.label, amount: r.total, detail: r.detail }]))), [record]);
  return { record, undo, canUndo: depth > 0, latest };
}

function PlayScreen({ c, registry, onChange: save, campaign, onBuild }: TabProps & Pick<Props, "campaign" | "onBuild">) {
  const { record: onChange, undo, canUndo, latest } = useRecorder(c, registry, save);
  useWakeLock();
  const asks = asksFor(campaign, c);
  // A fight, or something asked: answers and turns should travel right away.
  const live = !!campaign?.link && (!!campaign.combat?.active || asks.length > 0);
  useEffect(() => {
    if (!live) return;
    setLiveSync(true);
    return () => setLiveSync(false);
  }, [live]);
  const untrained = untrainedText(untrainedArmor(c, registry));
  /** The rest being taken, and the GM's ask it answers, if any. */
  const [resting, setResting] = useState<{ long: boolean; ask?: string } | null>(null);
  const rest = () => {
    const asked = asks.find((a) => a.id === resting?.ask);
    if (asked) return accept(latest.current, asked, registry);
    return resting?.long ? longRest(latest.current, registry) : shortRest(latest.current, registry);
  };
  const finishRest = (next: Character) => {
    if (resting?.long) rested(next);
    else onChange(next);
    setResting(null);
  };
  /** A long rest, then the way to new spells for those who prepare them. */
  const rested = (next: Character) => {
    onChange(next);
    if (!onBuild) return;
    if (castingSources(c, registry).some((s) => s.prepared > 0)) toast(t("Rested."), { action: { label: t("Change spells"), onClick: () => onBuild("spells") } });
    else if (masterySlots(c, registry).length) toast(t("Rested."), { action: { label: t("Change masteries"), onClick: () => onBuild("masteries") } });
  };
  const hintsFor = (about: RollAbout): TrayHint[] =>
    rollHints(c, registry, about).map((h) => {
      const def = registry.get(h.ref);
      return { label: def ? txName(def) : nameFromRef(h.ref), ...(h.mode ? { mode: h.mode } : {}), ...(h.minus ? { minus: h.minus } : {}) };
    });
  const spells = characterSpells(c, registry);
  const [tab, setTab] = useState<PlayTab>("actions");
  /** What just arrived from the GM, lit up in Equipment until the player has seen it. */
  const arrived = useArrived(c.id);
  const gifts = c.inventory.filter((e) => arrived.has(e.id)).length;
  const tabs: [PlayTab, string][] = [
    ["actions", t("Actions")],
    ...(spells.length > 0 ? ([["spells", t("Spells ({n})", { n: spells.length })]] as [PlayTab, string][]) : []),
    ["features", t("Features")],
    ["equipment", gifts ? t("Equipment ({n} new)", { n: gifts }) : t("Equipment")],
    ["rest", t("Rest & conditions")],
  ];
  // A spell being concentrated on counts once, though its time is tracked as an effect too.
  const activeCount = activeEffects(c, registry).reduce((n, g) => n + g.items.length, 0) + c.play.effects.filter((e) => !e.spell || e.spell !== c.play.concentration).length;
  tabs.splice(
    tabs.length - 1,
    0,
    ["companions", c.companions.length ? t("Companions ({n})", { n: c.companions.length }) : t("Companions")],
    ["active", activeCount ? t("Active ({n})", { n: activeCount }) : t("Active")],
  );
  const sheet = deriveSheet(c, registry);
  const checks: { label: string; options: TrayCheck[] }[] = [
    {
      label: t("Saving throws"),
      options: sheet.abilities.map((a) => ({
        value: `save:${a.ability}`,
        name: t("{ability} saving throw", { ability: t(a.name) }),
        bonus: a.save,
        about: { kind: "save" as const, ability: a.ability },
        label: `${t(a.name)} ${fmtMod(a.save)}`,
      })),
    },
    {
      label: t("Ability checks"),
      options: sheet.abilities.map((a) => ({
        value: `check:${a.ability}`,
        name: t("{ability} check", { ability: t(a.name) }),
        bonus: a.modifier,
        about: { kind: "check" as const, ability: a.ability },
        label: `${t(a.name)} ${fmtMod(a.modifier)}`,
      })),
    },
    {
      label: t("Skills"),
      options: sheet.skills.map((s) => ({
        value: `skill:${s.skill}`,
        name: t("{skill} check", { skill: t(s.skill) }),
        bonus: s.modifier,
        about: { kind: "check" as const, skill: s.skill },
        label: `${t(s.skill)} ${fmtMod(s.modifier)}`,
      })),
    },
  ];
  const tabParts = tabs.map(([id, label]) => ({ id, label }));
  const tabsArr = useParts(c, "play.tabs", tabParts);
  const bigParts = [
    { id: "vitals", label: t("Hit points and numbers") },
    { id: "pinned", label: t("Pinned") },
    { id: "dice", label: t("Dice tray") },
  ];
  const partsArr = useParts(c, "play.parts", bigParts);
  const tileParts = [
    { id: "ac", label: t("Armor Class") },
    { id: "initiative", label: t("Initiative") },
    { id: "speed", label: t("Speed") },
    { id: "passive", label: t("Passive Perception") },
    { id: "proficiency", label: t("Proficiency") },
    { id: "level", label: t("Level") },
  ];
  const shownTabs = tabs.filter(([id]) => tabsArr.visible.some((p) => p.id === id)).sort((a, b) => tabsArr.all.findIndex((p) => p.id === a[0]) - tabsArr.all.findIndex((p) => p.id === b[0]));
  const current: PlayTab = shownTabs.some(([id]) => id === tab) ? tab : (shownTabs[0]?.[0] ?? "actions");
  const undoButton = <UndoButton onUndo={undo} canUndo={canUndo} hint={t("Takes back the last change to hit points, slots, uses, conditions or what you carry")} />;
  return (
    <div className="flex flex-col gap-5 lg:grid lg:h-full lg:min-h-0 lg:grid-cols-[minmax(20rem,24rem)_minmax(0,1fr)]">
      {partsArr.visible.some((p) => p.id === "dice") ? <DiceTray checks={checks} hintsFor={hintsFor} undo={undoButton} /> : <Corner>{undoButton}</Corner>}
      {/* Desktop: hit points and numbers in a column on the left, the sections on the right; each scrolls inside itself, the page doesn't. */}
      <div className="@container relative flex min-w-0 flex-col gap-5 lg:min-h-0 lg:overflow-y-auto">
        <AskCards
          asks={asks}
          checks={[...checks.flatMap((g) => g.options), { value: "initiative", label: "", name: t("Initiative"), bonus: sheet.combat.initiative, about: { kind: "check", ability: "dex" } }]}
          registry={registry}
          onRoll={(a, check, d20) => {
            const bonus = check?.bonus ?? 0;
            const total = d20 === undefined ? rollTest(check?.name ?? rollName(a.what), bonus, { about: check?.about }) : d20 + bonus;
            // The roll has just joined the log: answer on top of that.
            onChange(answerRoll(latest.current, a, total));
          }}
          onTake={(a, amount) => {
            const next = accept(c, a, registry, amount);
            // A long rest that leaves nothing to decide is one tap.
            if (a.kind === "rest" && (a.what !== "long" || stillActive(next, registry).length)) return setResting({ long: a.what === "long", ask: a.id });
            if (a.kind === "rest") rested(next);
            else onChange(next);
          }}
          onDrop={(a) => onChange(turnDown(c, a))}
        />
        {untrained && <p className="rounded-md border border-gold/60 bg-gold-wash px-3 py-2 text-sm">{untrained}</p>}
        {partsArr.visible.some((p) => p.id === "vitals") && <Vitals c={c} registry={registry} onChange={onChange} />}
        {partsArr.visible.some((p) => p.id === "pinned") && <PinnedBar c={c} registry={registry} onChange={onChange} />}
      </div>
      {/* Sized by the space it gets (beside the numbers or full width), not by the window. */}
      <div className="@container flex min-w-0 flex-col gap-4 lg:min-h-0">
        <div className="flex items-center gap-2 sm:flex-wrap sm:gap-3">
          <Tabs scroll label={t("Play sections")} value={current} onChange={setTab} options={shownTabs} className="max-sm:flex-1" />
          <span className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            <LookupButton registry={registry} kinds={LOOKUP_KINDS.play} />
            <Customize
              character={c}
              onChange={onChange}
              groups={[
                { id: "tabs", label: t("Sections"), screen: "play.tabs", parts: tabParts, compactable: false },
                { id: "tiles", label: t("Numbers at the top"), screen: "play.tiles", parts: tileParts },
                { id: "parts", label: t("Big parts"), screen: "play.parts", parts: bigParts, compactable: false },
              ]}
            />
          </span>
        </div>
        {/* A key for each section: it opens at its top, not where the last one was scrolled to. */}
        <div key={current} className="relative lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1 lg:pb-36">
          {current === "actions" && <ActionsTab c={c} registry={registry} onChange={onChange} />}
          {current === "spells" && <SpellsTab c={c} registry={registry} onChange={onChange} spells={spells} />}
          {current === "features" && <FeaturesTab c={c} registry={registry} onChange={onChange} />}
          {current === "equipment" && <EquipmentTab c={c} registry={registry} onChange={onChange} campaign={campaign} />}
          {current === "companions" && <CompanionsTab c={c} registry={registry} onChange={onChange} />}
          {current === "active" && <ActiveTab c={c} registry={registry} onChange={onChange} />}
          {current === "rest" && <RestTab c={c} registry={registry} onChange={onChange} onRest={(long) => setResting({ long })} />}
        </div>
      </div>
      <ShortRest open={resting?.long === false} c={c} registry={registry} onChange={onChange} rest={rest} onFinish={finishRest} onClose={() => setResting(null)} />
      <RestDialog
        open={!!resting?.long}
        title={t("Take a long rest?")}
        description={t("Hit points, spell slots, hit dice and limited uses come back.")}
        action={t("Take a long rest")}
        rest={rest}
        registry={registry}
        onFinish={finishRest}
        onClose={() => setResting(null)}
      />
    </div>
  );
}

interface TabProps {
  c: Character;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
}

// ---------- vitals ----------

function Vitals({ c, registry, onChange }: TabProps) {
  const [amount, setAmount] = useState("");
  const [crit, setCrit] = useState(false);
  const hp = currentHp(c, registry);
  const sheet = deriveSheet(c, registry);
  const n = Math.max(0, parseInt(amount, 10) || 0);
  const conc = c.play.concentration ? registry.get(c.play.concentration) : undefined;
  const resists = resistances(c, registry);
  /** The numbers on the top strip: the player chooses which show, in what order, and how big. */
  const tileList = [
    { id: "ac", rule: "Armor Class", label: t("Armor Class"), short: t("AC"), value: sheet.combat.ac as ReactNode, hint: sheet.combat.acSource as string | undefined },
    { id: "initiative", rule: "Initiative", label: t("Initiative"), short: t("Init."), value: fmtMod(sheet.combat.initiative) as ReactNode, hint: undefined as string | undefined },
    { id: "speed", rule: "Speed", label: t("Speed"), short: t("Speed"), value: t("{n} ft", { n: sheet.combat.speed }) as ReactNode, hint: undefined as string | undefined },
    { id: "passive", rule: "Passive Perception", label: t("Passive Perception"), short: t("PP"), value: sheet.combat.passivePerception as ReactNode, hint: undefined as string | undefined },
    { id: "proficiency", rule: "Proficiency Bonus", label: t("Proficiency"), short: t("Prof."), value: fmtMod(sheet.header.proficiencyBonus) as ReactNode, hint: undefined as string | undefined },
    { id: "level", rule: "Level", label: t("Level"), short: t("Level"), value: sheet.header.level as ReactNode, hint: undefined as string | undefined },
  ];
  const tiles = useParts(
    c,
    "play.tiles",
    tileList.map((x) => ({ ...x })),
  );
  /** Settles the concentration save from a d20 (rolled here or typed in). */
  const settleConcentration = (d: number) => {
    const con = sheet.abilities.find((a) => a.ability === "con")!.save;
    const dc = c.play.concentrationCheck!;
    toast(t("Constitution save: {roll} + {bonus} = {total} against DC {dc}", { roll: d, bonus: con, total: d + con, dc }));
    onChange(resolveConcentration(c, d + con >= dc));
  };
  const settleDeathSave = (d: number) => {
    toast(
      d === 20
        ? t("Death save: natural 20! You get up with 1 hit point.")
        : d === 1
          ? t("Death save: natural 1. Two failures.")
          : d >= 10
            ? t("Death save: {n}, a success.", { n: d })
            : t("Death save: {n}, a failure.", { n: d }),
    );
    onChange(rollDeathSave(c, d, registry));
  };

  return (
    <section className="grid gap-px overflow-hidden rounded-lg border border-line bg-line @3xl:grid-cols-[1fr_1.15fr]">
      <div className="@container bg-surface p-4 max-sm:p-3">
        <p className="text-sm text-ink-soft">
          <Term rule="Hit Points">{t("Hit points")}</Term>
        </p>
        <p className="font-serif leading-none">
          <span className={cx("text-5xl font-bold max-sm:text-4xl md:text-6xl", hp.current === 0 ? "text-madder" : "text-ink")}>{hp.current}</span>
          <span className="ml-1 text-2xl text-ink-soft md:text-3xl">/ {hp.max}</span>
          {hp.temp > 0 && (
            <span className="ml-3 text-2xl text-moss">
              +{hp.temp}{" "}
              <Term rule="Temporary Hit Points" className="text-base">
                {t("temporary")}
              </Term>
            </span>
          )}
        </p>
        <HpYarn
          className="mt-3 max-w-md"
          current={hp.current}
          max={hp.max}
          // Damage goes through temporary hit points first, so with some the yarn only shows; the box says how much.
          onSet={hp.temp > 0 ? undefined : (to) => onChange(to < hp.current ? damage(c, hp.current - to, registry) : heal(c, to - hp.current, registry))}
        />
        {/* Phones: the amount and its buttons share the width, with short names (temporary hit points on any narrow panel); large text wraps onto a second row. */}
        <div className="mt-3 flex flex-wrap items-center gap-2 @max-[28rem]:gap-1.5 sm:@max-[28rem]:[&>button]:px-3 max-sm:mt-2 max-sm:[&>button]:flex-1 max-sm:[&>button]:px-2">
          <input
            aria-label={t("Amount")}
            type="number"
            min={0}
            placeholder="0"
            className={cx(inputClass, "w-24 text-lg @max-[28rem]:w-16 max-sm:w-14 max-sm:min-w-14 max-sm:flex-1 max-sm:px-2.5")}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <Button variant="quiet" className="px-2!" disabled={n < 2} aria-label={t("Half")} title={t("Half: resistance, or a save made")} onClick={() => setAmount(String(Math.floor(n / 2)))}>
            ½
          </Button>
          <Button
            variant="danger"
            disabled={!n}
            title={t("Damage uses up temporary hit points first.")}
            onClick={() => {
              onChange(damage(c, n, registry, { crit: hp.current === 0 && crit }));
              setAmount("");
              setCrit(false);
            }}
          >
            <span className="max-sm:hidden">{t("Take damage")}</span>
            <span className="sm:hidden">{t("Damage")}</span>
          </Button>
          {hp.current === 0 && (
            <label className="flex items-center gap-1.5 text-sm" title={t("A critical hit on someone who is down counts as two failed death saves.")}>
              <input type="checkbox" className="size-4" checked={crit} onChange={(e) => setCrit(e.target.checked)} />
              {t("Critical hit")}
            </label>
          )}
          <Button
            disabled={!n}
            onClick={() => {
              onChange(heal(c, n, registry));
              setAmount("");
            }}
          >
            {t("Heal")}
          </Button>
          <Button
            variant="quiet"
            disabled={!n}
            onClick={() => {
              onChange(setTempHp(c, n));
              setAmount("");
            }}
          >
            <span className="@max-[28rem]:hidden">{t("Set temporary")}</span>
            <span className="@min-[28rem]:hidden" title={t("Set temporary")}>
              {t("Temp")}
            </span>
          </Button>
          {hp.temp > 0 && (
            <Button variant="quiet" onClick={() => onChange(clearTempHp(c))}>
              {t("Remove temporary")}
            </Button>
          )}
        </div>
        {resists.length > 0 && (
          <p className="mt-2 flex items-center gap-1.5 text-sm text-ink-soft">
            <Shield aria-hidden className="size-4 shrink-0" />
            {t("Resists {types}", { types: list(resists.map((x) => t(x))) })}
          </p>
        )}
        {c.play.concentrationCheck && (
          <div className="mt-4 rounded-md border border-gold/60 bg-gold-wash/50 p-3">
            <p className="font-bold">{t("You were hit while concentrating. Make a Constitution saving throw, DC {dc}.", { dc: c.play.concentrationCheck })}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button variant="primary" onClick={() => settleConcentration(rollDie(20))}>
                {t("Roll the save")}
              </Button>
              <TypedRoll label={t("Your d20 for the Constitution save")} max={20} onUse={settleConcentration} />
              <Button onClick={() => onChange(resolveConcentration(c, true))}>{t("I kept it")}</Button>
              <Button variant="danger" onClick={() => onChange(resolveConcentration(c, false))}>
                {t("I lost it")}
              </Button>
            </div>
          </div>
        )}
        {hp.current === 0 && c.play.stable && (
          <div className="mt-4 rounded-md border border-moss/50 bg-moss/10 p-3">
            <p className="font-bold">{t("Stable. You're unconscious at 0 hit points and need no more death saves.")}</p>
            <p className="text-sm text-ink-soft">{t("You wake with 1 hit point after 1d4 hours, or as soon as someone heals you.")}</p>
            <div className="mt-2">
              <Button onClick={() => onChange(heal(c, 1, registry))}>{t("Wake up with 1 hit point")}</Button>
            </div>
          </div>
        )}
        {hp.current === 0 && !c.play.stable && (
          <div className="mt-4 rounded-md border border-madder/50 bg-madder-wash p-3">
            <p className="font-bold">{tr("You're down. Roll a {save} at the start of each of your turns.", { save: <Term rule="Death Saving Throw">{t("death saving throw")}</Term> })}</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Button variant="primary" onClick={() => settleDeathSave(rollDie(20))}>
                <Dices aria-hidden /> {t("Roll a death saving throw")}
              </Button>
              <TypedRoll label={t("Your d20 for the death save")} max={20} onUse={settleDeathSave} />
            </div>
            <div className="mt-2 flex flex-wrap gap-6">
              {(["success", "fail"] as const).map((k) => (
                <span key={k} className="flex items-center gap-2">
                  {k === "success" ? t("Successes") : t("Failures")}
                  <Pips
                    tone={k === "success" ? "moss" : "madder"}
                    max={3}
                    used={3 - c.play.deathSaves[k]}
                    label={k === "success" ? t("death save success") : t("death save failure")}
                    onSpend={() => onChange(setDeathSave(c, k, c.play.deathSaves[k] - 1))}
                    onRestore={() => onChange(setDeathSave(c, k, c.play.deathSaves[k] + 1))}
                  />
                </span>
              ))}
            </div>
            <p className="mt-2 text-xs text-ink-soft">{t("Three successes: stable. Three failures: dead. A hit is one failure, a critical hit two.")}</p>
          </div>
        )}
      </div>
      {/* Phones: every number in one row, with short labels; two rows when the text is large for the screen. */}
      <div
        className="grid grid-cols-3 gap-px bg-line max-sm:@min-[max(19rem,310px)]:grid-cols-[repeat(var(--tiles),minmax(0,1fr))]"
        style={{ "--tiles": Math.max(1, tiles.visible.length) } as CSSProperties}
      >
        {tiles.visible.map((tile) => (
          <div key={tile.id} className={cx("relative min-w-0 bg-surface px-3 max-sm:px-0.5 max-sm:py-1.5 max-sm:text-center sm:px-4", tiles.isCompact(tile.id) ? "py-1.5" : "py-2.5")}>
            {tile.id === "initiative" && (
              // Phones: the whole number rolls initiative.
              <button
                type="button"
                onClick={() => rollTest(t("Initiative"), sheet.combat.initiative, { about: { kind: "check", ability: "dex" } })}
                aria-label={t("Roll initiative")}
                className="absolute inset-0 sm:hidden"
              />
            )}
            {tile.id === "initiative" && (
              <button
                type="button"
                onClick={() => rollTest(t("Initiative"), sheet.combat.initiative, { about: { kind: "check", ability: "dex" } })}
                aria-label={t("Roll initiative")}
                title={t("Roll initiative")}
                className={cx(
                  "absolute right-3 grid place-items-center rounded-full border border-indigo/40 bg-indigo-wash/60 text-indigo hover:border-indigo hover:bg-indigo-wash max-sm:hidden",
                  tiles.isCompact(tile.id) ? "top-1.5 size-6" : "top-3 size-8",
                )}
              >
                <Dices className="size-4" />
              </button>
            )}
            <p
              className={cx(
                "font-serif font-bold whitespace-nowrap max-sm:text-[min(1.125rem,4.4vw)]",
                tiles.isCompact(tile.id) ? "text-xl" : "text-2xl",
                tile.id === "initiative" && "max-sm:text-indigo",
              )}
            >
              {tile.value}
            </p>
            <p className="text-xs text-ink-soft max-sm:truncate sm:text-sm">
              <span className="sm:hidden" title={tile.label}>
                {tile.short}
              </span>
              <Term rule={tile.rule} className="max-sm:hidden">
                {tile.label}
              </Term>
            </p>
            {tile.hint && !tiles.isCompact(tile.id) && <p className="text-xs break-words text-ink-soft max-sm:hidden">{tile.hint}</p>}
          </div>
        ))}
        <div className="col-span-full flex flex-wrap items-center gap-x-5 gap-y-2 bg-surface px-4 py-2.5 max-sm:px-3 max-sm:py-2">
          <label className="flex items-center gap-2">
            <input type="checkbox" className="size-4 [--check:var(--gold)]" checked={c.play.heroicInspiration} onChange={(e) => onChange(setPlay(c, { heroicInspiration: e.target.checked }))} />
            <Term rule="Heroic Inspiration">{t("Heroic Inspiration")}</Term>
          </label>
          {conc && (
            <span className="flex items-center gap-2 text-sm">
              <Term rule="Concentration">{t("Concentrating on")}</Term>
              <strong>{txName(conc)}</strong>
              <Button size="sm" variant="quiet" onClick={() => onChange(endConcentration(c))}>
                {t("End")}
              </Button>
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

// ---------- actions ----------

const TIMING_HINTS: Record<Timing, string> = {
  action: msg("One per turn."),
  bonus: msg("One per turn, only when something gives you one."),
  reaction: msg("One per round, in response to a trigger, even on others' turns."),
  other: msg("Special timing: read each one."),
  passive: "",
};
const TIMING_RULES: Record<Timing, string | undefined> = { action: "Action", bonus: "Bonus Action", reaction: "Reaction", other: undefined, passive: undefined };

/** The dice a feature adds (Sneak Attack): once as they are, and doubled for a critical hit. */
function FeatureDice({ name, dice }: { name: string; dice: string }) {
  return (
    <div className="mt-1 flex flex-wrap gap-1.5">
      <RollButton label={t("Roll {dice}", { dice })} onRoll={() => rollDice(name, dice)} />
      <RollButton label={t("Critical hit")} onRoll={() => rollDice(name, dice, true)} />
    </div>
  );
}

function OptionCard({ o, c, registry, onChange }: { o: TurnOption; c: Character; registry: ContentRegistry; onChange: (c: Character) => void }) {
  const kindLabel = { spell: t("Spell"), attack: t("Attack"), basic: t("Basic"), feature: t("Feature") }[o.kind];
  // Shown in the interface language when a translation exists; the option itself keeps the pack's words.
  const rule = o.kind === "basic" ? registry.get(o.key.slice("basic:".length)) : undefined;
  const shown = o.spell ? tx(o.spell.def) : rule ? tx(rule) : txPart(o.name, o.description);
  const [open, setOpen] = useState(false);
  const body = shown.description || o.description;
  const pinned = c.pins.includes(o.key);
  const pin = (
    <button
      type="button"
      aria-pressed={pinned}
      aria-label={pinned ? t("Unpin {name}", { name: shown.name }) : t("Pin {name}", { name: shown.name })}
      title={pinned ? t("Unpin from the top") : t("Pin to the top")}
      onClick={() => onChange(togglePin(c, o.key))}
      className="grid size-6 place-items-center rounded hover:bg-sunken"
    >
      <Star className={cx("size-4", pinned && "fill-gold text-gold")} />
    </button>
  );
  const meta = [o.source, o.facts].filter(Boolean).join(", ");
  // Rolls and uses: on the card, and again in the pop-up so it can be used from there.
  const controls = (
    <>
      {o.attack && (
        <div className="mt-1 flex flex-wrap gap-1.5">
          <RollButton
            label={t("Attack {bonus}", { bonus: fmtMod(o.attack.bonus) })}
            onRoll={() => {
              const f = parseDice(o.attack!.damage);
              rollTest(t("{name}: attack", { name: o.name }), o.attack!.bonus, {
                about: { kind: "attack" },
                critFrom: o.attack!.critFrom,
                ...(f ? { critDamage: { label: t("{name}: critical damage", { name: o.name }), formula: f } } : {}),
              });
            }}
          />
          {parseDice(o.attack.damage) && (
            <RollButton label={t("Damage {dice}", { dice: o.attack.damage.split(" ")[0] })} onRoll={() => rollDice(t("{name}: damage", { name: o.name }), o.attack!.damage)} />
          )}
          {o.ammo?.map((a) => (
            <Button key={a.entryId} size="sm" className="h-7" onClick={() => onChange(consumeItem(c, a.entryId, registry))}>
              {a.name} <strong>{a.left}</strong> <span aria-hidden>−1</span>
              <span className="sr-only">{t("use one")}</span>
            </Button>
          ))}
          {o.ammo?.length === 0 && <span className="self-center text-xs text-madder">{t("No ammunition left")}</span>}
        </div>
      )}
      {o.dice && <FeatureDice name={shown.name} dice={o.dice} />}
      {o.spell && (
        <div className="mt-1.5">
          <SpellControls sp={o.spell} c={c} registry={registry} onChange={onChange} />
        </div>
      )}
      {o.resource && (
        <div className="mt-1">
          <Uses r={o.resource} c={c} registry={registry} onChange={onChange} />
        </div>
      )}
      {o.regain && <RegainWithSlot r={o.regain} c={c} registry={registry} onChange={onChange} />}
      {o.recover && <RecoverSlots r={o.recover} c={c} registry={registry} onChange={onChange} />}
    </>
  );
  return (
    <li className="py-2">
      <div className="flex items-baseline justify-between gap-2">
        <button
          type="button"
          onClick={() => body && setOpen(true)}
          aria-haspopup={body ? "dialog" : undefined}
          title={body ? t("Show the full description") : undefined}
          className={cx("text-left font-serif text-[1.05rem] font-bold", body && "cursor-pointer underline decoration-line-strong decoration-dotted underline-offset-4 hover:text-indigo")}
        >
          {shown.name}
        </button>
        <span className="flex shrink-0 items-center gap-1 text-xs text-ink-soft">
          {kindLabel}
          {pin}
        </span>
      </div>
      <p className="text-xs text-ink-soft">{meta}</p>
      {controls}
      {body && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
            <div className="flex items-start justify-between gap-3 pr-8">
              <div className="min-w-0">
                <DialogTitle className="font-serif text-2xl font-bold">{shown.name}</DialogTitle>
                <DialogDescription className="text-sm text-ink-soft">{[kindLabel, meta].filter(Boolean).join(", ")}</DialogDescription>
              </div>
              {pin}
            </div>
            {controls}
            <RulesText className="mt-2">{body}</RulesText>
          </DialogContent>
        </Dialog>
      )}
    </li>
  );
}

/**
 * Spend a spell slot to get a use of a counter back (Font of Inspiration): pick which slot level pays. The slots
 * always show, with how many are left; while the counter is full they wait, greyed out.
 */
function RegainWithSlot({ r, c, registry, onChange }: { r: ResourceState; c: Character; registry: ContentRegistry; onChange: (c: Character) => void }) {
  const { slots } = spellSlots(c, registry);
  const levels = slots.flatMap((max, i) => (max > 0 ? [{ level: i + 1, left: max - (c.play.slotsUsed[i] ?? 0) }] : []));
  const full = r.used === 0;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm">
      <span className="text-ink-soft">{t("{name}: {left} of {max} left. Expend a slot to get one back:", { name: r.name, left: r.max - r.used, max: r.max })}</span>
      {levels.length === 0 ? (
        <span className="text-xs text-ink-soft">{t("No spell slots.")}</span>
      ) : (
        levels.map(({ level, left }) => (
          <Button
            key={level}
            size="sm"
            disabled={full || left === 0}
            title={full ? t("{name} is full: nothing to get back.", { name: r.name }) : left === 0 ? t("No level {n} slots left.", { n: level }) : undefined}
            onClick={() => onChange(regainWithSlot(c, level, r.id, registry))}
          >
            {t("Level {n}", { n: level })} <span className="text-xs opacity-70">({left})</span>
          </Button>
        ))
      )}
      {full && levels.length > 0 && <span className="text-xs text-ink-soft">{t("Full: nothing to get back.")}</span>}
    </div>
  );
}

/** Spell slots a feature gives back (Arcane Recovery): the player picks which, up to its limit, or all it can for pact slots. */
function RecoverSlots({ r, c, registry, onChange }: { r: SlotRecovery; c: Character; registry: ContentRegistry; onChange: (c: Character) => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  if (!r.ready) return null;
  if (r.kind === "pact") {
    const n = Math.min(r.amount, c.play.pactSlotsUsed);
    return n > 0 ? (
      <Button size="sm" className="mt-1" onClick={() => onChange(recoverPact(c, r, registry))}>
        {tn(n, "Recover {n} pact slot", "Recover {n} pact slots")}
      </Button>
    ) : null;
  }
  // One for each expended slot it could give back: "2:0" is the first of level 2.
  const free = recoverable(c, r, registry).flatMap((n, i) => Array.from({ length: n }, (_, k) => `${i + 1}:${k}`));
  if (!free.length) return null;
  const levelOf = (id: string) => Number(id.split(":")[0]);
  const chosen = picked.filter((id) => free.includes(id));
  const used = chosen.reduce((n, id) => n + levelOf(id), 0);
  return (
    <div role="group" aria-label={t("{name}: spell slots to recover", { name: r.name })} className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm">
      <Count have={used} of={r.amount} noun={t("slot levels")} />
      {free.map((id) => {
        const on = chosen.includes(id);
        return (
          <Chip key={id} on={on} className="h-7" disabled={!on && used + levelOf(id) > r.amount} onClick={() => setPicked(on ? chosen.filter((x) => x !== id) : [...chosen, id])}>
            {t("Level {n}", { n: levelOf(id) })}
          </Chip>
        );
      })}
      <Button
        size="sm"
        disabled={!chosen.length}
        onClick={() => {
          onChange(recoverSlots(c, r, chosen.map(levelOf), registry));
          setPicked([]);
        }}
      >
        {t("Recover")}
      </Button>
    </div>
  );
}

/** What the player pinned: a short strip under the numbers, so the few things they use most are one tap away. */
function PinnedBar({ c, registry, onChange }: TabProps) {
  const options = turnOptions(c, registry).filter((o) => c.pins.includes(o.key));
  if (options.length === 0) return null;
  return (
    <section className="rounded-lg border border-line bg-surface" aria-label={t("Pinned")}>
      <h3 className="flex items-center gap-1.5 border-b border-line px-4 py-2 font-serif text-lg font-bold">
        <Star aria-hidden className="size-4 fill-gold text-gold" /> {t("Pinned")}
      </h3>
      <ul className="divide-y divide-line px-4">
        {options.map((o) => (
          <OptionCard key={o.key} o={o} c={c} registry={registry} onChange={onChange} />
        ))}
      </ul>
    </section>
  );
}

const ACTIONS_PER_PAGE = 5;

/** Top edge of each turn column: actions in indigo, bonus actions in gold, reactions in madder. */
const TIMING_EDGE: Partial<Record<Timing, string>> = { action: "border-t-indigo", bonus: "border-t-gold-fill", reaction: "border-t-madder" };

function ActionsTab({ c, registry, onChange }: TabProps) {
  const [showBasic, setShowBasic] = useState(false);
  const [pageOf, setPageOf] = useState<Partial<Record<Timing, number>>>({});
  const [basicPageOf, setBasicPageOf] = useState<Partial<Record<Timing, number>>>({});
  const [showSpells, setShowSpells] = useState(false);
  const all = turnOptions(c, registry).filter((o) => o.timing !== "passive" && (showSpells || o.kind !== "spell"));
  const mine = all.filter((o) => o.kind !== "basic");
  const basic = all.filter((o) => o.kind === "basic");
  const column = (tm: Timing) => {
    const list = mine.filter((o) => o.timing === tm);
    const pages = Math.max(1, Math.ceil(list.length / ACTIONS_PER_PAGE));
    const page = Math.min(pageOf[tm] ?? 0, pages - 1);
    const basicList = basic.filter((o) => o.timing === tm);
    const basicPages = Math.max(1, Math.ceil(basicList.length / ACTIONS_PER_PAGE));
    const basicPage = Math.min(basicPageOf[tm] ?? 0, basicPages - 1);
    return (
      // Each kind of turn has its own coloured edge, so the three columns read apart at a glance.
      <section key={tm} className={cx("flex min-w-0 flex-col rounded-lg border border-t-[3px] border-line bg-surface", TIMING_EDGE[tm])}>
        <header className="border-b border-line px-4 py-2.5">
          <h3 className="font-serif text-xl font-bold">{TIMING_RULES[tm] ? <Term rule={TIMING_RULES[tm]}>{t(TIMING_LABELS[tm])}</Term> : t(TIMING_LABELS[tm])}</h3>
          <p className="text-xs text-ink-soft">{TIMING_HINTS[tm] && t(TIMING_HINTS[tm])}</p>
        </header>
        <ul className="divide-y divide-line px-4">
          {list.slice(page * ACTIONS_PER_PAGE, (page + 1) * ACTIONS_PER_PAGE).map((o) => (
            <OptionCard key={o.key} o={o} c={c} registry={registry} onChange={onChange} />
          ))}
          {list.length === 0 && <li className="py-3 text-sm text-ink-soft">{t("Nothing of your own yet.")}</li>}
        </ul>
        <Pager page={page} pages={pages} onPage={(n) => setPageOf((p) => ({ ...p, [tm]: n }))} />
        {showBasic && basic.some((o) => o.timing === tm) && (
          <div className="mt-auto border-t border-dashed border-line px-4 pt-2 pb-1">
            <p className="text-xs font-bold text-ink-soft">{t("Everyone can")}</p>
            <ul className="divide-y divide-line">
              {basicList.slice(basicPage * ACTIONS_PER_PAGE, (basicPage + 1) * ACTIONS_PER_PAGE).map((o) => (
                <OptionCard key={o.key} o={o} c={c} registry={registry} onChange={onChange} />
              ))}
            </ul>
            <Pager page={basicPage} pages={basicPages} onPage={(n) => setBasicPageOf((p) => ({ ...p, [tm]: n }))} />
          </div>
        )}
      </section>
    );
  };
  const others = mine.filter((o) => o.timing === "other");
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <p className="text-ink-soft">{t("What you can do on your turn, sorted by when you can do it.")}</p>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4" checked={showBasic} onChange={(e) => setShowBasic(e.target.checked)} />
          {t("Show the basic actions everyone has")}
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4" checked={showSpells} onChange={(e) => setShowSpells(e.target.checked)} />
          {t("Also list spells here")}
        </label>
      </div>
      <div className="grid items-start gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">{(["action", "bonus", "reaction"] as Timing[]).map(column)}</div>
      {(others.length > 0 || (showBasic && basic.some((o) => o.timing === "other"))) && column("other")}
    </div>
  );
}

// ---------- spells ----------

function SpellsTab({ c, registry, onChange, spells }: TabProps & { spells: PlaySpell[] }) {
  const { slots, pact } = spellSlots(c, registry);
  const sources = castingSources(c, registry);
  const levels = [...new Set(spells.map((s) => s.def.level))].sort((a, b) => a - b);
  const slotLeft = (lvl: number) => (slots[lvl - 1] ?? 0) - Math.min(slots[lvl - 1] ?? 0, c.play.slotsUsed[lvl - 1] ?? 0);

  /** The spell whose full description is open in the pop-up. */
  const [detail, setDetail] = useState<string | null>(null);
  const open = spells.find((x) => x.ref === detail);

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
        <section className="rounded-lg border border-line bg-surface p-4">
          <h3 className="font-serif text-xl font-bold">{t("Spellcasting")}</h3>
          {sources.length === 0 && <p className="text-sm text-ink-soft">{t("Your spells come from features, not a spellcasting class.")}</p>}
          <ul className="mt-2 flex flex-col gap-2">
            {sources.map((s) => (
              <li key={s.ref} className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <strong>{s.name}</strong>
                <span className="text-sm">
                  <Term rule="Difficulty Class">{t("Save DC")}</Term> <strong>{s.saveDc}</strong>
                </span>
                <span className="text-sm">
                  <Term rule="Spell Attack">{t("Spell attack")}</Term> <strong>{fmtMod(s.attackBonus)}</strong>
                </span>
                <span className="text-sm text-ink-soft">{s.ability.toUpperCase()}</span>
              </li>
            ))}
          </ul>
        </section>
        {(slots.length > 0 || pact) && (
          <section className="rounded-lg border border-line bg-surface p-4">
            <h3 className="font-serif text-xl font-bold">{t("Spell slots")}</h3>
            <p className="text-xs text-ink-soft">{t("Casting spends one. Tap a circle to fix a mistake.")}</p>
            {/* As many columns as fit with a level's four slots side by side. */}
            <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(min(12.5rem,100%),1fr))] gap-1.5">
              {slots.map((max, i) => (
                <div key={i} className="flex items-center gap-3">
                  <span className="w-20 text-sm text-ink-soft">{spellLevelName(i + 1)}</span>
                  <Pips
                    max={max}
                    used={Math.min(max, c.play.slotsUsed[i] ?? 0)}
                    label={t("level {n} slot", { n: i + 1 })}
                    onSpend={() => onChange(toggleSlot(c, i + 1, true, registry))}
                    onRestore={() => onChange(toggleSlot(c, i + 1, false, registry))}
                  />
                </div>
              ))}
              {pact && (
                <div className="flex items-center gap-3">
                  <span className="w-20 text-sm text-ink-soft">{t("Pact ({level})", { level: spellLevelName(pact.level) })}</span>
                  <Pips
                    tone="gold"
                    max={pact.count}
                    used={c.play.pactSlotsUsed}
                    label={t("pact slot")}
                    onSpend={() => onChange(togglePactSlot(c, true, registry))}
                    onRestore={() => onChange(togglePactSlot(c, false, registry))}
                  />
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      {levels.map((lvl) => (
        <section key={lvl}>
          <h3 className="mb-2 flex items-baseline gap-3 border-b border-line pb-1 font-serif text-xl font-bold">
            {lvl === 0 ? <Term rule="Cantrip">{t("Cantrips")}</Term> : spellLevelName(lvl)}
            {lvl > 0 && <span className="text-sm font-normal text-ink-soft">{tn(slotLeft(lvl), "{n} slot of this level left", "{n} slots of this level left")}</span>}
          </h3>
          <ul className="grid gap-3 @xl:grid-cols-2 @5xl:grid-cols-3">
            {spells
              .filter((s) => s.def.level === lvl)
              .map((sp) => {
                const d = tx(sp.def);
                return (
                  <li key={sp.ref} className={cx("flex flex-col rounded-lg border bg-surface p-3", c.play.concentration === sp.ref ? "border-indigo ring-1 ring-indigo" : "border-line")}>
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        title={t("Show the full description")}
                        onClick={() => setDetail(sp.ref)}
                        className="text-left font-serif text-lg font-bold underline decoration-line-strong decoration-dotted underline-offset-4 hover:text-indigo"
                      >
                        {d.name}
                      </button>
                      <span className="text-sm text-ink-soft">{t(d.school)}</span>
                      {d.concentration && (
                        <Badge tone="official">
                          <Term rule="Concentration">{t("Concentration")}</Term>
                        </Badge>
                      )}
                      {d.ritual && (
                        <Badge>
                          <Term rule="Ritual">{t("Ritual")}</Term>
                        </Badge>
                      )}
                      <button
                        type="button"
                        aria-pressed={c.pins.includes(`spell:${sp.ref}`)}
                        aria-label={c.pins.includes(`spell:${sp.ref}`) ? t("Unpin {name}", { name: d.name }) : t("Pin {name}", { name: d.name })}
                        title={c.pins.includes(`spell:${sp.ref}`) ? t("Unpin from the top") : t("Pin to the top")}
                        onClick={() => onChange(togglePin(c, `spell:${sp.ref}`))}
                        className="ml-auto grid size-7 place-items-center rounded hover:bg-sunken"
                      >
                        <Star className={cx("size-4", c.pins.includes(`spell:${sp.ref}`) && "fill-gold text-gold")} />
                      </button>
                    </div>
                    {/* The short version; the full text opens in a pop-up from the spell's name. */}
                    <p className="mt-1 text-sm text-ink-soft">{[d.castingTime, d.range, d.duration].filter(Boolean).join(", ")}</p>
                    <div className="mt-auto pt-2.5">
                      <SpellControls sp={sp} c={c} registry={registry} onChange={onChange} />
                    </div>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
      {open &&
        (() => {
          const sp = open;
          const d = tx(sp.def);
          return (
            <Dialog open onOpenChange={(o) => !o && setDetail(null)}>
              <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
                <DialogTitle className="font-serif text-2xl font-bold">{d.name}</DialogTitle>
                <DialogDescription className="text-sm text-ink-soft">{[d.level === 0 ? t("Cantrip") : spellLevelName(d.level), t(d.school)].join(", ")}</DialogDescription>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
                  {(
                    [
                      [t("Casting time"), d.castingTime],
                      [t("Range"), d.range],
                      [t("Duration"), d.duration],
                      [t("Components"), d.components.join(", ")],
                    ] as [string, string | undefined][]
                  ).map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-xs text-ink-soft">{k}</dt>
                      <dd>{v || "—"}</dd>
                    </div>
                  ))}
                </dl>
                {d.material && <p className="mt-1 text-xs text-ink-soft">{t("Material: {value}", { value: d.material })}</p>}
                <p className="mt-2 text-sm text-ink-soft">
                  {sp.how === "cantrip" ? t("Cantrip") : sp.how === "prepared" ? t("Prepared") : sp.how === "always" ? t("Always prepared") : t("Chosen")}, {sp.source}
                  {sp.saveDc !== undefined && `, ${t("DC {dc}, attack {bonus}", { dc: sp.saveDc, bonus: fmtMod(sp.attackBonus ?? 0) })}`}
                </p>
                <SpellControls sp={sp} c={c} registry={registry} onChange={onChange} />
                <RulesText className="mt-2">{d.description}</RulesText>
                {d.higherLevel && (
                  <p className="mt-2 text-sm">
                    <strong>{t("At higher levels.")}</strong> <span className="text-ink-soft">{d.higherLevel}</span>
                  </p>
                )}
              </DialogContent>
            </Dialog>
          );
        })()}
    </div>
  );
}

// ---------- features ----------

function FeaturesTab({ c, registry, onChange }: TabProps) {
  const sheet = deriveSheet(c, registry);
  const res = resources(c, registry);
  const opts = turnOptions(c, registry).filter((o) => o.kind === "feature");
  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-ink-soft">{t("Everything your class, species, background and feats give you.")}</p>
      {/* Wide screens: the groups flow in two columns instead of one long list. */}
      <div className="gap-x-5 xl:columns-2 [&>*]:mb-5 [&>*]:break-inside-avoid">
        {sheet.features.map((g) => (
          <section key={g.id} className="rounded-lg border border-line bg-surface">
            <h3 className="border-b border-line px-4 py-2.5 font-serif text-xl font-bold">{g.title}</h3>
            <ul className="divide-y divide-line px-4">
              {g.items.map((f, i) => {
                const timing = timingOfText(f.description);
                const shown = txPart(f.name, f.description);
                const r = opts.find((o) => o.name === f.name && o.source === f.source)?.resource;
                return (
                  <li key={`${f.name}-${i}`} className="py-3">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span className="font-serif text-[1.05rem] font-bold">{shown.name}</span>
                      {timing !== "passive" && <Badge tone="official">{{ action: t("Action"), bonus: t("Bonus action"), reaction: t("Reaction"), other: t("Other timing") }[timing]}</Badge>}
                      <span className="text-xs text-ink-soft">{f.source}</span>
                    </div>
                    {f.description && <Clamp className="mt-1" text={shown.description} lines={2} />}
                    {f.dice && <FeatureDice name={shown.name} dice={f.dice} />}
                    {r && (
                      <div className="mt-1.5">
                        <Uses r={r} c={c} registry={registry} onChange={onChange} />
                      </div>
                    )}
                  </li>
                );
              })}
              {g.later?.map((x) => (
                <li key={`later-${x.name}`} className="flex flex-wrap items-baseline gap-x-2 py-3 text-ink-soft" title={t("Not yet: it unlocks at level {n}.", { n: x.level })}>
                  <Lock aria-hidden className="size-3.5 self-center" />
                  <span className="font-medium">{x.name}</span>
                  <span className="text-sm">{t("From level {n}", { n: x.level })}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {res.filter((r) => !opts.some((o) => o.resource?.id === r.id)).length > 0 && (
          <section className="rounded-lg border border-line bg-surface p-4">
            <h3 className="font-serif text-xl font-bold">{t("Other limited uses")}</h3>
            <ul className="mt-2 flex flex-col gap-2">
              {res
                .filter((r) => !opts.some((o) => o.resource?.id === r.id))
                .map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3">
                    <span className="min-w-[10rem] font-medium">{r.name}</span>
                    <Uses r={r} c={c} registry={registry} onChange={onChange} />
                  </li>
                ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

// ---------- equipment ----------

/** A small on/off button on an item: worn or held, attuned. */
function Tick({ icon: Icon, on, label, onClick }: { icon: LucideIcon; on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cx(
        "grid size-7 shrink-0 place-items-center rounded-full border max-md:size-8",
        on ? "border-indigo bg-indigo text-on-indigo" : "border-line text-ink-soft hover:border-indigo hover:text-indigo",
      )}
    >
      <Icon aria-hidden className="size-4" />
    </button>
  );
}

function EquipmentTab({ c, registry, onChange, campaign }: TabProps & Pick<Props, "campaign">) {
  const sheet = deriveSheet(c, registry);
  const arrived = useArrived(c.id);
  // The rows light up a few times; after that they're simply part of the inventory.
  useEffect(() => {
    if (!arrived.size) return;
    const id = window.setTimeout(() => clearArrived(c.id), 5000);
    return () => window.clearTimeout(id);
  }, [arrived, c.id]);
  const res = resources(c, registry);
  const setItems = (inventory: Character["inventory"]) => onChange({ ...c, inventory, updatedAt: new Date().toISOString() });
  const update = (id: string, patch: Partial<Character["inventory"][number]>) => setItems(c.inventory.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  const add = (
    <LookupButton
      registry={registry}
      kinds={["item"]}
      label={t("Add an item")}
      actionsFor={(e) => [
        {
          label: t("Add"),
          run: () => {
            setItems([...c.inventory, { id: crypto.randomUUID(), ref: e.ref, name: "", quantity: 1, equipped: false, attuned: false, notes: "", modifiers: [] }]);
            toast.success(t("{name} is in your equipment.", { name: txName(e) }));
          },
        },
      ]}
    />
  );
  if (c.inventory.length === 0)
    return (
      <div className="flex flex-col gap-4">
        <CoinPurse character={c} onChange={onChange} />
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-line p-5 text-ink-soft">
          {t("You're not carrying anything yet.")} {add}
        </div>
      </div>
    );
  return (
    <div className="grid gap-4 @3xl:grid-cols-[1.4fr_1fr] @3xl:items-start">
      <div className="@3xl:col-span-2">
        <CoinPurse character={c} onChange={onChange} />
      </div>
      <section className="rounded-lg border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-xl font-bold">{t("What you carry")}</h3>
          {add}
        </div>
        <ul className="mt-1 divide-y divide-line">
          {c.inventory.map((e) => {
            const { def: packDef, name: packName, active } = inventoryItem(e, registry);
            // Display in the interface language; a name the player typed stays as typed.
            const def = packDef && tx(packDef);
            const name = !e.name && def ? def.name : packName;
            const charges = res.find((r) => r.id.startsWith(`${itemSource(e.id)}#`));
            const attunes = e.attuned || (!!def && def.attunement !== false);
            // Rope and rations are only carried: nothing to wear or hold.
            const wears = e.equipped || !def || (!def.consumable && (!!def.weapon || !!def.armor || def.magic || def.modifiers.length > 0));
            return (
              <li key={e.id} className={cx("flex flex-col gap-1 py-1.5", arrived.has(e.id) && "arrived -mx-2 px-2")}>
                <div className="flex items-start gap-2">
                  <Disclosure
                    className="min-w-0 flex-1"
                    summary={
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className={cx("font-medium", active && "text-indigo")}>
                          {e.quantity > 1 ? `${e.quantity} × ` : ""}
                          {name}
                        </span>
                        <span className="text-xs text-ink-soft">{def ? t(def.itemType) : t("your own item")}</span>
                      </span>
                    }
                  >
                    <RulesText className="text-sm">
                      {[
                        def?.damage && t("Damage: {value}", { value: def.damage }),
                        def?.armorClass && t("Armor Class: {value}", { value: def.armorClass }),
                        def?.properties.length && t("Properties: {value}", { value: def.properties.join(", ") }),
                        def?.description,
                        e.notes,
                      ]
                        .filter(Boolean)
                        .join("\n") || t("No description.")}
                    </RulesText>
                  </Disclosure>
                  {wears && (
                    <Tick icon={Swords} on={e.equipped} label={e.equipped ? t("Put {name} away", { name }) : t("Equip {name}", { name })} onClick={() => update(e.id, { equipped: !e.equipped })} />
                  )}
                  {attunes && (
                    <Tick
                      icon={Sparkles}
                      on={e.attuned}
                      label={e.attuned ? t("End attunement to {name}", { name }) : t("Attune to {name}", { name })}
                      onClick={() => update(e.id, { attuned: !e.attuned })}
                    />
                  )}
                  <ItemActions c={c} e={e} registry={registry} campaign={campaign} onChange={onChange} />
                </div>
                {charges && (
                  <span className="pl-5">
                    <Uses r={charges} c={c} registry={registry} onChange={onChange} />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      <section className="rounded-lg border border-line bg-surface p-4">
        <h3 className="font-serif text-xl font-bold">{t("Attacks")}</h3>
        <ul className="mt-1 divide-y divide-line">
          {sheet.attacks.map((a) => (
            <li key={a.id} className="flex flex-wrap items-baseline gap-x-3 py-1.5">
              <strong className="flex-1">{a.name}</strong>
              <span>{t("{bonus} to hit", { bonus: fmtMod(a.attackBonus) })}</span>
              <span className="text-ink-soft">{a.damage}</span>
              {a.notes.length > 0 && <span className="w-full text-xs text-ink-soft">{a.notes.join(", ")}</span>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

// ---------- what's active ----------

const EFFECT_TARGETS: { value: string; label: string }[] = [
  { value: "ac", label: msg("Armor Class") },
  { value: "speed", label: msg("Speed") },
  { value: "initiative", label: msg("Initiative") },
  { value: "attack", label: msg("Attack rolls") },
  { value: "damage", label: msg("Damage rolls") },
  { value: "save", label: msg("Saving throws") },
  { value: "skill", label: msg("Skill checks") },
  { value: "hp", label: msg("Maximum hit points") },
];

/** Optional turn timer: a countdown the player starts at the beginning of a turn. Nothing is saved. */
function TurnTimer() {
  const [length, setLength] = useState(() => {
    try {
      return Math.max(5, Number(localStorage.getItem("weaver.turnTimer")) || 60);
    } catch {
      return 60;
    }
  });
  const [left, setLeft] = useState(length);
  const [running, setRunning] = useState(false);
  const [sound, setSound] = useState(false);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setLeft((v) => Math.max(0, v - 1)), 1000);
    return () => window.clearInterval(id);
  }, [running]);
  useEffect(() => {
    if (running && left === 0) {
      setRunning(false);
      if (sound) {
        try {
          const ctx = new AudioContext();
          const osc = ctx.createOscillator();
          osc.connect(ctx.destination);
          osc.frequency.value = 660;
          osc.start();
          osc.stop(ctx.currentTime + 0.4);
        } catch {
          /* no audio available */
        }
      }
    }
  }, [left, running, sound]);
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span role="timer" aria-live="off" className={cx("font-mono text-3xl font-bold tabular-nums", left === 0 ? "text-madder" : left <= 10 ? "text-gold" : "text-ink")}>
        {mm}:{ss}
      </span>
      <Button variant={running ? "secondary" : "primary"} onClick={() => (left === 0 ? (setLeft(length), setRunning(true)) : setRunning(!running))}>
        {running ? t("Pause") : left === 0 || left === length ? t("Start turn") : t("Resume")}
      </Button>
      <Button
        variant="quiet"
        onClick={() => {
          setRunning(false);
          setLeft(length);
        }}
      >
        {t("Reset")}
      </Button>
      <label className="flex items-center gap-1.5 text-sm">
        {t("Seconds per turn")}
        <input
          type="number"
          min={5}
          max={3600}
          className={cx(inputClass, "w-20")}
          value={length}
          onChange={(e) => {
            const v = Math.max(5, Math.min(3600, Number(e.target.value) || 60));
            setLength(v);
            if (!running) setLeft(v);
            try {
              localStorage.setItem("weaver.turnTimer", String(v));
            } catch {
              /* private mode */
            }
          }}
        />
      </label>
      <label className="flex items-center gap-1.5 text-sm">
        <input type="checkbox" className="size-4" checked={sound} onChange={(e) => setSound(e.target.checked)} />
        {t("Sound when time is up")}
      </label>
    </div>
  );
}

/** Rounds and durations: count combat rounds, let timed effects run out by themselves, optional turn timer. */
function RoundTracker({ c, onChange }: { c: Character; onChange: (c: Character) => void }) {
  const [timer, setTimer] = useState(false);
  const running = c.play.round > 0;
  return (
    <section className="rounded-lg border border-line bg-surface p-4">
      <h3 className="font-serif text-xl font-bold">{t("Rounds and time")}</h3>
      <p className="text-sm text-ink-soft">{t("Optional. Count combat rounds (6 seconds each) so spells and effects with a duration end by themselves.")}</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {running ? (
          <>
            <span className="font-serif text-3xl font-bold">{t("Round {n}", { n: c.play.round })}</span>
            <Button
              variant="primary"
              onClick={() => {
                const r = nextRound(c);
                onChange(r.character);
                if (r.ended.length) toast(t("Ended: {names}", { names: r.ended.join(", ") }));
              }}
            >
              {t("Next round")}
            </Button>
            <Button variant="quiet" onClick={() => onChange(stopRounds(c))}>
              {t("End the fight")}
            </Button>
          </>
        ) : (
          <Button onClick={() => onChange(startRounds(c))}>{t("Start counting rounds")}</Button>
        )}
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" className="size-4" checked={c.play.trackDurations} onChange={(e) => onChange(setPlay(c, { trackDurations: e.target.checked }))} />
          {t("Time the spells I cast")}
        </label>
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" className="size-4" checked={timer} onChange={(e) => setTimer(e.target.checked)} />
          {t("Show a turn timer")}
        </label>
      </div>
      {timer && (
        <div className="mt-3 border-t border-line pt-3">
          <TurnTimer />
        </div>
      )}
    </section>
  );
}

/** Switches for features like Rage, temporary effects you add, and everything else that's on right now. */
function ActiveTab({ c, registry, onChange }: TabProps) {
  const groups = activeEffects(c, registry);
  const switches = toggleFeatures(c, registry);
  const [name, setName] = useState("");
  const [target, setTarget] = useState("none");
  const [value, setValue] = useState("");
  const [about, setAbout] = useState("");
  const [rounds, setRounds] = useState("");
  const add = () => {
    const n = parseInt(value, 10);
    const modifiers = target !== "none" && Number.isFinite(n) ? [{ target: target as never, value: n, note: name.trim() }] : [];
    const r = parseInt(rounds, 10);
    onChange(addEffect(c, name, modifiers, about, r > 0 ? r : undefined));
    setRounds("");
    setName("");
    setAbout("");
    setValue("");
    setTarget("none");
  };
  return (
    <div className="flex flex-col gap-4">
      <RoundTracker c={c} onChange={onChange} />
      <div className="grid items-start gap-4 @3xl:grid-cols-2">
        <section className="rounded-lg border border-line bg-surface">
          <h3 className="border-b border-line px-4 py-2.5 font-serif text-xl font-bold">{t("Switches")}</h3>
          <ul className="divide-y divide-line px-4">
            {switches.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-2">
                <label htmlFor={`sw-${s.id}`} className="min-w-0 flex-1 cursor-pointer">
                  <span className="font-medium">{s.name}</span> <span className="text-sm text-ink-soft">{s.source}</span>
                </label>
                <Switch id={`sw-${s.id}`} checked={s.on} onCheckedChange={(on) => onChange(setToggle(c, s.id, on))} />
              </li>
            ))}
            {switches.length === 0 && <li className="py-3 text-sm text-ink-soft">{t("Nothing to switch on yet. Features like Rage appear here.")}</li>}
          </ul>
        </section>
        <section className="rounded-lg border border-line bg-surface">
          <h3 className="border-b border-line px-4 py-2.5 font-serif text-xl font-bold">{t("Effects on you")}</h3>
          <ul className="divide-y divide-line px-4">
            {c.play.effects.map((e) => (
              <li key={e.id} className="py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    {e.name}
                    {e.rounds !== undefined && <span className="ml-2 text-sm font-normal text-gold">{t("{time} left", { time: lengthText(e.rounds) })}</span>}
                  </span>
                  <Button size="sm" variant="quiet" onClick={() => onChange(removeEffect(c, e.id))}>
                    {t("End")}
                  </Button>
                </div>
                {e.modifiers.length > 0 && <p className="text-sm font-medium text-indigo">{e.modifiers.map((m) => describeModifier(m)).join(", ")}</p>}
                {e.description && <RulesText className="text-sm text-ink-soft">{e.description}</RulesText>}
              </li>
            ))}
            {c.play.effects.length === 0 && <li className="py-3 text-sm text-ink-soft">{t("A spell, potion or ally's blessing that's on you now: add it here and end it when it's over.")}</li>}
          </ul>
          <div className="flex flex-wrap items-end gap-2 border-t border-line p-3">
            <input aria-label={t("Effect name")} placeholder={t("Haste, Bless…")} className={cx(inputClass, "min-w-[8rem] flex-1")} value={name} onChange={(e) => setName(e.target.value)} />
            <SelectBox
              size="sm"
              className="w-auto"
              aria-label={t("What it changes")}
              value={target}
              onValueChange={setTarget}
              options={[{ value: "none", label: t("Just a note") }, ...EFFECT_TARGETS.map((x) => ({ value: x.value, label: t(x.label) }))]}
            />
            <input
              aria-label={t("Rounds")}
              type="number"
              min={1}
              placeholder={t("Rounds")}
              title={t("How many rounds it lasts. Leave empty to end it yourself.")}
              className={cx(inputClass, "w-24")}
              value={rounds}
              onChange={(e) => setRounds(e.target.value)}
            />
            {target !== "none" && <input aria-label={t("Bonus")} type="number" placeholder="+2" className={cx(inputClass, "w-20")} value={value} onChange={(e) => setValue(e.target.value)} />}
            <Button variant="primary" disabled={!name.trim()} onClick={add}>
              {t("Add effect")}
            </Button>
            <MentionArea
              aria-label={t("What it does")}
              rows={2}
              placeholder={t("What it does: duration, advantage on…, resistance to…")}
              wrapperClassName="basis-full"
              className={cx(inputClass, "font-serif")}
              value={about}
              onChange={(e) => setAbout(e.target.value)}
            />
          </div>
        </section>
      </div>
      {groups.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line p-6 text-ink-soft">{t("Nothing is active right now: no concentration, conditions, worn gear or spent uses.")}</p>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {groups.map((g) => (
            <section key={g.id} className="rounded-lg border border-line bg-surface">
              <h3 className="border-b border-line px-4 py-2.5 font-serif text-xl font-bold">{g.title}</h3>
              <ul className="divide-y divide-line px-4">
                {g.items.map((it, i) => (
                  <li key={`${it.name}-${i}`} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
                    <span className="font-medium">{it.name}</span>
                    {it.detail && <span className="text-sm text-ink-soft">{it.detail}</span>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- companions ----------

/** Familiars, mounts, summons and wild-shape forms, with their own hit points. */
export function CompanionsTab({ c, registry, onChange }: TabProps) {
  const [query, setQuery] = useState("");
  const [custom, setCustom] = useState("");
  const [amount, setAmount] = useState<Record<string, string>>({});
  const matches =
    query.trim().length >= 2
      ? registry
          .all("creature")
          .filter((x) => x.name.toLowerCase().includes(query.trim().toLowerCase()))
          .slice(0, 8)
      : [];
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4">
        <h3 className="font-serif text-xl font-bold">{t("Add a companion")}</h3>
        <p className="text-sm text-ink-soft">{t("A familiar, mount, summoned creature or wild-shape form. Pick a stat block, or write your own.")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label={t("Search stat blocks")} placeholder={t("Search stat blocks…")} className={cx(inputClass, "max-w-xs")} value={query} onChange={(e) => setQuery(e.target.value)} />
          <input aria-label={t("Name your own")} placeholder={t("Or name your own")} className={cx(inputClass, "max-w-xs")} value={custom} onChange={(e) => setCustom(e.target.value)} />
          <Button
            disabled={!custom.trim()}
            onClick={() => {
              onChange(addCompanion(c, { name: custom }, registry));
              setCustom("");
            }}
          >
            {t("Add")}
          </Button>
        </div>
        {matches.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {matches.map((m) => (
              <li key={m.ref}>
                <Button
                  size="sm"
                  onClick={() => {
                    onChange(addCompanion(c, { name: m.name, creatureRef: m.ref }, registry));
                    setQuery("");
                  }}
                >
                  {m.name} <span className="text-xs text-ink-soft">{m.hp.average} HP</span>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {c.companions.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line p-6 text-ink-soft">{t("No companions yet.")}</p>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {c.companions.map((x) => {
            const n = Math.max(0, parseInt(amount[x.id] ?? "", 10) || 0);
            return (
              <section key={x.id} className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <input
                    aria-label={t("Name")}
                    className={cx(inputClass, "max-w-[14rem] font-serif text-lg font-bold")}
                    value={x.name}
                    onChange={(e) => onChange(updateCompanion(c, x.id, { name: e.target.value || x.name }))}
                  />
                  <Button size="sm" variant="quiet" onClick={() => onChange(removeCompanion(c, x.id))}>
                    {t("Remove")}
                  </Button>
                </div>
                <p className="font-serif leading-none">
                  <span className={cx("text-5xl font-bold", x.hpCurrent === 0 ? "text-madder" : "text-ink")}>{x.hpCurrent}</span>
                  <span className="ml-1 text-2xl text-ink-soft">/ {x.hpMax}</span>
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    aria-label={t("Amount")}
                    type="number"
                    min={0}
                    placeholder="0"
                    className={cx(inputClass, "w-20")}
                    value={amount[x.id] ?? ""}
                    onChange={(e) => setAmount({ ...amount, [x.id]: e.target.value })}
                  />
                  <Button
                    variant="danger"
                    disabled={!n}
                    onClick={() => {
                      onChange(hurtCompanion(c, x.id, n));
                      setAmount({ ...amount, [x.id]: "" });
                    }}
                  >
                    {t("Take damage")}
                  </Button>
                  <Button
                    disabled={!n}
                    onClick={() => {
                      onChange(hurtCompanion(c, x.id, -n));
                      setAmount({ ...amount, [x.id]: "" });
                    }}
                  >
                    {t("Heal")}
                  </Button>
                </div>
                <div className="flex flex-wrap gap-3 text-sm">
                  <label className="flex items-center gap-1.5">
                    {t("Max HP")}
                    <input
                      type="number"
                      min={0}
                      className={cx(inputClass, "w-20")}
                      value={x.hpMax}
                      onChange={(e) => onChange(updateCompanion(c, x.id, { hpMax: Math.max(0, Number(e.target.value) || 0) }))}
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    {t("AC")}
                    <input
                      type="number"
                      min={0}
                      className={cx(inputClass, "w-16")}
                      value={x.ac ?? ""}
                      onChange={(e) => onChange(updateCompanion(c, x.id, { ac: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value) || 0) }))}
                    />
                  </label>
                  <label className="flex min-w-0 flex-1 items-center gap-1.5">
                    {t("Speed")}
                    <input className={cx(inputClass, "min-w-0 flex-1")} value={x.speed ?? ""} onChange={(e) => onChange(updateCompanion(c, x.id, { speed: e.target.value }))} />
                  </label>
                </div>
                <MentionArea
                  aria-label={t("Notes")}
                  rows={2}
                  placeholder={t("Notes")}
                  className={cx(inputClass, "font-serif")}
                  value={x.notes}
                  onChange={(e) => onChange(updateCompanion(c, x.id, { notes: e.target.value }))}
                />
                {x.creatureRef && registry.get(x.creatureRef) && <Clamp text={registry.get(x.creatureRef)!.description || ""} lines={2} />}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------- rest & conditions ----------

/** Retire a character or mark them dead: the sheet is kept but frozen, and they can be brought back. */
function StatusCard({ c, onChange }: { c: Character; onChange: (c: Character) => void }) {
  const go = async (status: "retired" | "dead") =>
    (await ask({
      title: status === "dead" ? t("Mark {name} as dead?", { name: c.name }) : t("Retire {name}?", { name: c.name }),
      body: t("The sheet is kept exactly as it is, but it can't be changed in Play or in the builder. You can bring them back at any time."),
      action: status === "dead" ? t("Mark as dead") : t("Retire"),
      danger: status === "dead",
    })) && onChange(setStatus(c, status));
  return (
    <section className="rounded-lg border border-line bg-surface p-4">
      <h3 className="font-serif text-xl font-bold">{t("Character status")}</h3>
      <p className="mt-1 text-sm text-ink-soft">{t("When a story ends, keep the character without playing them any more.")}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button onClick={() => go("retired")}>{t("Retire")}</Button>
        <Button variant="danger" onClick={() => go("dead")}>
          {t("Mark as dead")}
        </Button>
      </div>
    </section>
  );
}

/** A short rest in one place: hit dice to spend, what comes back, what's still active, done. */
function ShortRest({ open, c, registry, onChange, rest, onFinish, onClose }: TabProps & { open: boolean; rest: () => Character; onFinish: (rested: Character) => void; onClose: () => void }) {
  const hp = currentHp(c, registry);
  const back = [
    ...resources(c, registry)
      .filter((r) => r.used > 0 && (r.recharge === "short" || r.shortRestRegain))
      .map((r) => r.name),
    ...(c.play.pactSlotsUsed > 0 ? [t("Pact slots")] : []),
  ];
  const recoveries = slotRecoveries(c, registry).filter((r) => r.onShortRest && r.ready && r.kind === "slots" && recoverable(c, r, registry).some((n) => n > 0));
  return (
    <RestDialog
      open={open}
      title={t("Short rest")}
      description={
        <>
          {t("Hit points")}: <strong className="text-ink">{hp.current}</strong> / {hp.max}
        </>
      }
      action={t("Finish the rest")}
      rest={rest}
      registry={registry}
      onFinish={onFinish}
      onClose={onClose}
    >
      <HitDice c={c} registry={registry} onChange={onChange} />
      {recoveries.map((r) => (
        <div key={r.id}>
          <p className="font-medium">{r.name}</p>
          <RecoverSlots r={r} c={c} registry={registry} onChange={onChange} />
        </div>
      ))}
      {back.length > 0 && <p className="text-sm">{t("Comes back: {list}.", { list: list(back) })}</p>}
    </RestDialog>
  );
}

function HitDice({ c, registry, onChange }: TabProps) {
  const hp = currentHp(c, registry);
  return (
    <ul className="flex flex-col gap-3">
      {hitDice(c, registry).map((h) => {
        const ready = h.used < h.max && hp.current < hp.max;
        return (
          <li key={h.classRef} className="flex flex-wrap items-center gap-2">
            <span className="flex-1 basis-32">{tr("{class} hit dice (d{die}): {left} of {max} left", { class: h.name, die: h.die, left: <strong>{h.max - h.used}</strong>, max: h.max })}</span>
            <Button size="sm" disabled={!ready} onClick={() => onChange(spendHitDie(c, h.classRef, rollDie(h.die), registry))}>
              <Dices /> {t("Roll one to heal")}
            </Button>
            {ready && <TypedRoll short label={t("Your d{n} for the hit die", { n: h.die })} max={h.die} onUse={(n) => onChange(spendHitDie(c, h.classRef, n, registry))} />}
          </li>
        );
      })}
    </ul>
  );
}

function RestTab({ c, registry, onChange, onRest }: TabProps & { onRest: (long: boolean) => void }) {
  const conditions = registry.all("condition");
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-lg border border-line bg-surface p-4">
        <h3 className="font-serif text-xl font-bold">{t("Rests")}</h3>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button onClick={() => onRest(false)}>
            <Tent /> {t("Take a short rest")}
          </Button>
          <Button onClick={() => onRest(true)}>
            <Moon /> {t("Take a long rest")}
          </Button>
          <Button
            variant="quiet"
            onClick={async () =>
              (await ask({
                title: t("Recover everything?"),
                body: t(
                  "Hit points, every spell slot and limited use, hit dice and exhaustion are restored, and conditions end. Use it when the party returns to the present after a flashback or a one-shot.",
                ),
                action: t("Recover everything"),
              })) && onChange(fullRecover(c, registry))
            }
          >
            {t("Full recover")}
          </Button>
        </div>
        <p className="mt-2 text-sm text-ink-soft">
          {tr("Read the rules: {short}, {long}, {dice}.", {
            short: <Term rule="Short Rest">{t("short rest")}</Term>,
            long: <Term rule="Long Rest">{t("long rest")}</Term>,
            dice: <Term rule="Hit Point Dice">{t("hit point dice")}</Term>,
          })}
        </p>
      </section>

      <section className="rounded-lg border border-line bg-surface p-4">
        <h3 className="font-serif text-xl font-bold">
          <Term rule="Condition">{t("Conditions")}</Term>
        </h3>
        {c.play.conditions.length === 0 ? (
          <p className="mt-1 text-sm text-ink-soft">{t("No conditions right now.")}</p>
        ) : (
          <ul className="mt-1 divide-y divide-line">
            {c.play.conditions.map((ref) => {
              const def = registry.get(ref);
              return (
                <li key={ref} className="flex items-start gap-2 py-1">
                  <Disclosure className="flex-1" summary={<span className="font-medium">{def ? txName(def) : nameFromRef(ref)}</span>} open>
                    <RulesText className="text-sm">{def?.description}</RulesText>
                  </Disclosure>
                  <Button size="sm" variant="quiet" onClick={() => onChange(setPlay(c, { conditions: c.play.conditions.filter((x) => x !== ref) }))}>
                    {t("Remove")}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <SelectBox
            className="w-auto min-w-[min(14rem,100%)]"
            aria-label={t("Add condition")}
            value=""
            placeholder={t("Add a condition…")}
            onValueChange={(v) => v && onChange(setPlay(c, { conditions: [...c.play.conditions, v] }))}
            options={conditions.filter((x) => !c.play.conditions.includes(x.ref)).map((x) => ({ value: x.ref, label: txName(x) }))}
          />
          <label className="flex items-center gap-2">
            {tr("{exhaustion} level", { exhaustion: <Term rule="Exhaustion">{t("Exhaustion")}</Term> })}
            <input
              type="number"
              min={0}
              max={6}
              className={cx(inputClass, "w-16")}
              value={c.play.exhaustion}
              onChange={(e) => onChange(setPlay(c, { exhaustion: Math.max(0, Math.min(6, Number(e.target.value) || 0)) }))}
            />
          </label>
        </div>
      </section>
      <StatusCard c={c} onChange={onChange} />
    </div>
  );
}
