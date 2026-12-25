/**
 * The damage a character takes less of, read from what they have: traits, features, worn items, conditions. Only
 * what always holds (or holds while a feature is switched on); "until your next rest" and the like stay out. It's
 * shown as a reminder beside the hit points: Weaver never halves damage by itself.
 */
import type { Character } from "./character";
import { inventoryItem } from "./modifiers";
import { toggleFeatures } from "./play";
import type { ContentRegistry } from "./registry";
import { featureGroups } from "./sheet";

const NOT_TYPES = new Set(["the", "this", "that", "your", "chosen", "damage", "type", "types", "same", "any", "one", "it", "its"]);
const PASSING = /^(?:during|until|for|when|whenever|if|as long as|once|after|choose|at the start)\b/i;
const WORN = /^while (?:you(?:'re| are)? |wearing|holding|attuned|carrying)/i;

/** Damage types a text gives lasting resistance to. `on`: its feature is active, so what lasts while it is counts. */
export function resistancesIn(text: string, on = false): string[] {
  const out: string[] = [];
  for (const raw of text.replace(/’/g, "'").split(/\n|(?<=[.;:])\s+/)) {
    const s = raw.replace(/\*\*[^*]*\*\*\.?/g, "").trim();
    if (!on && (PASSING.test(s) || (/^while\b/i.test(s) && !WORN.test(s)))) continue;
    const m = /\b(?:you|you also|and|creature|it) (?:have|has|gain) resistance (?:to|against) ([^.;]*?)\bdamage\b(?! type)/i.exec(s);
    if (!m || (!on && /\b(?:until|for (?:1|10|one|the)|while)\b/i.test(s.slice(m.index)))) continue;
    for (const word of m[1].toLowerCase().split(/,|\band\b|\bor\b/)) {
      const type = word.trim();
      if (/^[a-z]+$/.test(type) && !NOT_TYPES.has(type)) out.push(type);
    }
  }
  return out;
}

export function resistances(c: Character, reg: ContentRegistry): string[] {
  const toggles = toggleFeatures(c, reg);
  const found = featureGroups(c, reg).flatMap((g) =>
    g.items.flatMap((f) => {
      const toggle = toggles.find((x) => x.name === f.name);
      return toggle && !toggle.on ? [] : resistancesIn(f.description, !!toggle?.on);
    }),
  );
  for (const e of c.inventory) {
    const { def, active } = inventoryItem(e, reg);
    if (def && active) found.push(...resistancesIn(def.description));
  }
  // A potion's text says how long it lasts, and it does until the effect ends.
  for (const e of c.play.effects) found.push(...resistancesIn(e.description, true));
  for (const ref of c.play.conditions) found.push(...resistancesIn(reg.get(ref)?.description ?? ""));
  return [...new Set(found)].sort();
}
