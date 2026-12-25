/**
 * How a foe fights, in three steps: its opening, what it does after that, and what changes once it's hurt. Weaver
 * suggests a card from the stat block (its attacks, spells, speeds, senses and wits); the GM can ask for another
 * idea or write their own. A card belongs to a stat block, or to one person of the world. It never leaves the GM's device.
 *
 * The suggestions read numbers first, and the usual English wording of stat blocks for the rest. A pack in another
 * language gets plainer cards, never wrong ones.
 */
import type { Campaign, Combatant, TacticCard } from "./campaign";
import type { ContentRegistry, IndexedEntity } from "./registry";
import { t } from "../i18n";

type Creature = IndexedEntity<"creature">;
type Part = { name: string; description: string };
export type Foe = Pick<Combatant, "name" | "creatureRef" | "entryId">;
export type Plan = Pick<TacticCard, "opening" | "next" | "hurt" | "hurtAt">;
export const TACTIC_STEPS = ["opening", "next", "hurt"] as const;
export type TacticStep = (typeof TACTIC_STEPS)[number];

/** "Goblin 3" is one of the goblins: they share a card. */
const plainName = (name: string) => name.replace(/\s+\d+$/, "").trim() || name;
export const tacticKey = (x: Foe): string => x.entryId ?? x.creatureRef ?? plainName(x.name).toLowerCase();

/** The GM's card for a foe: its own, or the one of its stat block. */
export const savedTactic = (c: Pick<Campaign, "tactics">, x: Foe): TacticCard | undefined =>
  c.tactics.find((k) => k.key === tacticKey(x)) ?? (x.creatureRef ? c.tactics.find((k) => k.key === x.creatureRef) : undefined);

export const saveTactic = (c: Campaign, x: Foe, plan: Plan): Campaign => {
  const { opening, next, hurt, hurtAt } = plan;
  const card: TacticCard = { key: tacticKey(x), opening, next, hurt, hurtAt };
  return { ...c, tactics: [...c.tactics.filter((k) => k.key !== card.key), card] };
};
/** Back to what the stat block suggests. */
export const dropTactic = (c: Campaign, x: Foe): Campaign => ({ ...c, tactics: c.tactics.filter((k) => k !== savedTactic(c, x)) });

/** The step that counts now. */
export function currentStep(plan: Plan, x: Pick<Combatant, "hp" | "hpMax">, round: number): TacticStep {
  if (x.hp !== undefined && x.hpMax && x.hp * 100 < plan.hurtAt * x.hpMax) return "hurt";
  return round <= 1 ? "opening" : "next";
}

// ---------- reading a stat block ----------

const shortName = (name: string) => name.replace(/\s*\(.*$/, "").trim();
/** Average damage of an attack that hits, everything it adds included. */
const damage = (text: string) => {
  const hit = /\bHit:(.*)/is.exec(text)?.[1] ?? "";
  return [...hit.matchAll(/(\d+)\s*\(\d+d\d+/g)].reduce((n, m) => n + Number(m[1]), 0);
};
const HARMS = /saving throw|\d+d\d+[^.]*damage/i;
const HEALS = /regains?\b[^.]*hit points/i;
const SLIPS = /\bteleports?\b|\bdisengage\b|(?:becomes?|turns?|has the) invisible|opportunity attack/i;
const HOLDS = /\b(grappled|restrained|paralyzed|stunned)\b/i;
const FEARLESS = /undead|construct|ooze|plant/i;

/** What a stat block says about how it would fight. */
export function readCreature(def: Creature, reg: ContentRegistry, nameOf: (p: Part) => string = (p) => p.name) {
  const active: Part[] = [...def.actions, ...def.bonusActions];
  const all: Part[] = [...active, ...def.traits, ...def.reactions];
  const called = (p: Part | undefined) => p && shortName(nameOf(p));
  const best = (kind: RegExp) =>
    active
      .filter((p) => kind.test(p.description) && damage(p.description) > 0)
      .sort((a, b) => damage(b.description) - damage(a.description))
      .at(0);
  const melee = best(/\breach\b/i);
  const ranged = best(/\brange \d/i);
  // "1/day each: Cone of Cold, Fly", "Level 3 (3 slots): counterspell, fireball"
  const known = new Map(reg.all("spell").map((s) => [s.name.toLowerCase(), s]));
  const spells = all
    .flatMap((p) => p.description.split("\n"))
    .flatMap((line) => (/^[^.:]{1,60}:\s*(.+)$/.exec(line)?.[1] ?? "").split(","))
    .flatMap((s) => known.get(shortName(s).toLowerCase()) ?? [])
    .sort((a, b) => b.level - a.level);
  const spell = spells.find((s) => s.level > 0 && HARMS.test(s.description) && !HEALS.test(s.description));
  const heal = spells.find((s) => HEALS.test(s.description));
  const special = all.find((p) => /\(.*(recharge|\/\s*day)/i.test(p.name) && HARMS.test(p.description) && !/^.{0,80}fails? a/i.test(p.description));
  const { int } = def.abilities;
  return {
    attack: called(melee ?? ranged ?? active.find((p) => !/^multiattack/i.test(p.name))),
    /** Better from afar than up close. */
    ranged: ranged && (!melee || damage(ranged.description) >= damage(melee.description) || def.abilities.dex > def.abilities.str + 2) ? called(ranged) : undefined,
    special: called(special),
    spell: spell && nameOf({ name: spell.name, description: spell.description }),
    heal: heal && nameOf({ name: heal.name, description: heal.description }),
    hold: called(active.find((p) => HOLDS.test(p.description) && p !== special)),
    slip: called([...def.bonusActions, ...def.traits, ...def.reactions, ...def.actions].find((p) => SLIPS.test(p.description) && !/^spellcasting|^innate/i.test(p.name))),
    hides: Object.keys(def.skills).some((s) => s.toLowerCase() === "stealth"),
    pack: all.some((p) => /\ballies\b[^.]*\bwithin 5 (feet|ft)/i.test(p.description)),
    flies: (def.speed.fly ?? 0) > 0,
    escape: (["fly", "burrow", "swim", "climb"] as const).find((s) => (def.speed[s] ?? 0) >= (def.speed.walk ?? 0) && (def.speed[s] ?? 0) > 0),
    strong: def.abilities.str >= 16,
    legendary: def.legendaryActions.length > 0,
    fearless: int <= 6 && (FEARLESS.test(def.creatureType) || def.defenses.conditionImmune.some((c) => /frightened/i.test(c))),
    instinct: int <= 4,
    clever: int >= 8,
  };
}

// ---------- suggesting ----------

/** How many ideas are gone through before they start over. */
const IDEAS = 12;

/** A plan from the stat block. Each `idea` picks other tactics that suit it; the same idea always gives the same plan. */
export function suggestTactic(def: Creature, reg: ContentRegistry, idea = 0, nameOf?: (p: Part) => string): Plan {
  const f = readCreature(def, reg, nameOf);
  const attack = f.attack ?? t("its best attack");
  // The most telling tactic first: idea 0 is the one that suits it best.
  const opening: string[] = [];
  const blast = f.special && t("Open with {special}, while they still stand close together.", { special: f.special });
  if (blast && f.strong) opening.push(blast);
  if (f.hides && f.clever) opening.push(t("Ambush: stay hidden, then strike the healer with {attack}.", { attack: f.ranged ?? attack }));
  if (f.hides && !f.fearless) opening.push(t("Stalk them unseen, then pounce on whoever strays furthest with {attack}.", { attack }));
  if (blast && !f.strong) opening.push(blast);
  if (f.spell) opening.push(t("Cast {spell} where it catches the most of them.", { spell: f.spell }));
  if (f.ranged) opening.push(t("Take cover and target whoever wears the least armour with {attack}.", { attack: f.ranged }));
  if (f.flies) opening.push(t("Stay in the air, then dive at someone on the edge of the group with {attack}.", { attack }));
  if (f.strong && !f.spell) opening.push(t("Charge the front line and hit the biggest threat with {attack}.", { attack }));
  if (f.clever) opening.push(t("Hold back a moment, find out who is most dangerous, then use {attack} on them.", { attack }));
  opening.push(t("Rush whoever is nearest with {attack}.", { attack }));
  if (opening.length < 2) opening.push(t("Go for whoever made the most noise with {attack}.", { attack }));

  const next: string[] = [];
  if (f.pack) next.push(t("Surround one target together and bring it down with {attack} before turning to the next.", { attack }));
  if (f.slip && !f.fearless) next.push(t("Hit and run: use {attack}, then get away with {slip}.", { attack: f.ranged ?? attack, slip: f.slip }));
  if (f.special) next.push(t("Use {special} whenever it's ready; {attack} the rest of the time.", { special: f.special, attack }));
  if (f.heal) next.push(t("Keep the strongest ally standing with {spell}; otherwise {attack}.", { spell: f.heal, attack }));
  if (f.ranged) next.push(t("Keep away from the front line: move back, then use {attack}.", { attack: f.ranged }));
  if (f.hold) next.push(t("Hold one of them with {attack} and drag them away from the others.", { attack: f.hold }));
  if (f.clever) next.push(t("Break the concentration of whoever is casting with {attack}.", { attack }));
  if (f.instinct && !f.fearless) next.push(t("Keep at the same prey with {attack} until it drops, then drag it off.", { attack }));
  next.push(f.fearless ? t("Attack whoever is nearest with {attack}, whatever the danger.", { attack }) : t("Turn on whoever hurt it last with {attack}.", { attack }));
  if (next.length < 2) next.push(t("Finish off whoever is weakest with {attack}.", { attack }));

  const hurt: string[] = [];
  if (f.fearless) hurt.push(t("Knows no fear: fights on until destroyed."), t("Stops defending itself and goes for whoever hurt it most."));
  else {
    if (f.legendary)
      hurt.push(f.special || f.spell ? t("Use everything left, {special} first, then leave and come back stronger.", { special: f.special ?? f.spell! }) : t("Leave, and come back stronger."));
    if (f.slip && f.clever) hurt.push(t("Get away with {slip} and flee toward a trap or more allies.", { slip: f.slip }));
    if (f.escape === "fly") hurt.push(t("Fly out of reach and away."));
    if (f.escape === "burrow") hurt.push(t("Dig down and away."));
    if (f.escape === "swim") hurt.push(t("Make for deep water."));
    if (f.escape === "climb") hurt.push(t("Climb out of reach and away."));
    if (f.clever) hurt.push(t("Flee toward a trap or more allies."), t("Offer a deal: something they want, for its life."));
    if (f.instinct) hurt.push(t("Run for its lair."), t("Cornered, it lashes out at everyone near; otherwise it runs."));
    if (!f.clever && !f.instinct) hurt.push(t("Fly into a rage and forget about defence."), t("Call for help and fall back toward it."));
  }
  const pick = (list: string[]) => list[idea % list.length];
  return { opening: pick(opening), next: pick(next), hurt: pick(hurt), hurtAt: 50 };
}

/** The idea after the one on the card. A card the GM wrote starts over at the second idea (the first is always one step back). */
export function anotherIdea(def: Creature, reg: ContentRegistry, now: Plan, nameOf?: (p: Part) => string): Plan {
  const same = (p: Plan) => p.opening === now.opening && p.next === now.next && p.hurt === now.hurt;
  const at = Array.from({ length: IDEAS }, (_, i) => i).find((i) => same(suggestTactic(def, reg, i, nameOf))) ?? 0;
  return { ...suggestTactic(def, reg, (at + 1) % IDEAS, nameOf), hurtAt: now.hurtAt };
}

/** The card to follow for a foe: the GM's, or the one its stat block suggests. Nothing for a foe known only by name. */
export function tacticFor(c: Pick<Campaign, "tactics">, x: Foe, reg: ContentRegistry, nameOf?: (p: Part) => string): Plan | undefined {
  const saved = savedTactic(c, x);
  if (saved) return saved;
  const def = x.creatureRef ? reg.getKind(x.creatureRef, "creature") : undefined;
  return def && suggestTactic(def, reg, 0, nameOf);
}
