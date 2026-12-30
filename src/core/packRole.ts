/**
 * Two kinds of pack look alike but do different jobs:
 * - a **ruleset** (or game system) is a whole way to play: Weaver's own core rules, or a homebrew game with
 *   its own stats and sheet. Installing one adds a new choice when you start a character or a campaign.
 * - an **expansion** builds on a ruleset: more subclasses, species, spells, items, feats… It adds options
 *   inside an edition you already play, and needs the ruleset it builds on.
 * The pack doesn't say which it is; it shows in what it holds and what it needs.
 */
import { RULESETS } from "./rulesets";
import type { Pack } from "./schema";
import { t } from "../i18n";

export type PackRole = "ruleset" | "expansion";

export function packRole(pack: Pick<Pack, "manifest" | "content">): PackRole {
  const m = pack.manifest;
  if (RULESETS.some((r) => r.corePackId === m.id)) return "ruleset";
  if (pack.content.some((e) => e.kind === "system")) return "ruleset";
  // A pack that stands on its own and defines classes is a full ruleset too.
  if (Object.keys(m.dependencies).length === 0 && pack.content.some((e) => e.kind === "class")) return "ruleset";
  return "expansion";
}

/** Holds adventures, and nothing else a player would choose from. */
export const isAdventurePack = (pack: Pick<Pack, "content">): boolean =>
  pack.content.some((e) => e.kind === "adventure") && pack.content.every((e) => e.kind === "adventure" || e.kind === "creature" || e.kind === "table");

/** What an install will do, in a short phrase for the review screen. */
export function describeRole(pack: Pick<Pack, "manifest" | "content">): { role: PackRole; summary: string } {
  const role = packRole(pack);
  const sys = pack.content.find((e) => e.kind === "system");
  if (sys) return { role, summary: t("A new game system: it adds its own choice when you start a character or a campaign.") };
  if (isAdventurePack(pack)) return { role, summary: t("An adventure: a prepared campaign, ready to start as its GM.") };
  if (role === "ruleset") return { role, summary: t("A new set of rules: it adds its own choice when you start a character or a campaign.") };
  return { role, summary: t("An expansion: it adds options (subclasses, species, spells, items…) to the rules it builds on.") };
}
