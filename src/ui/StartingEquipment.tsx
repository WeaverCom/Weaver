import { useState } from "react";
import type { Character } from "../core/character";
import { rollDie } from "./dice";
import {
  choiceKey,
  CUSTOM_PICK,
  choiceOptions,
  COIN_NAMES,
  rollStartingGold,
  takeStartingGold,
  coinsText,
  equipmentSources,
  itemByName,
  purseInGold,
  skipStartingEquipment,
  takeStartingEquipment,
  undoStartingEquipment,
  type EquipmentSource,
} from "../core/equipment";
import type { ContentRegistry } from "../core/registry";
import { blurb } from "./EntityDetail";
import { Button, cx, inputClass, SelectBox } from "./kit";
import { list, t } from "@/i18n";
import { txName } from "@/i18n/content";

/** Select value for "write my own" in an of-your-choice slot. */
const OWN = "__own__";

interface Props {
  character: Character;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
}

/** Starting gear from the first class and the background: pick an option, see what's in it, add it in one click. */
export function StartingEquipment({ character: c, registry, onChange }: Props) {
  const sources = equipmentSources(c, registry);
  if (sources.length === 0) return null;
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {sources.map((s) => (
        <SourceCard key={s.ref} s={s} c={c} registry={registry} onChange={onChange} />
      ))}
      {sources.some((s) => s.gold && !s.taken) && <GoldRoll sources={sources} c={c} onChange={onChange} />}
    </div>
  );
}

function SourceCard({ s, c, registry, onChange }: { s: EquipmentSource; c: Character; registry: ContentRegistry; onChange: (c: Character) => void }) {
  const [picks, setPicks] = useState<string[]>(() => s.groups.map((g) => g.options[0].label));
  /** Items picked for "of your choice" slots (defaults to the first fitting item). */
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const from = registry.get(s.ref);
  const name = from ? txName(from) : s.name;
  const title = s.kind === "class" ? t("Your class: {name}", { name }) : t("Your background: {name}", { name });

  if (s.taken) {
    const skipped = s.taken.picks[0] === "skip";
    return (
      <div className="rounded-lg border border-line bg-surface p-4">
        <p className="text-sm text-ink-soft">{title}</p>
        <p className="mt-1 font-medium">
          {skipped
            ? t("You chose not to take this equipment.")
            : s.taken.picks[0] === "gold"
              ? t("You rolled {coins} instead of equipment.", { coins: coinsText(s.taken.coins) })
              : s.taken.coins
                ? t("Added option {option} to your gear, plus {coins}.", { option: list(s.taken.picks.filter(Boolean)), coins: coinsText(s.taken.coins) })
                : t("Added option {option} to your gear.", { option: list(s.taken.picks.filter(Boolean)) })}
        </p>
        <Button size="sm" variant="quiet" className="mt-2 -ml-2" onClick={() => onChange(undoStartingEquipment(c, s))}>
          {skipped ? t("Choose it after all") : t("Undo and choose again")}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-gold/60 bg-surface p-4">
      <div>
        <p className="text-sm text-ink-soft">{title}</p>
        <p className="font-serif text-xl font-bold">{t("Starting equipment")}</p>
        {s.groups.some((g) => g.options.length > 1) && (
          <p className="text-sm text-ink-soft">
            {s.groups.filter((g) => g.options.length > 1).length > 1 ? t("Pick one option in each part.") : t("Pick one option.")}
            {s.groups.some((g) => g.options.some((o) => o.items.length === 0 && o.coins > 0)) && ` ${t("The gold-only option lets you buy your own gear instead.")}`}
          </p>
        )}
      </div>
      {s.groups.map((g, gi) => (
        // biome-ignore lint/a11y/useAriaPropsSupportedByRole: the role is always set (radiogroup or group)
        <div
          key={gi}
          role={g.options.length > 1 ? "radiogroup" : "group"}
          aria-label={s.groups.length > 1 ? t("Part {n} of {total}", { n: gi + 1, total: s.groups.length }) : undefined}
          className={cx("flex flex-col gap-2", s.groups.length > 1 && gi > 0 && "border-t border-line pt-3")}
        >
          {s.groups.length > 1 && (
            <p className="text-xs font-bold text-ink-soft">
              {g.options.length === 1 ? t("Part {n} of {total}: you get this", { n: gi + 1, total: s.groups.length }) : t("Part {n} of {total}", { n: gi + 1, total: s.groups.length })}
            </p>
          )}
          {g.options.map((o) => {
            const on = g.options.length === 1 || picks[gi] === o.label;
            return (
              <label
                key={o.label || "only"}
                className={cx("flex cursor-pointer gap-3 rounded-md border p-3", on ? "border-indigo bg-indigo-wash" : "border-line hover:border-indigo", g.options.length === 1 && "cursor-default")}
              >
                {g.options.length > 1 && <input type="radio" className="mt-1 size-4" name={`${s.ref}-${gi}`} checked={on} onChange={() => setPicks(picks.map((p, i) => (i === gi ? o.label : p)))} />}
                <span className="min-w-0">
                  {o.label && <span className="block text-sm font-bold">{t("Option {label}", { label: o.label })}</span>}
                  {o.items.length === 0 && o.coins > 0 ? (
                    <span className="block">{t("Only gold: {coins} to buy your own gear", { coins: coinsText(o.coins) })}</span>
                  ) : (
                    <span className="block">
                      {o.items.map((it) => `${it.quantity > 1 && !it.choice ? `${it.quantity} × ` : ""}${it.name}`).join(", ")}
                      {o.coins > 0 && `, ${t("and {coins}", { coins: coinsText(o.coins) })}`}
                    </span>
                  )}
                  {on && o.items.some((it) => !it.choice && itemByName(it.name, registry)) && (
                    <span className="mt-1 block text-xs text-ink-soft">
                      {o.items
                        .map((it) => (it.choice ? undefined : itemByName(it.name, registry)))
                        .filter((d): d is NonNullable<typeof d> => !!d && !!(d.weapon || d.armor))
                        .map((d) => `${d.name}: ${blurb(d)}`)
                        .slice(0, 3)
                        .join(" · ")}
                    </span>
                  )}
                  {on &&
                    o.items.map((it, ii) => {
                      const fits = it.choice ? choiceOptions(it.choiceOf, registry) : [];
                      if (fits.length === 0) return null;
                      return Array.from({ length: it.quantity }, (_, k) => {
                        const key = choiceKey(gi, ii, k);
                        return (
                          <span key={key} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                            <span className="text-ink-soft">{it.quantity > 1 ? t("Choice {n}:", { n: k + 1 }) : t("Your choice:")}</span>
                            <SelectBox
                              size="sm"
                              className="w-auto"
                              aria-label={`${it.name}${it.quantity > 1 ? ` ${k + 1}` : ""}`}
                              value={(chosen[key] ?? "").startsWith(CUSTOM_PICK) ? OWN : (chosen[key] ?? fits[0].ref)}
                              onValueChange={(v) => setChosen({ ...chosen, [key]: v === OWN ? CUSTOM_PICK : v })}
                              options={[
                                ...fits.map((f) => ({ value: f.ref, label: `${f.name}${f.weapon ? ` (${f.weapon.damage} ${f.weapon.damageType})` : ""}` })),
                                { value: OWN, label: t("Write my own…") },
                              ]}
                            />
                            {(chosen[key] ?? "").startsWith(CUSTOM_PICK) && (
                              <>
                                <input
                                  className={cx(inputClass, "w-48")}
                                  placeholder={t("Name your item")}
                                  aria-label={t("Name your item")}
                                  maxLength={120}
                                  value={chosen[key].slice(CUSTOM_PICK.length)}
                                  onChange={(e) => setChosen({ ...chosen, [key]: CUSTOM_PICK + e.target.value })}
                                />
                                <span className="text-xs text-ink-soft">{t("Your GM checks it.")}</span>
                              </>
                            )}
                          </span>
                        );
                      });
                    })}
                </span>
              </label>
            );
          })}
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          disabled={Object.values(chosen).some((v) => v === CUSTOM_PICK || (v.startsWith(CUSTOM_PICK) && !v.slice(CUSTOM_PICK.length).trim()))}
          onClick={() => {
            // Every "of your choice" slot of the picked options, with the shown default when untouched.
            const all: Record<string, string> = {};
            s.groups.forEach((g, gi) => {
              const o = g.options.length === 1 ? g.options[0] : g.options.find((x) => x.label === picks[gi]);
              o?.items.forEach((it, ii) => {
                const fits = it.choice ? choiceOptions(it.choiceOf, registry) : [];
                for (let k = 0; k < it.quantity && fits.length; k++) all[choiceKey(gi, ii, k)] = chosen[choiceKey(gi, ii, k)] ?? fits[0].ref;
              });
            });
            onChange(takeStartingEquipment(c, s, picks, registry, all));
          }}
        >
          {t("Add to my equipment")}
        </Button>
        <Button variant="quiet" onClick={() => onChange(skipStartingEquipment(c, s))}>
          {t("Skip")}
        </Button>
      </div>
    </div>
  );
}

/** The coin purse: one field per coin, with the total in gold. */
export function CoinPurse({ character: c, onChange }: { character: Character; onChange: (c: Character) => void }) {
  return (
    <div className="@container rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-serif text-xl font-bold">{t("Money")}</p>
        <p className="text-sm text-ink-soft">{t("Worth {amount} gold in total", { amount: purseInGold(c.coins).toLocaleString(undefined, { maximumFractionDigits: 2 }) })}</p>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 @sm:grid-cols-5">
        {COIN_NAMES.map(([k, label]) => (
          <label key={k} className="flex flex-col gap-1">
            <span className="text-xs text-ink-soft">
              {t(label)} ({t(k.toUpperCase())})
            </span>
            <input
              type="number"
              min={0}
              className={cx(inputClass, "px-2", k === "gp" && "font-bold")}
              value={c.coins[k]}
              onChange={(e) => onChange({ ...c, coins: { ...c.coins, [k]: Math.max(0, Math.floor(Number(e.target.value) || 0)) }, updatedAt: new Date().toISOString() })}
            />
          </label>
        ))}
      </div>
      <p className="mt-2 text-xs text-ink-soft">{t("1 platinum = 10 gold, 1 gold = 10 silver = 100 copper. Electrum is worth half a gold piece.")}</p>
    </div>
  );
}

/** 2014 rules: roll for gold instead of taking the class and background equipment. */
function GoldRoll({ sources, c, onChange }: { sources: EquipmentSource[]; c: Character; onChange: (c: Character) => void }) {
  const gold = sources.find((s) => s.kind === "class")!.gold!;
  const [result, setResult] = useState<{ dice: number[]; gp: number } | null>(null);
  const [typed, setTyped] = useState("");
  const formula = `${gold.count}d${gold.die}${gold.multiplier > 1 ? ` × ${gold.multiplier}` : ""}`;
  return (
    <div className="rounded-lg border border-dashed border-line bg-surface p-4 xl:col-span-2">
      <p className="font-serif text-lg font-bold">{t("Or roll for gold instead")}</p>
      <p className="text-sm text-ink-soft">{t("Skip both the class and background equipment and buy your own gear with {formula} gold pieces.", { formula })}</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <Button onClick={() => setResult(rollStartingGold(gold, rollDie))}>{result ? t("Roll again") : t("Roll {formula}", { formula })}</Button>
        <span className="flex items-center gap-1.5 text-sm">
          {t("or type the dice total")}
          <input
            type="number"
            min={gold.count}
            max={gold.count * gold.die}
            aria-label={t("Total of your {count}d{die}", { count: gold.count, die: gold.die })}
            className={cx(inputClass, "w-20")}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          <Button
            size="sm"
            disabled={!(Number(typed) >= gold.count && Number(typed) <= gold.count * gold.die)}
            onClick={() => {
              const n = Math.round(Number(typed));
              setResult({ dice: [n], gp: n * gold.multiplier });
              setTyped("");
            }}
          >
            {t("Use my roll")}
          </Button>
        </span>
        {result && (
          <>
            <span>
              {t("Rolled {dice}", { dice: `${result.dice.join(" + ")}${gold.multiplier > 1 ? ` × ${gold.multiplier}` : ""}` })} = <strong>{coinsText(result.gp * 100)}</strong>
            </span>
            <Button variant="primary" onClick={() => onChange(takeStartingGold(c, sources, result.gp))}>
              {t("Take {coins}", { coins: coinsText(result.gp * 100) })}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
