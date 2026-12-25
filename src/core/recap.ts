/**
 * A session recap written from what the characters' devices already know: level, hit points, what was
 * spent, conditions, and the notable things from the activity log. The GM drops it into the session notes.
 */
import { nameFromRef } from "./registry";
import type { ActivityEvent } from "./activity";
import { totalLevel, type Character } from "./character";
import { currentHp, resources } from "./play";
import type { ContentRegistry } from "./registry";
import { spellSlots } from "./spellcasting";
import { t } from "../i18n";

/** Events worth retelling: not every roll or slot click. */
const NOTABLE: ActivityEvent["kind"][] = ["damage", "heal", "short-rest", "long-rest", "condition", "exhaustion", "inspiration", "death-save", "concentration", "cast"];

export function characterRecap(c: Character, reg: ContentRegistry, describe: (e: ActivityEvent) => string, since?: string): string {
  const level = totalLevel(c);
  const classes = c.classes.map((cl) => `${reg.get(cl.classRef)?.name ?? nameFromRef(cl.classRef)} ${cl.level}`).join(" / ");
  const lines = [`**${c.name}**${level ? ` (${classes})` : ""}${c.status !== "active" ? ` — ${c.status === "dead" ? t("dead") : t("retired")}` : ""}`];
  if (level) {
    const hp = currentHp(c, reg);
    lines.push(`- ${t("Hit points")}: ${hp.current}/${hp.max}${hp.temp ? ` (+${hp.temp})` : ""}`);
    const slots = spellSlots(c, reg);
    const left = slots.slots.map((max, i) => (max ? `${i + 1}: ${max - Math.min(max, c.play.slotsUsed[i] ?? 0)}/${max}` : "")).filter(Boolean);
    if (left.length) lines.push(`- ${t("Spell slots left")}: ${left.join(", ")}`);
    const spent = resources(c, reg)
      .filter((r) => r.used > 0)
      .map((r) => `${r.name} ${r.max - r.used}/${r.max}`);
    if (spent.length) lines.push(`- ${t("Used up")}: ${spent.join(", ")}`);
    if (c.play.conditions.length) lines.push(`- ${t("Conditions")}: ${c.play.conditions.map((x) => reg.get(x)?.name ?? x).join(", ")}`);
    if (c.play.exhaustion) lines.push(`- ${t("Exhaustion")}: ${c.play.exhaustion}`);
  }
  const events = c.log.filter((e) => NOTABLE.includes(e.kind) && (!since || e.at > since)).slice(-6);
  for (const e of events) lines.push(`- ${describe(e)}`);
  return lines.join("\n");
}

export function partyRecap(party: Character[], reg: ContentRegistry, describe: (e: ActivityEvent) => string, since?: string): string {
  return party.map((c) => characterRecap(c, reg, describe, since)).join("\n\n");
}
