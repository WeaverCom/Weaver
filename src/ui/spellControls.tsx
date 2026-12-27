/** Casting a spell in Play: what it rolls at the level it's cast, the slot to use, and the button that spends it. */
import { useState } from "react";
import { Dices } from "lucide-react";
import type { Character } from "../core/character";
import { withEvents } from "../core/activity";
import { trackSpell } from "../core/durations";
import { freeCastId, resources, setPlay, togglePactSlot, toggleSlot } from "../core/play";
import { proficiencyBonus, totalLevel } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import { spellSlots } from "../core/spellcasting";
import { spellRoll } from "../core/spellRolls";
import type { PlaySpell } from "../core/turn";
import { msg, t } from "@/i18n";
import { tx, txName } from "@/i18n/content";
import { ask } from "./confirm";
import { rollDice, rollTest } from "./DiceTray";
import { Button, cx, fmtMod } from "./kit";

/** The core rules' damage types, so they're translated. A pack may use others. */
export const DAMAGE_TYPES = [
  msg("acid"),
  msg("all"),
  msg("bludgeoning"),
  msg("cold"),
  msg("fire"),
  msg("force"),
  msg("lightning"),
  msg("necrotic"),
  msg("piercing"),
  msg("poison"),
  msg("psychic"),
  msg("radiant"),
  msg("slashing"),
  msg("thunder"),
];

/** A small button that rolls dice into the tray. */
export function RollButton({ label, onRoll }: { label: string; onRoll: () => void }) {
  return (
    <button
      type="button"
      onClick={onRoll}
      className="inline-flex h-7 items-center gap-1.5 rounded-full border border-indigo/40 bg-indigo-wash/60 px-2.5 text-sm font-medium text-indigo transition-colors hover:border-indigo hover:bg-indigo-wash"
    >
      <Dices aria-hidden className="size-3.5" /> {label}
    </button>
  );
}

type How = { slot: number } | { pact: true } | { ritual: true } | { free: true } | { uses: string };

/** The character after casting: the slot spent, concentration moved, its duration tracked. Undefined when the player thinks better of it. */
async function castSpell(c: Character, registry: ContentRegistry, sp: PlaySpell, how: How): Promise<Character | undefined> {
  const { slots, pact } = spellSlots(c, registry);
  const current = c.play.concentration;
  if (sp.def.concentration && current && current !== sp.ref) {
    const other = registry.get(current);
    const go = await ask({
      title: t("Stop concentrating on {spell}?", { spell: other ? txName(other) : t("your spell") }),
      body: t("You can concentrate on one spell at a time. Casting {spell} ends the other one.", { spell: txName(sp.def) }),
      action: t("Cast {spell}", { spell: txName(sp.def) }),
    });
    if (!go) return undefined;
  }
  let next = c;
  if ("slot" in how) next = toggleSlot(next, how.slot, true, registry, { quiet: true });
  if ("pact" in how) next = togglePactSlot(next, true, registry, { quiet: true });
  if ("uses" in how) next = setPlay(next, { resourcesUsed: { ...next.play.resourcesUsed, [how.uses]: (next.play.resourcesUsed[how.uses] ?? 0) + 1 } });
  const left = "slot" in how ? (slots[how.slot - 1] ?? 0) - (next.play.slotsUsed[how.slot - 1] ?? 0) : (pact?.count ?? 0) - next.play.pactSlotsUsed;
  next = withEvents(next, [
    {
      kind: "cast",
      ref: sp.ref,
      name: sp.def.name,
      detail: "slot" in how ? "slot" : "pact" in how ? "pact" : "ritual" in how ? "ritual" : "free",
      ...("slot" in how ? { level: how.slot, left } : "pact" in how ? { level: pact?.level, left } : {}),
    },
  ]);
  if (sp.def.concentration) next = setPlay(next, { concentration: sp.ref });
  return trackSpell(next, sp.def);
}

export function SpellControls({ sp, c, registry, onChange }: { sp: PlaySpell; c: Character; registry: ContentRegistry; onChange: (c: Character) => void }) {
  const { slots, pact } = spellSlots(c, registry);
  const def = sp.def;
  const name = tx(def).name;
  // Casts it gets without a slot (a lineage's spells) go first: they cost nothing else.
  const free = resources(c, registry).find((r) => r.id === freeCastId(sp.ref) && r.used < r.max);
  const ways = [
    ...(free ? [{ id: "free", level: def.level, how: { uses: free.id } as How }] : []),
    ...slots.flatMap((max, i) => (i + 1 >= def.level && max > (c.play.slotsUsed[i] ?? 0) ? [{ id: String(i + 1), level: i + 1, how: { slot: i + 1 } as How }] : [])),
    ...(pact && pact.level >= def.level && pact.count > c.play.pactSlotsUsed ? [{ id: "pact", level: pact.level, how: { pact: true } as How }] : []),
  ];
  const [picked, setPicked] = useState("");
  const way = def.level > 0 ? (ways.find((w) => w.id === picked) ?? ways[0]) : undefined;
  const level = totalLevel(c);
  const modifier = sp.attackBonus === undefined ? 0 : sp.attackBonus - proficiencyBonus(Math.max(1, level));
  const roll = spellRoll(def, { slot: way?.level ?? def.level, level }, modifier);
  const cast = async (how: How) => {
    const next = await castSpell(c, registry, sp, how);
    if (next) onChange(next);
  };
  const effect = roll.effect;
  const wayName = (w: (typeof ways)[number]) =>
    w.id === "free" ? t("No slot, {n} left", { n: free!.max - free!.used }) : w.id === "pact" ? t("Pact slot, level {n}", { n: w.level }) : t("Level {n} slot", { n: w.level });
  return (
    <div className="flex flex-col gap-2">
      {(roll.attack || roll.save || effect) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {roll.attack && sp.attackBonus !== undefined && (
            <RollButton
              label={t("Attack {bonus}", { bonus: fmtMod(sp.attackBonus) })}
              onRoll={() =>
                rollTest(t("{name}: attack", { name }), sp.attackBonus!, {
                  about: { kind: "attack" },
                  ...(effect && !effect.heals ? { critDamage: { label: t("{name}: critical damage", { name }), formula: effect.formula } } : {}),
                })
              }
            />
          )}
          {roll.save && sp.saveDc !== undefined && (
            <span className="rounded-full bg-sunken px-2.5 py-0.5 text-sm font-medium">{t("{ability} save, DC {dc}", { ability: roll.save.toUpperCase(), dc: sp.saveDc })}</span>
          )}
          {effect && (
            <RollButton
              label={`${effect.heals ? t("Heal {dice}", { dice: effect.text }) : t("Damage {dice}", { dice: effect.text })}${effect.type ? ` ${t(effect.type)}` : ""}`}
              onRoll={() => rollDice(effect.heals ? t("{name}: healing", { name }) : t("{name}: damage", { name }), effect.formula)}
            />
          )}
        </div>
      )}
      {def.level === 0 ? (
        def.concentration && (
          <Button size="sm" variant="quiet" className="self-start" onClick={() => cast({ free: true })}>
            {t("Start concentrating")}
          </Button>
        )
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {way && (
            <Button size="sm" variant="primary" onClick={() => cast(way.how)}>
              {t("Cast")}
            </Button>
          )}
          {ways.length > 1 && (
            <span role="radiogroup" aria-label={t("Slot level for {name}", { name })} className="inline-flex rounded-lg bg-sunken p-0.5">
              {ways.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  role="radio"
                  aria-checked={w === way}
                  aria-label={wayName(w)}
                  title={wayName(w)}
                  onClick={() => setPicked(w.id)}
                  className={cx("min-w-7 rounded-md px-1.5 py-0.5 text-sm font-semibold max-md:min-w-8 max-md:py-1", w === way ? "bg-card text-indigo shadow-xs" : "text-ink-soft hover:text-ink")}
                >
                  {w.id === "free" ? t("No slot") : w.id === "pact" ? t("Pact") : w.level}
                </button>
              ))}
            </span>
          )}
          {def.ritual && (
            <Button size="sm" variant="quiet" onClick={() => cast({ ritual: true })} title={t("Takes 10 minutes longer, no slot")}>
              {t("Ritual")}
            </Button>
          )}
          {!way && !def.ritual && <span className="text-sm text-madder">{t("No slots left")}</span>}
        </div>
      )}
    </div>
  );
}
