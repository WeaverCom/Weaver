/**
 * Hit points (2024 rules):
 * - Character level 1 (first level of the starting class): max hit die + Con modifier.
 * - Every other level: fixed value (half the die + 1), a roll, or the full die (house rule), + Con modifier, minimum 1 per level.
 * - Plus per-level bonuses from species (Dwarven Toughness) and feats (Tough), plus a manual adjustment.
 */
import { nameFromRef } from "./registry";
import { abilityModifier, totalLevel, type Character } from "./character";
import type { ContentRegistry } from "./registry";
import { abilityScores, collectModifiers, modifierTotal } from "./modifiers";
import { t } from "../i18n";

export const averageRoll = (die: number) => die / 2 + 1;

export interface HpLine {
  label: string;
  value: number;
}

export interface HpResult {
  max: number;
  lines: HpLine[];
  /** Per class: how many rolls are expected (for the rolled method). */
  rollSlots: { classRef: string; className: string; die: number; count: number }[];
}

/** Feats the character has that matter for HP: background feat + chosen options that are feats. */
function featRefs(c: Character, reg: ContentRegistry): string[] {
  const refs = [...c.optionalFeatures.map((o) => o.ref), ...c.feats.map((f) => f.ref)];
  const bg = c.backgroundRef ? reg.getKind(c.backgroundRef, "background") : undefined;
  if (bg?.featRef) refs.push(bg.featRef.includes(":") ? bg.featRef : `${bg.packId}:${bg.featRef}`);
  return refs;
}

export function hitPoints(c: Character, reg: ContentRegistry): HpResult {
  const level = totalLevel(c);
  const con = abilityModifier(abilityScores(c, reg).con);
  const lines: HpLine[] = [];
  const rollSlots: HpResult["rollSlots"] = [];
  let max = 0;

  c.classes.forEach((cl, i) => {
    const def = reg.getKind(cl.classRef, "class");
    const die = def?.hitDie ?? 8;
    const name = def?.name ?? nameFromRef(cl.classRef);
    const startingClass = i === 0;
    const rollCount = startingClass ? cl.level - 1 : cl.level;
    rollSlots.push({ classRef: cl.classRef, className: name, die, count: rollCount });
    let classHp = 0;
    if (startingClass) classHp += Math.max(1, die + con);
    const rolls = c.hp.rolls[cl.classRef] ?? [];
    for (let k = 0; k < rollCount; k++) {
      const gained = c.hp.method === "max" ? die : c.hp.method === "rolled" && rolls[k] ? Math.min(rolls[k], die) : averageRoll(die);
      classHp += Math.max(1, gained + con);
    }
    lines.push({
      label: startingClass
        ? t("{class} {n} (d{die}, max at level 1, Con {con}/level)", { class: name, n: cl.level, die, con: `${con >= 0 ? "+" : ""}${con}` })
        : t("{class} {n} (d{die}, Con {con}/level)", { class: name, n: cl.level, die, con: `${con >= 0 ? "+" : ""}${con}` }),
      value: classHp,
    });
    max += classHp;
  });

  const species = c.speciesRef ? reg.getKind(c.speciesRef, "species") : undefined;
  if (species?.hpBonusPerLevel && level) {
    lines.push({ label: t("{name} (+{n}/level)", { name: species.name, n: species.hpBonusPerLevel }), value: species.hpBonusPerLevel * level });
    max += species.hpBonusPerLevel * level;
  }
  for (const ref of new Set(featRefs(c, reg))) {
    const feat = reg.getKind(ref, "feat");
    if (feat?.hpBonusPerLevel && level) {
      lines.push({ label: t("{name} (+{n}/level)", { name: feat.name, n: feat.hpBonusPerLevel }), value: feat.hpBonusPerLevel * level });
      max += feat.hpBonusPerLevel * level;
    }
  }
  for (const p of modifierTotal(collectModifiers(c, reg), "hp", {}).parts) {
    lines.push({ label: p.source, value: p.value });
    max += p.value;
  }
  if (c.hp.adjust) {
    lines.push({ label: t("Adjustment"), value: c.hp.adjust });
    max += c.hp.adjust;
  }
  return { max: Math.max(level ? 1 : 0, max), lines, rollSlots };
}
