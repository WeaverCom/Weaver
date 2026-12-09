/**
 * Comparing a character at two levels: what a level-up changed. The earlier level is rebuilt by taking
 * the character's levels in the order they were gained and dropping the later ones; choices tied to
 * later levels (feats) fall away with them, everything else is read through the normal sheet code.
 */
import { levelOrder, totalLevel, withFeats, type Character } from "./character";
import { featSlots } from "./feats";
import { resources } from "./play";
import type { ContentRegistry } from "./registry";
import { deriveSheet } from "./sheet";
import { t } from "../i18n";

/** The character as it was at `level` (1 to current). */
export function characterAtLevel(c: Character, level: number, reg: ContentRegistry): Character {
  const target = Math.max(1, Math.min(level, totalLevel(c)));
  if (target >= totalLevel(c)) return c;
  const order = levelOrder(c).slice(0, target);
  const classes = c.classes
    .map((cl) => {
      const n = order.filter((r) => r === cl.classRef).length;
      const sub = n >= (reg.getKind(cl.classRef, "class")?.subclassLevel ?? 3) ? cl.subclassRef : undefined;
      return { ...cl, level: n, subclassRef: sub };
    })
    .filter((cl) => cl.level > 0);
  const earlier: Character = { ...c, classes, levelLog: order };
  const slotIds = new Set(featSlots(earlier, reg).map((s) => s.id));
  return withFeats(
    earlier,
    c.feats.filter((f) => slotIds.has(f.slot)),
  );
}

export interface CompareRow {
  label: string;
  from: string;
  to: string;
  changed: boolean;
}

export interface LevelComparison {
  rows: CompareRow[];
  /** Features, traits and feats that appear only at the later level, with where they come from. */
  gained: { name: string; source: string }[];
}

export function compareLevels(c: Character, fromLevel: number, toLevel: number, reg: ContentRegistry): LevelComparison {
  const a = characterAtLevel(c, Math.min(fromLevel, toLevel), reg);
  const b = characterAtLevel(c, Math.max(fromLevel, toLevel), reg);
  const sa = deriveSheet(a, reg);
  const sb = deriveSheet(b, reg);
  const rows: CompareRow[] = [];
  const row = (label: string, x: string | number, y: string | number) => rows.push({ label, from: String(x), to: String(y), changed: String(x) !== String(y) });
  row(t("Hit points"), sa.combat.maxHp, sb.combat.maxHp);
  row(t("Proficiency bonus"), `+${sa.header.proficiencyBonus}`, `+${sb.header.proficiencyBonus}`);
  row(t("Armor Class"), sa.combat.ac, sb.combat.ac);
  row(t("Speed"), sa.combat.speed, sb.combat.speed);
  row(t("Initiative"), sa.combat.initiative, sb.combat.initiative);
  sa.abilities.forEach((x, i) =>
    row(x.name, `${x.score} (${x.modifier >= 0 ? "+" : ""}${x.modifier})`, `${sb.abilities[i].score} (${sb.abilities[i].modifier >= 0 ? "+" : ""}${sb.abilities[i].modifier})`),
  );
  const slots = (s: typeof sa) =>
    s.spellcasting.slots.slots
      .map((n, i) => (n ? `${i + 1}: ${n}` : ""))
      .filter(Boolean)
      .join(", ") || "—";
  row(t("Spell slots"), slots(sa), slots(sb));
  for (const src of sb.spellcasting.sources) {
    const before = sa.spellcasting.sources.find((s) => s.ref === src.ref);
    row(t("{source}: cantrips", { source: src.name }), before?.cantrips ?? 0, src.cantrips);
    row(t("{source}: prepared spells", { source: src.name }), before?.prepared ?? 0, src.prepared);
  }
  const ra = resources(a, reg);
  for (const r of resources(b, reg)) row(r.name, ra.find((x) => x.id === r.id)?.max ?? 0, r.max);
  row(t("Hit dice"), sa.combat.hitDice.join(", "), sb.combat.hitDice.join(", "));
  const before = new Set(sa.features.flatMap((g) => g.items.map((f) => `${g.id}|${f.name}`)));
  const gained = sb.features.flatMap((g) => g.items.filter((f) => !before.has(`${g.id}|${f.name}`)).map((f) => ({ name: f.name, source: f.source || g.title })));
  return { rows, gained };
}
