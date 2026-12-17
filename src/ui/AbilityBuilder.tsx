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
import { Note, Button, cx, fmtMod, inputClass, Tabs, SelectBox } from "./kit";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ask } from "./confirm";
import { list, msg, t, tn } from "@/i18n";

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

const METHODS: [AbilityMethod, string][] = [
  ["point-buy", msg("Point buy")],
  ["standard-array", msg("Standard array")],
  ["manual", msg("Rolled or manual")],
];

const METHOD_HELP: Record<AbilityMethod, string> = {
  "point-buy": msg(
    "Every score starts at 8 and you spend {budget} points to raise them, up to 15. Higher scores cost more points. Your background (and species) bonuses then go on top, so a score can end above 15.",
  ),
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

  /** Background bonus: cycles +0 -> +1 -> +2 -> +0 for one ability. */
  function cycleBonus(a: Ability) {
    const next = ((gen.backgroundBonus[a] ?? 0) + 1) % 3;
    const bonus = { ...gen.backgroundBonus };
    if (next === 0) delete bonus[a];
    else bonus[a] = next;
    onChange({ ...gen, backgroundBonus: bonus });
  }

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
              <strong className="text-ink">{POINT_BUY_BUDGET - spent}</strong> of {POINT_BUY_BUDGET} points left
            </span>
          </div>
        )}
      </div>
      {notAllowed && <Note tone="warn">{t("Your campaign doesn't use this method. Pick one of the others.")}</Note>}
      <p className="max-w-[68ch] text-sm text-ink-soft">{t(METHOD_HELP[gen.method], { budget: POINT_BUY_BUDGET, array: STANDARD_ARRAY.join(", ") })}</p>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {ABILITIES.map((a) => {
          const step = pointBuyStepCost(gen.base, a);
          const bg = gen.backgroundBonus[a] ?? 0;
          const sp = gen.speciesBonus?.[a] ?? 0;
          const ft = featIncreases[a] ?? 0;
          const parts = [`${gen.base[a]} base`, bg && `+${bg} background`, sp && `+${sp} species`, ft && `+${ft} feats`].filter(Boolean);
          return (
            <div key={a} className="flex flex-col rounded-md border border-line bg-surface px-3 pt-2 pb-3">
              <span className="text-sm font-medium text-ink-soft">{t(ABILITY_NAMES[a])}</span>
              <span className="font-serif text-5xl leading-none font-bold text-ink">
                <span aria-hidden>
                  <Modifier value={abilityModifier(final[a])} />
                </span>
                <span className="sr-only">{t("modifier {mod}", { mod: fmtMod(abilityModifier(final[a])) })}</span>
              </span>
              <span className="mt-1 text-sm">
                Score <strong>{final[a]}</strong>
              </span>
              {parts.length > 1 && <span className="text-xs text-ink-soft">{parts.join(" ")}</span>}
              {uses[a]?.skills.length || uses[a]?.classes.length ? (
                <span className="mt-1.5 text-xs leading-snug text-ink-soft">
                  {uses[a]!.skills.length > 0 && <span className="block">{t("Skills: {list}", { list: uses[a]!.skills.join(", ") })}</span>}
                  {uses[a]!.classes.length > 0 && <span className="block">{t("Key for {list}", { list: uses[a]!.classes.join(", ") })}</span>}
                </span>
              ) : null}

              <div className="mt-2 border-t border-line pt-2">
                {gen.method === "point-buy" && (
                  <div className="flex items-center justify-between gap-1">
                    <Button size="sm" aria-label={t("Lower {ability}", { ability: t(ABILITY_NAMES[a]) })} disabled={gen.base[a] <= 8} onClick={() => setBase(a, gen.base[a] - 1)}>
                      −
                    </Button>
                    <span className="text-center text-sm leading-tight whitespace-nowrap">
                      base {gen.base[a]}
                      {/* Said on the card, not only in a tooltip: point buy stops at 15, bonuses go on top. */}
                      {step === null && <span className="block text-xs text-ink-soft">{t("Highest you can buy")}</span>}
                    </span>
                    <Button
                      size="sm"
                      aria-label={t("Raise {ability}", { ability: t(ABILITY_NAMES[a]) })}
                      disabled={step === null || spent + step > POINT_BUY_BUDGET}
                      title={step === null ? t("15 is the highest score you can buy") : tn(step, "Costs {n} point", "Costs {n} points")}
                      onClick={() => setBase(a, gen.base[a] + 1)}
                    >
                      +
                    </Button>
                  </div>
                )}
                {gen.method === "standard-array" && (
                  <SelectBox
                    aria-label={t("{ability} base score", { ability: t(ABILITY_NAMES[a]) })}
                    value={String(gen.base[a])}
                    onValueChange={(v) => assignArray(a, Number(v))}
                    options={STANDARD_ARRAY.map((v) => ({ value: String(v), label: String(v) }))}
                  />
                )}
                {gen.method === "manual" && (
                  <input
                    className={cx(inputClass, "py-1")}
                    aria-label={t("{ability} base score", { ability: t(ABILITY_NAMES[a]) })}
                    type="number"
                    min={3}
                    max={18}
                    value={gen.base[a]}
                    onChange={(e) => setBase(a, Math.min(18, Math.max(3, Number(e.target.value) || 3)))}
                  />
                )}
                {backgroundAbilities.includes(a) && (
                  <button
                    type="button"
                    onClick={() => cycleBonus(a)}
                    aria-label={t("{ability} background increase, now +{n}", { ability: t(ABILITY_NAMES[a]), n: bg })}
                    className={cx("mt-2 w-full rounded-md border px-2 py-0.5 text-sm", bg ? "border-indigo bg-indigo-wash text-indigo" : "border-dashed border-gold text-ink-soft hover:border-indigo")}
                  >
                    Background +{bg}
                  </button>
                )}
                {speciesChoice?.from.includes(a) && (
                  <button
                    type="button"
                    onClick={() => toggleSpecies(a)}
                    aria-label={t("{ability} species increase, now +{n}", { ability: t(ABILITY_NAMES[a]), n: sp })}
                    className={cx(
                      "mt-2 w-full rounded-md border px-2 py-0.5 text-sm",
                      sp > (speciesRules.fixed[a] ?? 0) ? "border-indigo bg-indigo-wash text-indigo" : "border-dashed border-gold text-ink-soft hover:border-indigo",
                    )}
                  >
                    Species +{sp}
                  </button>
                )}
                {!speciesChoice?.from.includes(a) && (speciesRules.fixed[a] ?? 0) > 0 && <p className="mt-2 text-center text-sm text-ink-soft">Species +{speciesRules.fixed[a]}</p>}
              </div>
            </div>
          );
        })}
      </div>

      {backgroundAbilities.length > 0 ? (
        <p className="max-w-[68ch] text-sm text-ink-soft">
          {t(
            "Your background raises {abilities}: give +2 to one and +1 to another, or +1 to all three. Click a background button to cycle it through +0, +1 and +2. No score can go above 20 this way.",
            { abilities: list(backgroundAbilities.map((a) => t(ABILITY_NAMES[a]))) },
          )}
        </p>
      ) : hasSpecies ? (
        <p className="max-w-[68ch] text-sm text-ink-soft">
          {speciesChoice
            ? t("Your species raises some scores automatically, and lets you add +{amount} to {count} more of your choice (click the species buttons).", {
                amount: speciesChoice.amount,
                count: speciesChoice.count,
              })
            : t("Your species raises some scores automatically.")}
        </p>
      ) : (
        <p className="text-sm text-ink-soft">{t("Choose a background above to add its ability increases.")}</p>
      )}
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
