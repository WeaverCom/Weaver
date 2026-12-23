import {
  ABILITIES,
  ABILITY_NAMES,
  baseForMethod,
  finalScores,
  POINT_BUY_BUDGET,
  pointBuySpent,
  pointBuyStepCost,
  STANDARD_ARRAY,
  speciesBonusRules,
  validateBackgroundBonus,
  validateBase,
  validateSpeciesBonus,
  type AbilityGen,
  type AbilityMethod,
} from "../core/abilities";
import { abilityModifier } from "../core/character";
import type { Ability, AbilityBonuses } from "../core/schema";
import { useState } from "react";
import { Note, Button, Chip, cx, fmtMod, inputClass, Tabs, SelectBox } from "./kit";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Info } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ask } from "./confirm";
import { msg, t, tn } from "@/i18n";
import { tr } from "@/i18n/rich";

interface Props {
  gen: AbilityGen;
  /** Abilities the chosen background can raise (2024). Empty = no background yet. */
  backgroundAbilities: Ability[];
  /** Total increases from feats, per ability (shown as its own column). */
  featIncreases?: Partial<Record<Ability, number>>;
  /** 2014 rules: species/subrace increase data (fixed + a choice). Empty for 2024 species. */
  speciesBonuses?: (AbilityBonuses | undefined)[];
  /** What each ability is used for, from the packs: skills that use it and classes that rely on it. */
  uses?: Partial<Record<Ability, { skills: string[]; classes: string[] }>>;
  onChange: (gen: AbilityGen) => void;
  /** Methods allowed (a campaign can limit them). Default: all. */
  methods?: AbilityMethod[];
}

/**
 * Shared by the headings and the rows, so they line up. Phones use two lines, in the headings too: the ability with its
 * total and modifier, then what makes up the total.
 */
const COLUMNS = "grid grid-cols-[5.75rem_minmax(0,1fr)_1.75rem_2.25rem] gap-x-1.5 sm:grid-cols-[minmax(6rem,1fr)_7rem_7.5rem_2.5rem_2.5rem] sm:gap-x-3";
const PLACE = { name: "max-sm:col-span-2", total: "max-sm:col-start-3 max-sm:row-start-1", mod: "max-sm:col-start-4 max-sm:row-start-1", bonus: "max-sm:col-span-3" };

/** No background increase may take a score above this (the 2024 rule). */
const MAX_AFTER_BONUS = 20;

const METHODS: [AbilityMethod, string][] = [
  ["point-buy", msg("Point buy")],
  ["standard-array", msg("Standard array")],
  ["manual", msg("Rolled or manual")],
];

const METHOD_HELP: Record<AbilityMethod, string> = {
  "point-buy": msg("Every score starts at 8 and you spend {budget} points to raise them, up to 15. Higher scores cost more points."),
  "standard-array": msg("Assign the fixed set {array}, one value per ability. Picking a value that's already used swaps the two."),
  manual: msg("Type the scores you rolled (for example 4d6, drop the lowest) or the ones your table agreed on, from 3 to 18."),
};

/** The modifier, animated when it changes so the effect of a choice is visible: the old value rolls out, the new one in. */
function Modifier({ value }: { value: number }) {
  // Direction of the last change (1 = went up), kept with the value it belongs to.
  const [seen, setSeen] = useState({ value, dir: 1 });
  if (value !== seen.value) setSeen({ value, dir: value > seen.value ? 1 : -1 });
  const reduce = useReducedMotion();
  const text = `${value >= 0 ? "+" : ""}${value}`;
  if (reduce) return <span>{text}</span>;
  const slide = {
    enter: (dir: number) => ({ y: dir > 0 ? "100%" : "-100%", opacity: 0 }),
    center: { y: 0, opacity: 1 },
    exit: (dir: number) => ({ y: dir > 0 ? "-100%" : "100%", opacity: 0 }),
  };
  return (
    <span className="relative inline-flex overflow-hidden align-bottom tabular-nums">
      <AnimatePresence initial={false} mode="popLayout" custom={seen.dir}>
        <motion.span key={value} custom={seen.dir} variants={slide} initial="enter" animate="center" exit="exit" transition={{ duration: 0.3, ease: "easeOut" }}>
          {text}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export function AbilityBuilder({ gen, backgroundAbilities, featIncreases = {}, speciesBonuses = [], uses = {}, onChange, methods }: Props) {
  const allowed = METHODS.filter(([m]) => !methods || methods.includes(m) || m === gen.method);
  const notAllowed = !!methods && !methods.includes(gen.method);
  const speciesRules = speciesBonusRules(speciesBonuses);
  const hasSpecies = Object.keys(speciesRules.fixed).length > 0 || speciesRules.choices.length > 0;
  const speciesChoice = speciesRules.choices[0];
  /** Species choice (e.g. Half-Elf: +1 to two abilities): toggles the chosen amount on top of the fixed part. */
  function toggleSpecies(a: Ability) {
    if (!speciesChoice) return;
    const fixed = speciesRules.fixed[a] ?? 0;
    const current = gen.speciesBonus?.[a] ?? 0;
    const next = { ...gen.speciesBonus, [a]: current > fixed ? fixed : fixed + speciesChoice.amount };
    if (!next[a]) delete next[a];
    onChange({ ...gen, speciesBonus: next });
  }
  const beforeFeats = finalScores(gen);
  const final = Object.fromEntries(Object.entries(beforeFeats).map(([a, v]) => [a, Math.min(30, v + (featIncreases[a as Ability] ?? 0))])) as typeof beforeFeats;
  const errors = [...validateBase(gen), ...validateBackgroundBonus(gen, backgroundAbilities), ...(hasSpecies ? validateSpeciesBonus(gen, speciesBonuses) : [])];
  const spent = pointBuySpent(gen.base);
  const setBase = (a: Ability, v: number) => onChange({ ...gen, base: { ...gen.base, [a]: v } });

  /** Standard array: picking a value swaps it with whichever ability had it, so each value stays used once. */
  function assignArray(a: Ability, v: number) {
    const holder = ABILITIES.find((x) => x !== a && gen.base[x] === v);
    onChange({ ...gen, base: { ...gen.base, [a]: v, ...(holder ? { [holder]: gen.base[a] } : {}) } });
  }

  /**
   * Background bonus: sets one ability to +0, +1 or +2 and keeps the others a valid split (+2/+1 or
   * +1/+1/+1): a new +2 takes the old +2's place and leaves one +1 beside it; a third +1 next to a +2 drops it.
   */
  function setBonus(a: Ability, v: number) {
    const bonus: Partial<Record<Ability, number>> = { ...gen.backgroundBonus };
    if (v === 0) delete bonus[a];
    else bonus[a] = v;
    const others = (Object.keys(bonus) as Ability[]).filter((x) => x !== a);
    if (v === 2) {
      for (const x of others) if (bonus[x] === 2) delete bonus[x];
      const ones = others.filter((x) => bonus[x] === 1);
      for (const x of ones.slice(1)) delete bonus[x];
    }
    if (v === 1 && others.some((x) => bonus[x] === 2)) for (const x of others) if (bonus[x] === 1) delete bonus[x];
    onChange({ ...gen, backgroundBonus: bonus });
  }
  const bonusHeading = backgroundAbilities.length ? t("Background") : hasSpecies ? t("Species") : t("Bonuses");

  async function switchMethod(m: AbilityMethod) {
    if (m === gen.method) return;
    if (gen.method !== "manual" || (await ask({ title: t("Switch method?"), body: t("Your base scores reset to the new method's starting values."), action: t("Switch method") }))) {
      onChange({ ...gen, method: m, base: baseForMethod(m, gen.base) });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Tabs label={t("How to generate scores")} value={gen.method} onChange={switchMethod} options={allowed.map(([m, label]) => [m, t(label)])} />
        {gen.method === "point-buy" && (
          <div className="flex min-w-[12rem] flex-1 items-center gap-2" aria-live="polite">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken" aria-hidden>
              <div
                className={cx("h-full rounded-full transition-[width]", spent > POINT_BUY_BUDGET ? "bg-madder" : spent === POINT_BUY_BUDGET ? "bg-indigo" : "bg-gold")}
                style={{ width: `${Math.min(100, (spent / POINT_BUY_BUDGET) * 100)}%` }}
              />
            </div>
            <span className={cx("text-sm whitespace-nowrap", spent > POINT_BUY_BUDGET ? "text-madder" : "text-ink-soft")}>
              {tr("{n} of {total} points left", { n: <strong className="text-ink">{POINT_BUY_BUDGET - spent}</strong>, total: POINT_BUY_BUDGET })}
            </span>
          </div>
        )}
      </div>
      {notAllowed && <Note tone="warn">{t("Your campaign doesn't use this method. Pick one of the others.")}</Note>}
      <p className="max-w-[68ch] text-sm text-ink-soft">
        {t(METHOD_HELP[gen.method], { budget: POINT_BUY_BUDGET, array: STANDARD_ARRAY.join(", ") })}
        {backgroundAbilities.length > 0 && ` ${t("Your background then adds +2 to one ability and +1 to another, or +1 to all three.")}`}
      </p>

      {/* One row per ability: base (and how it's set), bonuses, then the score and its modifier. */}
      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className={cx(COLUMNS, "items-end gap-y-0.5 border-b border-line bg-sunken/60 px-3 py-1.5 text-xs font-semibold text-ink-soft")}>
          <span className={PLACE.name}>{t("Ability")}</span>
          <span className="max-sm:font-normal sm:text-center">{t("Base")}</span>
          <span className={cx("max-sm:font-normal", PLACE.bonus)}>{bonusHeading}</span>
          <span className={cx("text-right", PLACE.total)}>{t("Total")}</span>
          <span className={cx("text-right", PLACE.mod)}>{t("Mod")}</span>
        </div>
        <ul className="divide-y divide-line">
          {ABILITIES.map((a) => {
            const step = pointBuyStepCost(gen.base, a);
            const bg = gen.backgroundBonus[a] ?? 0;
            const sp = gen.speciesBonus?.[a] ?? 0;
            const ft = featIncreases[a] ?? 0;
            const parts = [`${gen.base[a]} ${t("base")}`, bg && `+${bg} ${t("background")}`, sp && `+${sp} ${t("species")}`, ft && `+${ft} ${t("feats")}`].filter(Boolean);
            const name = t(ABILITY_NAMES[a]);
            const use = uses[a];
            return (
              <li key={a} className={cx(COLUMNS, "items-center gap-y-1 px-3 py-2")}>
                <span className={cx("flex min-w-0 items-center gap-1 max-sm:-mr-1.5 max-sm:gap-0", PLACE.name)}>
                  <span className="truncate font-medium">{name}</span>
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        aria-label={t("About {ability}", { ability: name })}
                        className="grid size-6 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-sunken hover:text-indigo"
                      >
                        <Info className="size-3.5" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="flex w-72 flex-col gap-1.5 text-sm">
                      <p className="font-medium">{parts.join(" ")}</p>
                      {use?.skills.length ? <p className="text-ink-soft">{t("Skills: {list}", { list: use.skills.join(", ") })}</p> : null}
                      {use?.classes.length ? <p className="text-ink-soft">{t("Key for {list}", { list: use.classes.join(", ") })}</p> : null}
                    </PopoverContent>
                  </Popover>
                </span>

                <span className="flex items-center justify-center gap-1 max-sm:justify-start max-sm:gap-0">
                  {gen.method === "point-buy" && (
                    <>
                      <Button size="sm" className="size-8 p-0" aria-label={t("Lower {ability}", { ability: name })} disabled={gen.base[a] <= 8} onClick={() => setBase(a, gen.base[a] - 1)}>
                        −
                      </Button>
                      <span className="w-7 text-center tabular-nums">{gen.base[a]}</span>
                      {step === null ? (
                        // The top of point buy: a mark where + was, so there's plainly nothing more to buy here.
                        <span
                          className="grid h-8 w-8 place-items-center rounded-md bg-sunken text-[0.65rem] font-bold tracking-wide text-ink-soft uppercase"
                          title={t("15 is the highest score you can buy")}
                        >
                          {t("max")}
                        </span>
                      ) : (
                        <Button
                          size="sm"
                          className="size-8 p-0"
                          aria-label={t("Raise {ability}", { ability: name })}
                          disabled={spent + step > POINT_BUY_BUDGET}
                          title={tn(step, "Costs {n} point", "Costs {n} points")}
                          onClick={() => setBase(a, gen.base[a] + 1)}
                        >
                          +
                        </Button>
                      )}
                    </>
                  )}
                  {gen.method === "standard-array" && (
                    <SelectBox
                      className="w-20 sm:w-24"
                      aria-label={t("{ability} base score", { ability: name })}
                      value={String(gen.base[a])}
                      onValueChange={(v) => assignArray(a, Number(v))}
                      options={STANDARD_ARRAY.map((v) => ({ value: String(v), label: String(v) }))}
                    />
                  )}
                  {gen.method === "manual" && (
                    <input
                      className={cx(inputClass, "w-20 py-1 text-center")}
                      aria-label={t("{ability} base score", { ability: name })}
                      type="number"
                      min={3}
                      max={18}
                      value={gen.base[a]}
                      onChange={(e) => setBase(a, Math.min(18, Math.max(3, Number(e.target.value) || 3)))}
                    />
                  )}
                </span>

                <span className={cx("flex flex-wrap items-center gap-1.5", PLACE.bonus)}>
                  {backgroundAbilities.includes(a) && (
                    <span role="group" aria-label={t("{ability} background increase", { ability: name })} className="inline-flex overflow-hidden rounded-md border border-line">
                      {[1, 2].map((v) => (
                        <button
                          key={v}
                          type="button"
                          aria-pressed={bg === v}
                          disabled={gen.base[a] + v > MAX_AFTER_BONUS}
                          onClick={() => setBonus(a, bg === v ? 0 : v)}
                          className={cx(
                            "h-8 min-w-9 px-2 max-sm:min-w-10 text-sm font-medium tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                            bg === v ? "bg-indigo text-on-indigo" : "bg-card hover:bg-indigo-wash",
                            v > 1 && "border-l border-line",
                          )}
                        >
                          +{v}
                        </button>
                      ))}
                    </span>
                  )}
                  {speciesChoice?.from.includes(a) && (
                    <Chip on={sp > (speciesRules.fixed[a] ?? 0)} onClick={() => toggleSpecies(a)} aria-label={t("{ability} species increase, now +{n}", { ability: name, n: sp })}>
                      {t("Species")} +{speciesChoice.amount}
                    </Chip>
                  )}
                  {!speciesChoice?.from.includes(a) && (speciesRules.fixed[a] ?? 0) > 0 && (
                    <span className="text-sm text-ink-soft">
                      {t("Species")} +{speciesRules.fixed[a]}
                    </span>
                  )}
                  {ft > 0 && (
                    <span className="text-sm text-ink-soft">
                      {t("Feats")} +{ft}
                    </span>
                  )}
                </span>

                <span className={cx("text-right tabular-nums", PLACE.total)}>
                  <span className="sr-only">{t("Score")} </span>
                  <strong>{final[a]}</strong>
                </span>
                <span className={cx("text-right font-serif text-2xl leading-none font-bold", PLACE.mod)}>
                  <span aria-hidden>
                    <Modifier value={abilityModifier(final[a])} />
                  </span>
                  <span className="sr-only">{t("modifier {mod}", { mod: fmtMod(abilityModifier(final[a])) })}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      {backgroundAbilities.length === 0 && !hasSpecies && <p className="text-sm text-ink-soft">{t("Choose a background above to add its ability increases.")}</p>}
      {errors.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-md border border-gold/60 bg-gold-wash px-3 py-2 text-sm">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
