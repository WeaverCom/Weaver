/**
 * Read-only tools the assistant can call. They expose the character and the
 * content of the ENABLED packs only, so recommendations stay grounded in what
 * the user actually has. No tool changes state: the user applies any change
 * in the UI. That keeps prompt injection from pack text low-impact.
 */
import { z } from "zod";
import { abilityModifier, pendingChoices, proficiencyBonus, totalLevel } from "../core/character";
import type { IndexedEntity } from "../core/registry";
import { hitPoints } from "../core/hp";
import { featOptions, featSlots } from "../core/feats";
import { castingSources, chosenSpells, spellChoiceSlots, spellSlots } from "../core/spellcasting";
import { abilityScores } from "../core/modifiers";
import { deriveSheet } from "../core/sheet";
import { allPendingChoices } from "../core/choices";
import { expertiseAllowed } from "../core/skills";
import { passivePerception, skillRows } from "../core/skills";
import type { AssistantContext, AssistantTool } from "./types";

/** The character, for the character assistant's tools. */
const characterOf = (ctx: AssistantContext) => {
  if (!ctx.getCharacter) throw new Error("No character is open.");
  return ctx.getCharacter();
};
import { applyProposal, CAMPAIGN_BLOCK_NOTE, Proposal } from "./apply";

const summarize = (e: IndexedEntity) => ({ ref: e.ref, kind: e.kind, name: e.name, pack: e.packId });

function tool<S extends z.ZodType>(t: AssistantTool<S>): AssistantTool<S> {
  return t;
}

export const assistantTools = [
  tool({
    name: "propose_choice",
    description:
      "Propose ONE change to the character. The player sees it with an Apply button and must confirm; nothing changes until they do. One call per change. Kinds and the fields they use:\n" +
      "- subclass | option (invocation, metamagic, maneuver, fighting style...) | feat | spell | species | background: ref = fully qualified ref from the other tools.\n" +
      "- lineage: ref = variant id of the current species.\n" +
      "- level-up: ref = class ref (an existing class, or a new one to multiclass).\n" +
      "- rename: text = new name.\n" +
      "- story: field = backstory | personality | goals | campaignNotes, text = the FULL new text of that field (it replaces the old text, so keep what should stay).\n" +
      "- add-item: ref = item ref, or ref empty and text = custom item name; quantity (default 1).\n" +
      "- remove-item: ref = the item ref or inventory entry id.\n" +
      "- custom-feature: text = name, details = description (for GM grants and homebrew no pack covers).\n" +
      "- coins: field = pp | gp | ep | sp | cp, quantity = change (negative to spend).\n" +
      "reason: one or two sentences for the player. If the result says it can't be applied, fix it or don't propose it.",
    inputSchema: Proposal,
    run: (input, ctx) => {
      try {
        const blocked = ctx.blocked?.(input);
        if (blocked) throw new Error(CAMPAIGN_BLOCK_NOTE[blocked]);
        applyProposal(characterOf(ctx), ctx.registry, input);
      } catch (e) {
        return JSON.stringify({ applied: false, error: e instanceof Error ? e.message : String(e) });
      }
      ctx.propose?.(input);
      return JSON.stringify({ proposed: true, note: "Shown to the player with an Apply button. Do not claim it was applied." });
    },
  }),
  tool({
    name: "get_character",
    description:
      "Get the current character: classes and levels, species, background, ability scores and modifiers, and the player's story notes (backstory, personality, goals, campaign notes). Call this first.",
    inputSchema: z.object({}),
    run: (_input, ctx) => {
      const { registry } = ctx;
      const c = characterOf(ctx);
      const level = totalLevel(c);
      return JSON.stringify({
        name: c.name,
        ruleset: c.ruleset,
        totalLevel: level,
        proficiencyBonus: proficiencyBonus(level),
        species: c.speciesRef ? (registry.get(c.speciesRef)?.name ?? c.speciesRef) : null,
        background: c.backgroundRef ? (registry.get(c.backgroundRef)?.name ?? c.backgroundRef) : null,
        classes: c.classes.map((cl) => ({
          classRef: cl.classRef,
          class: registry.get(cl.classRef)?.name ?? cl.classRef,
          level: cl.level,
          subclass: cl.subclassRef ? (registry.get(cl.subclassRef)?.name ?? cl.subclassRef) : null,
        })),
        abilities: Object.fromEntries(Object.entries(abilityScores(c, registry)).map(([k, v]) => [k, { score: v, mod: abilityModifier(v) }])),
        maxHp: hitPoints(c, registry).max,
        proficientSkills: skillRows(c, registry)
          .filter((r) => r.proficient)
          .map((r) => `${r.skill}${r.expertise ? " (expertise)" : ""} ${r.modifier >= 0 ? "+" : ""}${r.modifier}`),
        passivePerception: passivePerception(c, registry),
        chosenOptions: c.optionalFeatures.map((o) => `${o.group}: ${registry.get(o.ref)?.name ?? o.ref}`),
        feats: featSlots(c, registry)
          .filter((s) => s.chosen)
          .map((s) => `${s.className} ${s.level}: ${registry.get(s.chosen!.ref)?.name}`),
        spellcasting: castingSources(c, registry).map((s) => ({
          source: s.name,
          saveDc: s.saveDc,
          attackBonus: s.attackBonus,
          maxSpellLevel: s.maxSpellLevel,
          cantrips: chosenSpells(c, s, "cantrip").map((x) => registry.get(x.ref)?.name),
          prepared: chosenSpells(c, s, "prepared").map((x) => registry.get(x.ref)?.name),
        })),
        spellSlots: spellSlots(c, registry),
        ...(() => {
          const sheet = deriveSheet(c, registry);
          return {
            armorClass: `${sheet.combat.ac} (${sheet.combat.acSource})`,
            attacks: sheet.attacks.map((a) => `${a.name} ${a.attackBonus >= 0 ? "+" : ""}${a.attackBonus}, ${a.damage}`),
            equipment: sheet.inventory.map((i) => `${i.quantity > 1 ? `${i.quantity}x ` : ""}${i.name}${i.equipped ? " (equipped)" : ""}${i.attuned ? " (attuned)" : ""}`),
            languages: sheet.proficiencies.languages,
            alwaysAvailableSpells: sheet.spellcasting.granted.map((g) => `${g.name} (${g.source})`),
            customFeatures: c.custom.features.map((f) => f.name),
          };
        })(),
        story: c.story,
      });
    },
  }),
  tool({
    name: "list_pending_choices",
    description:
      "List decisions the player still has to make (picking a subclass, or invocations, metamagic, maneuvers and similar options owed at this level), with the refs of every option the character qualifies for in the enabled packs.",
    inputSchema: z.object({}),
    run: (_input, ctx) => {
      const { registry } = ctx;
      const c = characterOf(ctx);
      const feats = featSlots(c, registry)
        .filter((s) => !s.chosen)
        .map((s) => ({
          type: "feat",
          slot: `${s.className} level ${s.level} (${s.type === "epic-boon" ? "Epic Boon" : "Ability Score Improvement"})`,
          eligible: featOptions(c, s, registry)
            .filter((o) => !o.blockers.length)
            .map((o) => o.feat.ref),
        }));
      // Spell picks: counts only (lists are long); the model can look spells up with search_content.
      const spells = castingSources(c, registry).flatMap((s) =>
        (["cantrip", "prepared"] as const)
          .map((kind) => ({ kind, remaining: (kind === "cantrip" ? s.cantrips : s.prepared) - chosenSpells(c, s, kind).length }))
          .filter((x) => x.remaining > 0)
          .map((x) => ({ type: "spells", source: s.name, kind: x.kind, remaining: x.remaining, spellList: s.spellListRef, maxSpellLevel: s.maxSpellLevel })),
      );
      const choices = spellChoiceSlots(c, registry)
        .filter((s) => s.chosen.length < s.count)
        .map((s) => ({ type: "spell-choice", source: s.source, spellLevel: s.spellLevel, remaining: s.count - s.chosen.length, spellList: s.listRef }));
      const expRemaining = expertiseAllowed(c, registry) - c.skills.expertise.length;
      const expertise = expRemaining > 0 ? [{ type: "expertise", remaining: expRemaining }] : [];
      // `todo` is the complete list; the rest adds option refs for the model to look up.
      return JSON.stringify({ todo: allPendingChoices(c, registry), details: [...pendingChoices(c, registry), ...feats, ...spells, ...choices, ...expertise] });
    },
  }),
  tool({
    name: "list_subclasses",
    description: "List every subclass available for a class from the enabled packs, with playstyle hints.",
    inputSchema: z.object({ classRef: z.string().describe("Fully qualified class ref, e.g. srd-5-2:bard") }),
    run: ({ classRef }, { registry }) => JSON.stringify(registry.subclassesOf(classRef).map((s) => ({ ...summarize(s), playstyle: s.playstyle, description: s.description }))),
  }),
  tool({
    name: "get_content",
    description:
      "Get the full details of one entity (class, subclass, species, background, feat, spell, item, condition, optional feature such as an Eldritch Invocation, or creature stat block) by its ref.",
    inputSchema: z.object({ ref: z.string().describe("Fully qualified ref, e.g. srd-5-2:college-of-lore") }),
    run: ({ ref }, { registry }) => {
      const e = registry.get(ref);
      return e ? JSON.stringify(e) : JSON.stringify({ error: `no entity ${ref} in the enabled packs` });
    },
  }),
  tool({
    name: "search_content",
    description: "Search the enabled packs by keyword over names, tags and descriptions.",
    inputSchema: z.object({
      query: z.string(),
      kind: z.enum(["class", "subclass", "species", "background", "feat", "spell", "item", "condition", "optional-feature", "language", "creature", "table"]).optional(),
    }),
    run: ({ query, kind }, { registry }) => JSON.stringify(registry.search(query, kind).map(summarize)),
  }),
];
