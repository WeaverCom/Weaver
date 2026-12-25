/**
 * What a character has "on" right now, gathered in one place: the spell being concentrated on, conditions,
 * exhaustion, Heroic Inspiration, temporary hit points, worn and wielded gear, attuned items, bonuses in
 * effect (each with where it comes from), and what has been spent. Nothing is specific to one class or pack.
 */
import { nameFromRef } from "./registry";
import type { Character } from "./character";
import { collectModifiers, describeModifier } from "./modifiers";
import { resources } from "./play";
import type { ContentRegistry } from "./registry";
import { spellSlots } from "./spellcasting";
import { t } from "../i18n";

export interface ActiveItem {
  /** What is active ("Hold Person", "Poisoned", "Chain Mail"). */
  name: string;
  /** Short extra: where it comes from, or how much is left. */
  detail?: string;
  /** Pack entry behind the name, to open its rules text. */
  ref?: string;
}

export interface ActiveGroup {
  id: "concentration" | "conditions" | "state" | "gear" | "bonuses" | "spent";
  title: string;
  items: ActiveItem[];
}

export function activeEffects(c: Character, reg: ContentRegistry): ActiveGroup[] {
  const groups: ActiveGroup[] = [];
  const add = (id: ActiveGroup["id"], title: string, items: ActiveItem[]) => items.length && groups.push({ id, title, items });

  const conc = c.play.concentration ? reg.get(c.play.concentration) : undefined;
  add("concentration", t("Concentrating on"), conc ? [{ name: conc.name, ref: conc.ref }] : c.play.concentration ? [{ name: c.play.concentration }] : []);

  add(
    "conditions",
    t("Conditions"),
    c.play.conditions.map((ref) => ({ name: reg.get(ref)?.name ?? nameFromRef(ref), ...(reg.get(ref) ? { ref } : {}) })),
  );

  const state: ActiveItem[] = [];
  if (c.play.heroicInspiration) state.push({ name: t("Heroic Inspiration") });
  if (c.play.hpTemp > 0) state.push({ name: t("Temporary hit points"), detail: String(c.play.hpTemp) });
  if (c.play.exhaustion > 0) state.push({ name: t("Exhaustion"), detail: t("level {n}", { n: c.play.exhaustion }) });
  if (c.play.hpCurrent === 0) state.push({ name: t("Down at 0 hit points") });
  add("state", t("Your state"), state);

  const gear: ActiveItem[] = [];
  for (const e of c.inventory) {
    if (!e.equipped) continue;
    const def = e.ref ? reg.get(e.ref) : undefined;
    const needsAttunement = def?.kind === "item" && def.attunement !== false;
    gear.push({
      name: e.name || def?.name || t("your own item"),
      ...(e.ref && def ? { ref: e.ref } : {}),
      detail: needsAttunement ? (e.attuned ? t("worn or held, attuned") : t("worn or held, not attuned: its bonuses are off")) : t("worn or held"),
    });
  }
  add("gear", t("Worn and held"), gear);

  // Bonuses that apply right now, with their source. Item bonuses already show up under gear's source.
  const bonuses = collectModifiers(c, reg).map((m) => ({
    name: describeModifier(m.modifier),
    detail: m.modifier.note && !m.source.includes(m.modifier.note) ? `${m.source}: ${m.modifier.note}` : m.source,
  }));
  add("bonuses", t("Bonuses in effect"), bonuses);

  const spent: ActiveItem[] = [];
  const slots = spellSlots(c, reg);
  slots.slots.forEach((max, i) => {
    const used = Math.min(max, c.play.slotsUsed[i] ?? 0);
    if (used > 0) spent.push({ name: t("Level {n} spell slots", { n: i + 1 }), detail: t("{left} of {max} left", { left: max - used, max }) });
  });
  if (slots.pact && c.play.pactSlotsUsed > 0) spent.push({ name: t("Pact slots"), detail: t("{left} of {max} left", { left: slots.pact.count - c.play.pactSlotsUsed, max: slots.pact.count }) });
  for (const r of resources(c, reg)) if (r.used > 0) spent.push({ name: r.name, detail: t("{left} of {max} left", { left: r.max - r.used, max: r.max }) });
  add("spent", t("Used up"), spent);
  return groups;
}
