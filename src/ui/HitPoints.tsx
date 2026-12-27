import { abilityModifier, type Character, type HpMethod } from "../core/character";
import { abilityScores } from "../core/modifiers";
import { campaignHpMethods, type Campaign } from "../core/campaign";
import { averageRoll, hitPoints } from "../core/hp";
import type { ContentRegistry } from "../core/registry";
import { rollDie } from "./dice";
import { Button, cx, inputClass, Tabs } from "./kit";
import { msg, t, tn } from "@/i18n";
import { Dices } from "lucide-react";

interface Props {
  character: Character;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
  /** The campaign the character plays in: its GM may allow only some methods. */
  campaign?: Campaign;
}

export const HP_METHOD_NAMES: Record<HpMethod, string> = { average: msg("Fixed average"), rolled: msg("Roll each level"), max: msg("Full hit die") };
const HP_METHOD_HINTS: Record<HpMethod, string> = {
  average: msg("Each level after the first adds the die's average, rounded up. Steady and predictable."),
  rolled: msg("Each level after the first adds a roll of your hit die. Type your roll or use the roll button. Empty rolls count as the average."),
  max: msg("House rule: each level after the first adds the full hit die. Tougher characters; ask your GM first."),
};

export function HitPoints({ character: c, registry, onChange, campaign }: Props) {
  const methods = campaignHpMethods(campaign);
  const hp = hitPoints(c, registry);
  const set = (patch: Partial<Character["hp"]>) => onChange({ ...c, hp: { ...c.hp, ...patch }, updatedAt: new Date().toISOString() });
  const setRoll = (classRef: string, k: number, v: number | undefined) => {
    const rolls = [...(c.hp.rolls[classRef] ?? [])];
    rolls[k] = v as number;
    set({ rolls: { ...c.hp.rolls, [classRef]: rolls } });
  };

  if (c.classes.length === 0) return <p className="text-ink-soft">{t("Take your first class level above to see your hit points.")}</p>;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-6">
        <p className="font-serif leading-none">
          <span className="text-5xl font-bold">{hp.max}</span>
          <span className="ml-2 text-ink-soft">{t("maximum hit points")}</span>
        </p>
        <Tabs label={t("How later levels add hit points")} value={c.hp.method} onChange={(m) => set({ method: m })} options={methods.map((m) => [m, t(HP_METHOD_NAMES[m])] as [HpMethod, string])} />
      </div>
      <p className="max-w-[68ch] text-sm text-ink-soft">
        {t(HP_METHOD_HINTS[c.hp.method])}
        {methods.length < 3 && ` ${t("Your GM chose which methods the campaign uses.")}`}
      </p>

      {c.hp.method === "rolled" &&
        hp.rollSlots
          .filter((s) => s.count > 0)
          .map((s, si) => {
            // The first class's level 1 is always the maximum, so its rolls start at level 2.
            const firstLevel = si === 0 && c.classes[0]?.classRef === s.classRef ? 2 : 1;
            const con = abilityModifier(abilityScores(c, registry).con);
            return (
              <div key={s.classRef} className="flex flex-col gap-2">
                <p className="text-sm font-medium">{tn(s.count, "{class}: {n} roll of a d{die}", "{class}: {n} rolls of a d{die}", { class: s.className, die: s.die })}</p>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2">
                  {Array.from({ length: s.count }, (_, k) => {
                    const v = c.hp.rolls[s.classRef]?.[k];
                    const roll = v ?? averageRoll(s.die);
                    return (
                      <li key={k} className="flex flex-col gap-1 rounded-lg border border-line bg-surface p-2">
                        <span className="text-xs font-semibold text-ink-soft">{t("Level {n}", { n: firstLevel + k })}</span>
                        <span className="flex items-center gap-1">
                          <input
                            type="number"
                            min={1}
                            max={s.die}
                            className={cx(inputClass, "h-9 w-16 py-1")}
                            placeholder={String(averageRoll(s.die))}
                            aria-label={t("{class} level {n} roll", { class: s.className, n: firstLevel + k })}
                            value={v ?? ""}
                            onChange={(e) => setRoll(s.classRef, k, e.target.value ? Math.min(s.die, Math.max(1, Number(e.target.value))) : undefined)}
                          />
                          <Button
                            size="sm"
                            variant="quiet"
                            className="px-2"
                            title={t("Roll a d{n}", { n: s.die })}
                            aria-label={t("Roll a d{n}", { n: s.die })}
                            onClick={() => setRoll(s.classRef, k, rollDie(s.die))}
                          >
                            <Dices />
                          </Button>
                        </span>
                        <span className="text-xs text-ink-soft">{v === undefined ? t("average: +{n} HP", { n: Math.max(1, roll + con) }) : t("+{n} HP", { n: Math.max(1, roll + con) })}</span>
                      </li>
                    );
                  })}
                </ul>
                <p className="text-xs text-ink-soft">{t("Each level adds the roll plus your Constitution modifier ({con}), at least 1.", { con: con >= 0 ? `+${con}` : String(con) })}</p>
              </div>
            );
          })}

      <div className="max-w-md rounded-md border border-line bg-surface">
        <p className="border-b border-line px-3 py-1.5 text-sm font-medium">{t("Where your hit points come from")}</p>
        <ul className="divide-y divide-line">
          {hp.lines.map((l) => (
            <li key={l.label} className="flex justify-between gap-4 px-3 py-1">
              <span>{l.label}</span>
              <span className="font-medium">
                {l.value >= 0 && l !== hp.lines[0] ? "+" : ""}
                {l.value}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <label className="flex flex-wrap items-center gap-2">
        <span>{t("Adjustment")}</span>
        <input type="number" className={cx(inputClass, "w-24")} value={c.hp.adjust} onChange={(e) => set({ adjust: Math.max(-500, Math.min(500, Number(e.target.value) || 0)) })} />
        <span className="text-sm text-ink-soft">{t("For magic items or GM rulings the packs don't cover.")}</span>
      </label>
    </div>
  );
}
