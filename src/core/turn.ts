/**
 * What a character can do on a turn, worked out from its content: basic actions (rule entries from
 * packs), attacks, every feature/trait/feat (classified by its own rules text, e.g. "As a Bonus
 * Action"), and spells (by casting time). Nothing here is specific to one class or pack.
 */
import type { Character } from "./character";
import { masteryRule } from "./masteries";
import { ammoFor, resources, type Ammo, type ResourceState } from "./play";
import type { ContentRegistry, IndexedEntity } from "./registry";
import { deriveSheet } from "./sheet";
import { slotRecoveries, type SlotRecovery } from "./slotRecovery";
import { castingSources, chosenSpells, grantedSpells, spellChoiceSlots } from "./spellcasting";
import { t } from "../i18n";

export type Timing = "action" | "bonus" | "reaction" | "other" | "passive";

export const TIMING_LABELS: Record<Timing, string> = {
  action: "Actions",
  bonus: "Bonus actions",
  reaction: "Reactions",
  other: "Other timing",
  passive: "Always on",
};

/** Phrases that say how a feature is used, in 2024 and 2014 wording. The earliest one in the text wins. */
const PATTERNS: [Timing, RegExp][] = [
  ["reaction", /\b(?:as a|take a|use (?:a|your)|spend (?:a|your)|expend (?:a|your)) reaction\b/i],
  ["bonus", /\b(?:as a|take a|use (?:a|your)|spend (?:a|your)) bonus action\b/i],
  ["action", /\b(?:as an?|take an?|use (?:an|your)) (?:magic |utilize |attack |study |influence )?action\b|\btake the [A-Z][a-z]+ action\b|\b(?:Magic|Utilize|Study|Influence) action\b/],
];

/** How a feature is used, read from its rules text. "passive" when it never says. */
export function timingOfText(text: string): Timing {
  let best: [Timing, number] | null = null;
  for (const [timing, re] of PATTERNS) {
    const m = re.exec(text);
    if (m && (!best || m.index < best[1])) best = [timing, m.index];
  }
  return best ? best[0] : "passive";
}

/** How a spell is cast, from its casting time ("1 action", "Action", "1 bonus action", "1 reaction, which you take when..."). */
export function timingOfCastingTime(castingTime: string | undefined): Timing {
  const t = (castingTime ?? "").toLowerCase();
  if (t.includes("bonus")) return "bonus";
  if (t.includes("reaction")) return "reaction";
  if (/^(?:1 )?action\b/.test(t)) return "action";
  return "other";
}

/** How a rule entry's `time` reads ("Action", "Bonus Action", "Reaction"...). */
function timingOfRuleTime(time: string | undefined): Timing {
  const t = (time ?? "").toLowerCase();
  if (t.includes("bonus")) return "bonus";
  if (t.includes("reaction")) return "reaction";
  if (t.includes("action")) return "action";
  return "other";
}

export interface PlaySpell {
  ref: string;
  def: IndexedEntity<"spell">;
  /** Where it comes from (class, subclass, species, feat). */
  source: string;
  how: "cantrip" | "prepared" | "always" | "chosen";
  /** Spellcasting ability numbers of the source, when it's a class or subclass. */
  saveDc?: number;
  attackBonus?: number;
}

/** Every spell the character can cast right now: cantrips, prepared, always-prepared and extra picks. */
export function characterSpells(c: Character, reg: ContentRegistry): PlaySpell[] {
  const out: PlaySpell[] = [];
  const seen = new Set<string>();
  const sources = castingSources(c, reg);
  const push = (ref: string, source: string, how: PlaySpell["how"], nums?: { saveDc: number; attackBonus: number }) => {
    const def = reg.getKind(ref, "spell");
    if (!def || seen.has(ref)) return;
    seen.add(ref);
    out.push({ ref, def, source, how, ...(nums ? { saveDc: nums.saveDc, attackBonus: nums.attackBonus } : {}) });
  };
  for (const s of sources) {
    for (const sp of chosenSpells(c, s, "cantrip")) push(sp.ref, s.name, "cantrip", s);
    for (const sp of chosenSpells(c, s, "prepared")) push(sp.ref, s.name, "prepared", s);
  }
  const fallback = sources[0];
  for (const g of grantedSpells(c, reg)) push(g.ref, g.source, "always", fallback);
  for (const slot of spellChoiceSlots(c, reg)) for (const ref of slot.chosen) push(ref, slot.source, "chosen", fallback);
  return out.sort((a, b) => a.def.level - b.def.level || a.def.name.localeCompare(b.def.name));
}

export interface TurnOption {
  key: string;
  name: string;
  timing: Timing;
  kind: "basic" | "attack" | "feature" | "spell";
  /** Where it comes from: a class, species, feat, item, or "Basic rules". */
  source: string;
  description: string;
  /** Short facts shown next to the name (to-hit and damage, casting time, uses). */
  facts?: string;
  /** A limited-use counter this option spends, when one matches by name. */
  resource?: ResourceState;
  /** A counter this option gives back when a spell slot is expended (Font of Inspiration). */
  regain?: ResourceState;
  spell?: PlaySpell;
  /** Attack bonus and damage, for weapon attacks (lets Play roll them). */
  attack?: { bonus: number; damage: string; critFrom?: number };
  /** Dice a feature rolls (Sneak Attack). */
  dice?: string;
  /** What the weapon shoots, as carried; empty when there's none left. */
  ammo?: Ammo[];
  /** Spell slots this option gives back (Arcane Recovery). */
  recover?: SlotRecovery;
}

/** Matches a feature to the counter it spends: same name first, then a counter its own text names ("expend 1 Focus Point"). */
function resourceFor(name: string, text: string, list: ResourceState[]): ResourceState | undefined {
  const lower = name.toLowerCase();
  const body = text.toLowerCase();
  const stem = (n: string) => n.toLowerCase().replace(/s$/, "");
  return (
    list.find((r) => r.name.toLowerCase() === lower) ??
    list.find((r) => lower.includes(stem(r.name)) || stem(r.name).includes(lower)) ??
    list.find((r) => r.name.length > 4 && body.includes(stem(r.name)))
  );
}

/** "expend a spell slot ... to regain one expended use of Bardic Inspiration" -> the name of that counter. */
export function slotRegainTarget(text: string): string | undefined {
  const m = /expend (?:a|one) spell slot[^.]{0,80}?\bregain (?:one )?(?:expended )?use of (?:your )?([A-Z][A-Za-z' ]+?)(?:[.,;)]|$)/i.exec(text);
  return m?.[1]?.trim();
}

/** Everything the character can do, each with how it's used. */
export function turnOptions(c: Character, reg: ContentRegistry): TurnOption[] {
  const sheet = deriveSheet(c, reg);
  const res = resources(c, reg);
  const out: TurnOption[] = [];

  for (const a of sheet.attacks) {
    const ammo = ammoFor(c, a.id, reg);
    const mastery = a.mastery ? masteryRule(a.mastery, reg) : undefined;
    out.push({
      key: `attack:${a.id}`,
      name: a.name,
      timing: "action",
      kind: "attack",
      source: t("Attack action"),
      description: [a.notes.join(". "), mastery && `**${mastery.name}.** ${mastery.description}`].filter(Boolean).join("\n\n"),
      facts: t("{bonus} to hit, {damage}", { bonus: `${a.attackBonus >= 0 ? "+" : ""}${a.attackBonus}`, damage: a.damage }),
      attack: { bonus: a.attackBonus, damage: a.damage, ...(a.critFrom ? { critFrom: a.critFrom } : {}) },
      ...(ammo ? { ammo } : {}),
    });
  }

  const recoveries = slotRecoveries(c, reg);
  for (const g of sheet.features) {
    for (const f of g.items) {
      const timing = timingOfText(f.description);
      const target = slotRegainTarget(f.description);
      const regain = target ? res.find((r) => r.name.toLowerCase() === target.toLowerCase()) : undefined;
      const recover = recoveries.find((r) => r.id === `${g.id.slice(g.id.indexOf(":") + 1)}:${f.name}`);
      out.push({
        key: `feature:${g.id}:${f.name}`,
        name: f.name,
        // Sneak Attack and its like join an attack: listed, so their dice are at hand.
        timing: (regain || recover || f.dice) && timing === "passive" ? "other" : timing,
        kind: "feature",
        source: f.source,
        description: f.description,
        ...(f.dice ? { dice: f.dice } : {}),
        resource: regain ? undefined : resourceFor(f.name, f.description, res),
        ...(regain ? { regain } : {}),
        ...(recover ? { recover } : {}),
      });
    }
  }

  for (const sp of characterSpells(c, reg)) {
    const d = sp.def;
    out.push({
      key: `spell:${sp.ref}`,
      name: d.name,
      timing: timingOfCastingTime(d.castingTime),
      kind: "spell",
      source: sp.source,
      description: d.description,
      facts: [d.level === 0 ? t("Cantrip") : t("Level {n}", { n: d.level }), d.castingTime, d.range, d.concentration && t("Concentration")].filter(Boolean).join(", "),
      spell: sp,
    });
  }

  for (const r of reg.all("rule")) {
    if (r.category !== "action") continue;
    out.push({ key: `basic:${r.ref}`, name: r.name, timing: timingOfRuleTime(r.time), kind: "basic", source: t("Basic rules"), description: r.description, facts: r.time });
  }
  return out;
}

/** Rule entries by category and name, for explaining skills, senses and glossary terms from pack data. */
export function ruleIndex(reg: ContentRegistry) {
  const by = new Map<string, IndexedEntity<"rule">>();
  for (const r of reg.all("rule")) by.set(`${r.category}:${r.name.toLowerCase()}`, r);
  return {
    skill: (name: string) => by.get(`skill:${name.toLowerCase()}`),
    action: (name: string) => by.get(`action:${name.toLowerCase()}`),
    sense: (name: string) => by.get(`sense:${name.toLowerCase()}`),
    glossary: (name: string) => by.get(`glossary:${name.toLowerCase()}`),
    all: (category: IndexedEntity<"rule">["category"]) => reg.all("rule").filter((r) => r.category === category),
  };
}
