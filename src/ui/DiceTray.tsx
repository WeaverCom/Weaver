/**
 * The dice tray in Play: every roll button (initiative, attacks, damage, checks) drops its dice here,
 * where the result tumbles in with how it was worked out. It also holds a dice bag for any other
 * roll, and the advantage / disadvantage switch for the next roll (a d20 test, or a die from the bag).
 */
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { createPortal } from "react-dom";
import { Undo2, X } from "lucide-react";
import { formatFormula, parseDice, rollD20, rollFormula, type D20Mode, type D20Result, type DiceFormula, type RollResult } from "../core/dice";
import type { RollAbout } from "../core/rollHints";
import { t } from "@/i18n";
import { rollDie } from "./dice";
import { Button, cx, fmtMod, inputClass, SelectBox, type SelectOption } from "./kit";
import { useUndoKeys } from "./undoKeys";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface TrayRoll {
  id: number;
  label: string;
  result: RollResult | D20Result;
  /** Formula as written, for damage and free rolls. */
  formula?: string;
  /** An attack's damage, to roll as a critical hit when the die says so. */
  critDamage?: { label: string; formula: DiceFormula };
  /** The lowest roll that's a critical hit, when it isn't only 20. */
  critFrom?: number;
  critical?: boolean;
  /** What a d20 roll was for: what may change it is offered beside it. */
  about?: RollAbout;
  /** A homebrew system's roll: how it came out in words, and what that means. */
  note?: string;
  outcome?: { label: string; description: string };
}

// ---------- store ----------

let rolls: TrayRoll[] = [];
let open = false;
let mode: D20Mode = "normal";
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const isD20 = (r: RollResult | D20Result): r is D20Result => "natural" in r;

/** A finished roll, for whoever records what happened at the table. */
export interface RollDone {
  label: string;
  total: number;
  /** "natural 20", "advantage", the formula… */
  detail?: string;
}
const rollListeners = new Set<(r: RollDone) => void>();
/** Hears every roll made in the tray. Returns the unsubscribe. */
export function onRoll(fn: (r: RollDone) => void): () => void {
  rollListeners.add(fn);
  return () => rollListeners.delete(fn);
}

const push = (r: Omit<TrayRoll, "id">) => {
  rolls = [{ ...r, id: nextId++ }, ...rolls].slice(0, 12);
  open = true;
  emit();
  const d = isD20(r.result) ? [`d20 ${r.result.natural}`, r.result.mode !== "normal" ? r.result.mode : ""].filter(Boolean).join(", ") : r.formula;
  for (const l of rollListeners) l({ label: r.label, total: r.result.total, detail: d || undefined });
};

/** A D20 Test with the current advantage setting, which stays until changed. Returns the total. */
export function rollTest(label: string, bonus: number, more: Pick<TrayRoll, "critDamage" | "critFrom" | "about"> = {}): number {
  const result = rollD20(bonus, mode, rollDie);
  push({ label, result, ...more });
  return result.total;
}

/** Something that changes the last roll (a condition), once the player says it counts. */
export interface TrayHint {
  label: string;
  mode?: "advantage" | "disadvantage";
  minus?: number;
}
/** The newest d20 roll again with what the player accepted: a second die, or a number off. */
function applyHint(roll: TrayRoll, hint: TrayHint) {
  if (!isD20(roll.result)) return;
  const was = roll.result;
  const second = rollDie(20);
  let next = 0;
  // The first die stays: this only adds the second one.
  const result = hint.mode ? rollD20(was.modifier, hint.mode, () => (next++ ? second : was.natural)) : { ...was, modifier: was.modifier - (hint.minus ?? 0), total: was.total - (hint.minus ?? 0) };
  rolls = rolls.filter((r) => r.id !== roll.id);
  push({ label: `${roll.label} (${hint.label})`, result, critDamage: roll.critDamage, critFrom: roll.critFrom });
}

/** Rolls made in rules text (rollable.tsx): kept with the others, without opening the tray over what's being read. */
export function noteRoll(r: RollDone) {
  for (const l of rollListeners) l(r);
}

/** Rolls damage or any dice formula ("2d6+2 slashing"). Returns the total. */
export function rollDice(label: string, text: string | DiceFormula, critical = false): number | undefined {
  const f = typeof text === "string" ? parseDice(text) : text;
  if (!f) return undefined;
  const result = rollFormula(f, rollDie, critical);
  push({ label, result, formula: formatFormula(f, critical), critical });
  return result.total;
}

/**
 * A die from the bag. With advantage or disadvantage, two are rolled and the higher (or lower) kept; the
 * setting stays, like for a d20 test.
 */
export function rollBag(die: number) {
  if (mode === "normal") return rollDice(`d${die}`, `1d${die}`);
  if (die === 20) return rollTest("d20", 0);
  const a = rollDie(die);
  const b = rollDie(die);
  const high = mode === "advantage";
  const kept = high ? Math.max(a, b) : Math.min(a, b);
  push({
    label: `d${die}`,
    result: { dice: [{ die, value: kept }], modifier: 0, total: kept },
    note: high ? t("Advantage: rolled {a} and {b}, kept the higher.", { a, b }) : t("Disadvantage: rolled {a} and {b}, kept the lower.", { a, b }),
  });
}

/** A roll from a homebrew system (pool, roll-under, bands…), already worked out: shown in the tray like any other. */
export function rollReport(label: string, report: { dice: number[]; total: number; text: string; outcome?: { label: string; description: string }; dc?: number; passed?: boolean }, faces = 6) {
  // Against a difficulty and with no result bands of its own: say whether it was met.
  const outcome = report.outcome ?? (report.passed === undefined ? undefined : { label: report.passed ? t("Success") : t("Failure"), description: t("Difficulty {dc}", { dc: report.dc ?? 0 }) });
  push({
    label,
    result: { dice: report.dice.map((value) => ({ die: Math.max(faces, value), value })), modifier: 0, total: report.total },
    note: report.text,
    ...(outcome ? { outcome } : {}),
  });
}

const setMode = (m: D20Mode) => {
  mode = m;
  emit();
};
const setOpen = (o: boolean) => {
  open = o;
  emit();
};

function useTray() {
  return {
    rolls: useSyncExternalStore(subscribe, () => rolls),
    open: useSyncExternalStore(subscribe, () => open),
    mode: useSyncExternalStore(subscribe, () => mode),
  };
}

// ---------- pieces ----------

/** A d20 seen face-on: hexagon outline with the inner triangle of facets. */
function D20Shape({ value, className, tone = "indigo" }: { value: ReactNode; className?: string; tone?: "indigo" | "gold" | "madder" }) {
  const fill = { indigo: "var(--indigo)", gold: "var(--gold)", madder: "var(--madder)" }[tone];
  return (
    <span className={cx("relative inline-grid place-items-center", className)}>
      <svg viewBox="0 0 100 104" className="absolute inset-0 size-full" aria-hidden>
        <polygon points="50,3 93,27 93,77 50,101 7,77 7,27" fill={fill} />
        <g fill="none" stroke="var(--surface)" strokeOpacity="0.45" strokeWidth="2.2" strokeLinejoin="round">
          <polygon points="50,22 80,72 20,72" />
          <path d="M50 3 L50 22 M93 27 L80 72 M93 77 L80 72 M50 101 L80 72 M50 101 L20 72 M7 77 L20 72 M7 27 L20 72 M7 27 L50 22 M93 27 L50 22" />
        </g>
      </svg>
      <span className="relative font-serif font-bold text-on-indigo tabular-nums">{value}</span>
    </span>
  );
}

/** The newest roll, landing with a tumble while its number spins. */
function Featured({ roll, hints }: { roll: TrayRoll; hints: TrayHint[] }) {
  const reduce = useReducedMotion();
  const r = roll.result;
  const d20 = isD20(r);
  const final = d20 ? r.natural : r.total;
  const [shown, setShown] = useState<number>(reduce ? final : 1);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new roll (roll.id) restarts the animation
  useEffect(() => {
    if (reduce) return setShown(final);
    const top = d20 ? 20 : Math.max(...r.dice.map((d) => d.die)) * Math.max(1, r.dice.length);
    const timer = setInterval(() => setShown(1 + Math.floor(Math.random() * top)), 45);
    const stop = setTimeout(() => {
      clearInterval(timer);
      setShown(final);
    }, 480);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [roll.id, final, d20, r.dice, reduce]);

  const nat20 = d20 && r.natural === 20;
  const crit = d20 && r.natural >= (roll.critFrom ?? 20);
  const nat1 = d20 && r.natural === 1;
  const kept = r.dice.filter((d) => !d.dropped);
  return (
    <div className={cx("rounded-xl border p-3", crit ? "border-gold bg-gold-wash" : nat1 ? "border-madder/60 bg-madder-wash" : "border-line bg-sunken/50")}>
      <div className="flex items-center gap-3">
        <motion.span key={roll.id} initial={reduce ? false : { rotate: -280, scale: 0.3, y: -30 }} animate={{ rotate: 0, scale: 1, y: 0 }} transition={{ type: "spring", stiffness: 170, damping: 13 }}>
          <D20Shape value={shown} tone={crit ? "gold" : nat1 ? "madder" : "indigo"} className="size-16 text-2xl" />
        </motion.span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-ink-soft">{roll.label}</p>
          <p className="font-serif text-4xl leading-none font-bold" aria-live="polite">
            {r.total}
          </p>
          <p className="mt-1 text-xs text-ink-soft">
            {roll.note
              ? roll.note
              : d20
                ? `${r.natural} ${fmtMod(r.modifier).replace("+", "+ ").replace("−", "− ")} = ${r.total}`
                : `${kept.map((d) => (d.negative ? `−${d.value}` : d.value)).join(" + ")}${r.modifier ? ` ${fmtMod(r.modifier).replace("+", "+ ").replace("−", "− ")}` : ""} = ${r.total}`}
            {roll.formula && <span className="ml-1">({roll.formula})</span>}
          </p>
        </div>
      </div>
      {d20 && r.mode !== "normal" && (
        <p className="mt-2 text-xs text-ink-soft">
          {r.mode === "advantage"
            ? t("Advantage: rolled {a} and {b}, kept the higher.", { a: r.dice[0].value, b: r.dice[1].value })
            : t("Disadvantage: rolled {a} and {b}, kept the lower.", { a: r.dice[0].value, b: r.dice[1].value })}
        </p>
      )}
      {roll.outcome && (
        <p className="mt-1 font-serif text-lg font-bold text-indigo">
          {roll.outcome.label}
          {roll.outcome.description && <span className="block text-sm font-normal text-ink-soft">{roll.outcome.description}</span>}
        </p>
      )}
      {nat20 && <p className="mt-2 font-serif text-lg font-bold text-gold">{t("Natural 20!")}</p>}
      {crit && !nat20 && <p className="mt-2 font-serif text-lg font-bold text-gold">{t("Critical hit!")}</p>}
      {nat1 && <p className="mt-2 font-serif text-lg font-bold text-madder">{t("Natural 1.")}</p>}
      {roll.critical && <p className="mt-2 text-sm font-medium text-gold">{t("Critical hit: damage dice doubled.")}</p>}
      {crit && roll.critDamage && (
        <button
          type="button"
          onClick={() => rollDice(roll.critDamage!.label, roll.critDamage!.formula, true)}
          className="mt-2 w-full rounded-lg bg-gold px-3 py-2 font-bold text-[var(--on-gold)] transition-[filter] hover:brightness-110"
        >
          {t("Roll critical damage")}
        </button>
      )}
      {hints.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {hints.map((h) => (
            <button key={h.label} type="button" onClick={() => applyHint(roll, h)} className="rounded-full border border-madder/50 px-2.5 py-0.5 text-sm font-medium text-madder hover:bg-madder-wash">
              {h.label}: {h.minus ? `−${h.minus}` : h.mode === "advantage" ? t("Advantage") : t("Disadvantage")}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const BAG = [4, 6, 8, 10, 12, 20, 100];

/** Dice bag polygons: each die drawn as the shape you'd hold. */
function DieGlyph({ die }: { die: number }) {
  const shapes: Record<number, ReactNode> = {
    4: <polygon points="12,3 22,20 2,20" />,
    6: <rect x="4" y="4" width="16" height="16" rx="2.5" />,
    8: <polygon points="12,2 22,12 12,22 2,12" />,
    10: <polygon points="12,2 22,10 12,22 2,10" />,
    12: <polygon points="12,2 21.5,8.9 17.9,20 6.1,20 2.5,8.9" />,
    20: <polygon points="12,2 21,7 21,17 12,22 3,17 3,7" />,
    100: <circle cx="12" cy="12" r="9.5" />,
  };
  return (
    <svg viewBox="0 0 24 24" className="size-7" aria-hidden fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      {shapes[die]}
    </svg>
  );
}

// ---------- floating buttons ----------

/** Undo, an icon in the character's banner, so it's always in reach and covers nothing. */
export function UndoButton({
  onUndo,
  canUndo,
  hint,
  onRedo,
  canRedo,
  keys = true,
}: {
  onUndo: () => void;
  canUndo: boolean;
  hint: string;
  /** Redo, by keyboard only (Ctrl+Shift+Z or Ctrl+Y). */
  onRedo?: () => void;
  canRedo?: boolean;
  /** Ctrl+Z works too; off where the screen already listens for it. */
  keys?: boolean;
}) {
  // Ctrl+Z does the same as the button.
  useUndoKeys(keys ? { undo: onUndo, canUndo, redo: onRedo, canRedo } : undefined);
  return (
    <button
      type="button"
      onClick={onUndo}
      disabled={!canUndo}
      aria-label={t("Undo")}
      title={canUndo ? `${hint} (Ctrl+Z)` : t("Nothing to undo yet")}
      className="no-print grid size-9 shrink-0 place-items-center rounded-md text-rail-ink hover:bg-rail-raised disabled:opacity-40 md:border md:border-rail-line md:bg-rail-raised md:hover:bg-rail-line"
    >
      <Undo2 className="size-5 md:size-4" aria-hidden />
    </button>
  );
}

/** Where Undo shows: a place in the character's banner. */
export const UNDO_SLOT = "character-undo-slot";

/** Play's Undo, put in the banner's slot; renders nothing until the slot is there. */
export function BannerUndo(props: Parameters<typeof UndoButton>[0]) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById(UNDO_SLOT)), []);
  return slot ? createPortal(<UndoButton {...props} />, slot) : null;
}

// ---------- tray ----------

export type TrayCheck = SelectOption & { bonus: number; name: string; about?: RollAbout };

/** Any dice, typed: "2d6 + 3". */
function FormulaRoll() {
  const [text, setText] = useState("");
  const ok = !!parseDice(text);
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) rollDice(text.trim(), text);
      }}
    >
      <input aria-label={t("Dice to roll")} placeholder="2d6 + 3" className={cx(inputClass, "py-1")} value={text} onChange={(e) => setText(e.target.value.slice(0, 60))} />
      <Button size="sm" className="h-auto" disabled={!ok} type="submit">
        {t("Roll")}
      </Button>
    </form>
  );
}

export function DiceTray({
  checks,
  hintsFor,
  onlyOpen,
}: {
  checks: { label: string; options: TrayCheck[] }[];
  /** What may change a roll: offered, never applied by itself. */
  hintsFor?: (about: RollAbout) => TrayHint[];
  /** No floating die to open it: it shows up with a roll. */
  onlyOpen?: boolean;
}) {
  const { rolls: list, open: isOpen, mode: m } = useTray();
  const [check, setCheck] = useState("");
  const last = list[0];
  const modes: [D20Mode, string, string][] = [
    ["normal", t("Normal"), t("Roll one d20.")],
    ["advantage", t("Advantage"), t("Roll two and keep the higher: a d20 test, or a die from the bag.")],
    ["disadvantage", t("Disadvantage"), t("Roll two and keep the lower: a d20 test, or a die from the bag.")],
  ];
  return (
    <div className="no-print fixed right-4 bottom-[var(--dice-bottom,calc(1rem+var(--bottom-bar,0px)))] z-40 flex flex-col items-end gap-3 max-md:right-3">
      <AnimatePresence>
        {isOpen && (
          <motion.section
            aria-label={t("Dice tray")}
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            className={cx(
              "flex w-[min(21rem,calc(100vw-2rem))] flex-col gap-3 overflow-y-auto rounded-2xl border border-line bg-surface p-3.5 shadow-2xl",
              "max-h-[min(40rem,calc(100vh-7.5rem))]",
              // Phones: below the top bar, so the menu and search stay in reach while it's open.
              "max-md:max-h-[calc(100dvh-10rem)]",
            )}
          >
            <header className="flex items-center justify-between">
              <h3 className="font-serif text-xl font-bold">{t("Dice tray")}</h3>
              <button type="button" aria-label={t("Close the dice tray")} onClick={() => setOpen(false)} className="rounded-md p-1 text-ink-soft hover:bg-sunken hover:text-ink">
                <X className="size-4" />
              </button>
            </header>

            {last ? (
              <Featured roll={last} hints={last.about && isD20(last.result) && last.result.mode === "normal" ? (hintsFor?.(last.about) ?? []) : []} />
            ) : (
              <p className="rounded-xl border border-dashed border-line p-3 text-sm text-ink-soft">{t("Use a roll button on your sheet, or pick a die below.")}</p>
            )}

            <div>
              <p className="mb-1 text-xs font-medium text-ink-soft">{t("Next roll")}</p>
              <div role="radiogroup" aria-label={t("Next roll")} className="grid grid-cols-3 gap-1 rounded-lg bg-sunken p-1">
                {modes.map(([v, label, hint]) => (
                  <Tooltip key={v}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={m === v}
                        onClick={() => setMode(v)}
                        className={cx(
                          "truncate rounded-md px-1 py-1 text-sm font-medium max-sm:px-0 max-sm:text-[min(0.75rem,3vw)]",
                          m === v ? (v === "advantage" ? "bg-moss text-surface" : v === "disadvantage" ? "bg-madder text-surface" : "bg-card text-ink shadow-xs") : "text-ink-soft hover:text-ink",
                        )}
                      >
                        {label}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>{hint}</TooltipContent>
                  </Tooltip>
                ))}
              </div>
            </div>

            {checks.length > 0 && (
              <SelectBox
                aria-label={t("Roll a check or save")}
                placeholder={t("Roll a check or save…")}
                value={check}
                groups={checks.map((g) => ({ label: g.label, options: g.options }))}
                onValueChange={(v) => {
                  const o = checks.flatMap((g) => g.options).find((x) => x.value === v);
                  if (o) rollTest(o.name, o.bonus, { about: o.about });
                  setCheck("");
                }}
              />
            )}

            <div>
              <p className="mb-1 text-xs font-medium text-ink-soft">{t("Dice bag")}</p>
              <div className="grid grid-cols-7 gap-1">
                {BAG.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => rollBag(d)}
                    aria-label={t("Roll a d{n}", { n: d })}
                    className="flex flex-col items-center rounded-lg py-1 text-indigo transition-colors hover:bg-indigo-wash"
                  >
                    <DieGlyph die={d} />
                    <span className="text-xs font-bold">d{d}</span>
                  </button>
                ))}
              </div>
              <div className="mt-2">
                <FormulaRoll />
              </div>
            </div>

            {list.length > 1 && (
              <div>
                <p className="mb-1 text-xs font-medium text-ink-soft">{t("Earlier rolls")}</p>
                <ul className="flex flex-col divide-y divide-line text-sm">
                  {list.slice(1, 8).map((r) => (
                    <li key={r.id} className="flex items-baseline gap-2 py-1">
                      <span className="min-w-0 flex-1 truncate text-ink-soft">{r.label}</span>
                      {isD20(r.result) && (r.result.natural === 20 || r.result.natural === 1) && (
                        <span className={cx("text-xs font-bold", r.result.natural === 20 ? "text-gold" : "text-madder")}>{r.result.natural === 20 ? "20!" : "1"}</span>
                      )}
                      <span className="font-serif text-lg font-bold">{r.result.total}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>
      <button
        type="button"
        hidden={onlyOpen && !isOpen}
        onClick={() => setOpen(!isOpen)}
        aria-expanded={isOpen}
        className="group grid size-14 place-items-center [&[hidden]]:hidden md:size-16 rounded-full bg-rail shadow-xl ring-2 ring-gold/70 transition-transform hover:scale-105 motion-reduce:hover:scale-100"
      >
        {/* The name is the hidden text plus the number on the die, so what's seen is also what's announced. */}
        <span className="sr-only">{isOpen ? t("Close the dice tray") : t("Open the dice tray")}</span>
        <D20Shape value={last ? last.result.total : 20} tone="gold" className="size-10 text-lg md:size-12 md:text-xl [&_span]:text-rail" />
      </button>
    </div>
  );
}
