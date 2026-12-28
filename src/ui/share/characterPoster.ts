/** What a character's picture says: who they are, and the numbers and things a player would tell a friend about. */
import type { Character } from "../../core/character";
import type { ContentRegistry } from "../../core/registry";
import { deriveSheet } from "../../core/sheet";
import { total } from "../../core/tapestry";
import { getLocale, t } from "@/i18n";
import { txName } from "@/i18n/content";
import { creatureOf } from "../Creature";
import type { Poster } from "./poster";

export function characterPoster(c: Character, registry: ContentRegistry, line: string): Poster {
  const base: Poster = { creature: creatureOf(c), portrait: c.appearance.portrait ? c.appearance : undefined, title: c.name, line };
  if (!c.classes.length || c.classes.some((cl) => !registry.get(cl.classRef))) return base;
  const s = deriveSheet(c, registry);
  const many = (names: string[]) => [...new Set(names)].join(", ");
  const upper = (x: string) => x.charAt(0).toLocaleUpperCase(getLocale()) + x.slice(1);
  const spells = c.spells
    .flatMap((x) => registry.getKind(x.ref, "spell") ?? [])
    .sort((a, b) => b.level - a.level)
    .map((x) => txName(x));
  return {
    ...base,
    abilities: s.abilities.map((a) => ({ short: t(a.ability.toUpperCase()), modifier: a.modifier, score: a.score })),
    numbers: [`${t("Hit points")} ${s.combat.maxHp}`, `${t("AC")} ${s.combat.ac}`, `${t("Speed")} ${s.combat.speed}`],
    facts: [
      [
        t("Skills"),
        many(
          s.skills
            .filter((x) => x.proficient)
            .sort((a, b) => b.modifier - a.modifier)
            .map((x) => upper(x.skill)),
        ),
      ] as [string, string],
      [t("Weapons"), many(s.attacks.filter((a) => a.id !== "unarmed").map((a) => a.name))] as [string, string],
      [t("Spells"), many(spells)] as [string, string],
    ].filter(([, words]) => words),
  };
}

/** Their tapestry as a picture: a band for each session, and how many there were. */
export const tapestryPoster = (c: Character, line: string): Poster => ({
  creature: creatureOf(c),
  title: c.name,
  line,
  tapestry: c.tapestry,
  numbers: [`${t("Sessions")} ${c.tapestry.length}`, `${t("Natural 20s")} ${total(c.tapestry, "best")}`, `${t("Falls")} ${total(c.tapestry, "falls")}`],
});
