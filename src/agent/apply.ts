/**
 * Changes the assistant can PROPOSE: choices (subclass, feat, spell...) and edits (level up,
 * rename, story, inventory, coins, custom features). It never changes the character: the player
 * sees a proposal, confirms it, and the app applies it with the same rules functions the UI uses (so every check
 * the UI enforces applies here too). `applyProposal` is also used as a dry run when the model
 * proposes, so it learns right away if a proposal isn't valid.
 */
import { z } from "zod";
import { chooseOptionalFeature, chooseSubclass, InventoryEntry, levelUp, optionalFeatureSlots, setBackground, type Character } from "../core/character";
import { chooseFeat, featBlockers, featSlots } from "../core/feats";
import type { ContentRegistry } from "../core/registry";
import { addSpell, castingSources, chooseSpell, spellChoiceOptions, spellChoiceSlots, spellOptions } from "../core/spellcasting";

const STORY_FIELDS = ["backstory", "personality", "goals", "campaignNotes"] as const;
const COINS = ["pp", "gp", "ep", "sp", "cp"] as const;

/**
 * Flat on purpose (no unions): every provider's tool schema support handles it.
 * Which fields matter depends on `kind`; applyProposal checks them.
 */
export const Proposal = z.object({
  kind: z.enum(["subclass", "option", "feat", "spell", "species", "lineage", "background", "level-up", "rename", "story", "add-item", "remove-item", "custom-feature", "coins"]),
  /**
   * Fully qualified ref, e.g. "srd-5-2:college-of-lore". lineage: the variant id. level-up: the class ref.
   * add-item: the item ref (or empty for a custom item named in `text`). remove-item: the item ref or inventory entry id.
   */
  ref: z.string().max(200).default(""),
  /** rename: the new name. story: the full new text of the field. add-item: custom item name. custom-feature: its name. */
  text: z.string().max(20_000).optional(),
  /** custom-feature: its description. */
  details: z.string().max(20_000).optional(),
  /** story: backstory | personality | goals | campaignNotes. coins: pp | gp | ep | sp | cp. */
  field: z.string().max(40).optional(),
  /** add-item: how many (default 1). coins: the change, negative to spend. */
  quantity: z.number().int().min(-10_000_000).max(10_000_000).optional(),
  /** One or two sentences the player sees next to the Apply button. */
  reason: z.string().max(600).default(""),
});
export type Proposal = z.infer<typeof Proposal>;

/** The builder step each kind of proposal changes, for the GM's lock. Level-ups, spells, story, items and coins have none. */
const LOCK_SECTION: Partial<Record<Proposal["kind"], string>> = {
  subclass: "classes",
  option: "options",
  feat: "feats",
  species: "basics",
  lineage: "basics",
  background: "background",
  "custom-feature": "customize",
};

/** Why a campaign forbids a proposal: a step the GM locked, or a level-up the GM hasn't approved yet. */
export function campaignBlock(p: Proposal, locked: ReadonlySet<string>, levelUpAllowed: boolean): "locked" | "level-up" | undefined {
  const section = LOCK_SECTION[p.kind];
  if (section && locked.has(section)) return "locked";
  if (p.kind === "level-up" && !levelUpAllowed) return "level-up";
  return undefined;
}

/** The same, said to the model so it stops proposing it. */
export const CAMPAIGN_BLOCK_NOTE = {
  locked: "The GM locked this decision for this character; it can't be changed now. Don't propose it again; suggest the player ask the GM to unlock the character.",
  "level-up": "The GM approves level-ups in this campaign and hasn't approved the next level yet. Suggest the player ask the GM.",
} as const;

export function applyProposal(c: Character, reg: ContentRegistry, p: Proposal): Character {
  if (p.kind !== "remove-item" && !reg.offers(p.ref)) throw new Error(`The campaign's GM doesn't allow ${reg.get(p.ref)?.name ?? p.ref} for this character.`);
  switch (p.kind) {
    case "subclass": {
      const sub = reg.getKind(p.ref, "subclass");
      if (!sub) throw new Error(`${p.ref} is not a subclass in the enabled packs.`);
      const classRef = sub.classRef.includes(":") ? sub.classRef : `${sub.packId}:${sub.classRef}`;
      if (!c.classes.some((cl) => cl.classRef === classRef)) throw new Error(`The character has no levels in ${reg.get(classRef)?.name ?? classRef}.`);
      return chooseSubclass(c, classRef, p.ref, reg);
    }
    case "option": {
      const slot = optionalFeatureSlots(c, reg).find((s) => s.chosen.length < s.allowed && s.options.includes(p.ref));
      if (!slot) throw new Error(`No open option slot can take ${p.ref} right now.`);
      return chooseOptionalFeature(c, slot, p.ref);
    }
    case "feat": {
      const feat = reg.getKind(p.ref, "feat");
      if (!feat) throw new Error(`${p.ref} is not a feat in the enabled packs.`);
      const slot = featSlots(c, reg).find((s) => !s.chosen && featBlockers(c, feat, s, reg).length === 0);
      if (!slot) throw new Error(`No open feat slot can take ${feat.name} right now.`);
      return chooseFeat(c, slot, p.ref, reg);
    }
    case "spell": {
      const spell = reg.getKind(p.ref, "spell");
      if (!spell) throw new Error(`${p.ref} is not a spell in the enabled packs.`);
      const kind = spell.level === 0 ? "cantrip" : "prepared";
      for (const s of castingSources(c, reg)) {
        if (spellOptions(c, s, kind, reg).some((o) => o.ref === p.ref)) {
          try {
            return addSpell(c, s, kind, p.ref, reg);
          } catch {
            // that source is full; try the next one
          }
        }
      }
      for (const slot of spellChoiceSlots(c, reg)) {
        if (slot.chosen.length < slot.count && spellChoiceOptions(c, slot, reg).some((o) => o.ref === p.ref)) return chooseSpell(c, slot, p.ref, reg);
      }
      throw new Error(`No spell list with room can take ${spell.name} right now.`);
    }
    case "species": {
      if (!reg.getKind(p.ref, "species")) throw new Error(`${p.ref} is not a species in the enabled packs.`);
      return { ...c, speciesRef: p.ref, speciesVariantId: undefined, updatedAt: new Date().toISOString() };
    }
    case "lineage": {
      const species = c.speciesRef ? reg.getKind(c.speciesRef, "species") : undefined;
      const id = p.ref.includes(":") ? p.ref.split(":")[1] : p.ref;
      if (!species?.variants.some((v) => v.id === id)) throw new Error(`${p.ref} is not a lineage of the character's species.`);
      return { ...c, speciesVariantId: id, updatedAt: new Date().toISOString() };
    }
    case "background": {
      if (!reg.getKind(p.ref, "background")) throw new Error(`${p.ref} is not a background in the enabled packs.`);
      return setBackground(c, p.ref);
    }
    case "level-up": {
      if (!reg.getKind(p.ref, "class")) throw new Error(`${p.ref} is not a class in the enabled packs.`);
      return levelUp(c, p.ref, reg);
    }
    case "rename": {
      const name = p.text?.trim();
      if (!name || name.length > 200) throw new Error("rename needs a new name in `text` (1-200 characters).");
      return { ...c, name, updatedAt: now() };
    }
    case "story": {
      const field = STORY_FIELDS.find((f) => f === p.field);
      if (!field) throw new Error(`story needs \`field\`: ${STORY_FIELDS.join(", ")}.`);
      if (p.text === undefined) throw new Error("story needs the full new text in `text`.");
      return { ...c, story: { ...c.story, [field]: p.text }, updatedAt: now() };
    }
    case "add-item": {
      const quantity = p.quantity ?? 1;
      if (quantity < 1 || quantity > 100_000) throw new Error("add-item needs a quantity from 1 to 100000.");
      if (p.ref) {
        if (!reg.getKind(p.ref, "item")) throw new Error(`${p.ref} is not an item in the enabled packs.`);
      } else if (!p.text?.trim()) throw new Error("add-item needs an item `ref`, or a custom item name in `text`.");
      const entry = InventoryEntry.parse({ id: crypto.randomUUID(), ...(p.ref ? { ref: p.ref } : { name: p.text!.trim().slice(0, 200) }), quantity });
      return { ...c, inventory: [...c.inventory, entry], updatedAt: now() };
    }
    case "remove-item": {
      const entry = c.inventory.find((e) => e.id === p.ref) ?? c.inventory.find((e) => e.ref === p.ref);
      if (!entry) throw new Error(`The character carries nothing matching ${p.ref}.`);
      return { ...c, inventory: c.inventory.filter((e) => e !== entry), updatedAt: now() };
    }
    case "custom-feature": {
      const name = p.text?.trim();
      if (!name || name.length > 200) throw new Error("custom-feature needs a name in `text` (1-200 characters).");
      const feature = { name, description: p.details ?? "", source: "Assistant" };
      return { ...c, custom: { ...c.custom, features: [...c.custom.features, feature] }, updatedAt: now() };
    }
    case "coins": {
      const coin = COINS.find((k) => k === p.field);
      if (!coin || !p.quantity) throw new Error(`coins needs \`field\` (${COINS.join(", ")}) and a non-zero \`quantity\`.`);
      const next = c.coins[coin] + p.quantity;
      if (next < 0) throw new Error(`The character only has ${c.coins[coin]} ${coin}.`);
      return { ...c, coins: { ...c.coins, [coin]: next }, updatedAt: now() };
    }
  }
}

const now = () => new Date().toISOString();

/** Human label for a proposal ("Take College of Lore"). */
export function describeProposal(p: Proposal, reg: ContentRegistry, c?: Character): string {
  const name = reg.get(p.ref)?.name ?? p.ref;
  switch (p.kind) {
    case "level-up":
      return `Level up: ${name}`;
    case "rename":
      return `Rename to: ${p.text ?? ""}`;
    case "story":
      return `Rewrite ${{ backstory: "backstory", personality: "personality", goals: "goals", campaignNotes: "campaign notes" }[p.field as (typeof STORY_FIELDS)[number]] ?? p.field}`;
    case "add-item":
      return `Add item: ${(p.quantity ?? 1) > 1 ? `${p.quantity}x ` : ""}${p.ref ? name : p.text}`;
    case "remove-item": {
      const entry = c?.inventory.find((e) => e.id === p.ref) ?? c?.inventory.find((e) => e.ref === p.ref);
      return `Remove item: ${entry?.name || (entry?.ref && reg.get(entry.ref)?.name) || name}`;
    }
    case "custom-feature":
      return `Add feature: ${p.text ?? ""}`;
    case "coins":
      return `${(p.quantity ?? 0) >= 0 ? "Gain" : "Spend"} ${Math.abs(p.quantity ?? 0)} ${p.field}`;
  }
  const verb = { subclass: "Choose subclass", option: "Take", feat: "Take feat", spell: "Add spell", species: "Choose species", lineage: "Choose lineage", background: "Choose background" }[p.kind];
  return `${verb}: ${name}`;
}

/** Long text the player should read before applying (new story text, a feature's description). */
export function proposalPreview(p: Proposal): string | undefined {
  if (p.kind === "story") return p.text;
  if (p.kind === "custom-feature") return p.details;
  return undefined;
}

/** Same change proposed twice replaces the earlier card. */
export const proposalKey = (p: Proposal) => `${p.kind}|${p.ref}|${p.field ?? ""}|${p.kind === "story" || p.kind === "rename" ? "" : (p.text ?? "")}`;
