/**
 * A foe takes its turn by itself: it reads its own stat block and its tactic card, picks whoever it goes for, walks
 * there and rolls. What comes out is a proposal: nobody is hurt until someone at the table says so. For a GM with
 * many foes, and for tables that play without one.
 *
 * It reads the English wording of stat blocks, as tactics do. Where it understands nothing (another language, a
 * homebrew foe), it says what the card says, or what kind of thing the foe would do, and leaves the dice to the table.
 */
import type { Ability } from "./schema";
import { ABILITIES } from "./abilities";
import { areaInText, battleDistance, battleScale } from "./battle";
import type { Combat, Combatant } from "./campaign";
import { type DiceFormula, parseDice, rollD20, rollFormula, type Roller } from "./dice";
import { foeUses, spendUse, useOf, usesLeft } from "./foeUses";
import { type MapData, round2, snapToGrid } from "./mapData";
import type { ContentRegistry, IndexedEntity } from "./registry";
import { currentStep, type Plan, readCreature } from "./tactics";
import { t } from "../i18n";

type Creature = IndexedEntity<"creature">;
type Part = { name: string; description: string };
type Spot = { x: number; y: number };

export interface Strike {
  /** As the stat block has it. */
  name: string;
  bonus: number;
  /** In feet; at least one of them. A swarm shares its target's place (reach 0): beside it is as near as a token gets. */
  reach?: number;
  range?: number;
  damage: { dice?: DiceFormula; flat: number; type: string }[];
}
export interface Blast {
  name: string;
  ability: Ability;
  dc: number;
  dice: DiceFormula;
  half: boolean;
  area?: ReturnType<typeof areaInText>;
}

/** An attack roll in a stat block, in the wording of either edition. */
export function readStrike(p: Part): Strike | undefined {
  const bonus = /attack roll:\s*([+−-]?\d+)/i.exec(p.description)?.[1];
  const hit = /\bHit:\s*([^\n]*)/i.exec(p.description)?.[1];
  if (bonus === undefined || hit === undefined) return undefined;
  const reach = /\breach (\d+)/i.exec(p.description)?.[1];
  const range = /\branged? (\d+)/i.exec(p.description)?.[1];
  const damage: Strike["damage"] = [];
  // Only what every hit does: not "or 8 (1d8 + 3) with two hands", nor "plus 2 (1d4) if…".
  for (const m of hit.matchAll(/(\bor\s+)?(\d+)(?:\s*\(([^)]*d\d[^)]*)\))?\s+(?:(\w+) )?damage(?=([^,.]*))/gi)) {
    if (m[1] || /^\s*(if|when|while)\b/i.test(m[5])) continue;
    const dice = m[3] ? parseDice(m[3]) : undefined;
    damage.push({ ...(dice ? { dice } : {}), flat: dice ? 0 : Number(m[2]), type: (m[4] ?? "").toLowerCase() });
  }
  if (!damage.length) return undefined;
  return { name: p.name, bonus: Number(bonus.replace("−", "-")), ...(reach || !range ? { reach: Number(reach) || 5 } : {}), ...(range ? { range: Number(range) } : {}), damage };
}

/** Something everyone in it saves against, for damage. */
export function readBlast(p: Part): Blast | undefined {
  if (/attack roll:/i.test(p.description)) return undefined;
  const m = /(\w+) saving throw: DC (\d+)/i.exec(p.description) ?? /DC (?<dc>\d+) (?<name>\w+) saving throw/i.exec(p.description);
  const said = m?.groups?.name ?? m?.[1];
  const ability = ABILITIES.find((a) => said?.toLowerCase().startsWith(a));
  const dice = /\(([^)]*d\d[^)]*)\)\s+\w+ damage/i.exec(p.description)?.[1];
  const formula = dice ? parseDice(dice) : undefined;
  if (!m || !ability || !formula) return undefined;
  const area = areaInText(p.description);
  return { name: p.name, ability, dc: Number(m.groups?.dc ?? m[2]), dice: formula, half: /\bhalf\b/i.test(p.description), ...(area ? { area } : {}) };
}

const NUMBERS = ["one", "two", "three", "four", "five", "six", "seven", "eight"];
const count = (word: string) => NUMBERS.indexOf(word.toLowerCase()) + 1;
const WORDS = NUMBERS.join("|");
const plain = (name: string) => name.replace(/\s*\(.*$/, "").toLowerCase();

/** What its Multiattack comes to: which attacks, in order. One attack when it has none, or says it in other words. */
export function attacksOf(def: Pick<Creature, "actions">, main: Strike, strikes: Strike[]): Strike[] {
  const text = def.actions.find((p) => /^multiattack/i.test(p.name))?.description ?? "";
  // "one with its bite and two with its claws"
  const parts = [...text.matchAll(new RegExp(`\\b(${WORDS}) with (?:its|his|her|their|the) (\\w+)`, "gi"))].flatMap((m) => {
    const s = strikes.find((k) =>
      plain(k.name)
        .split(" ")
        .some((w) => w.length > 2 && m[2].toLowerCase().startsWith(w)),
    );
    return s ? Array.from({ length: count(m[1]) }, () => s) : [];
  });
  if (parts.length) return parts;
  // "three Rend attacks", "makes three attacks, using…"
  const m = new RegExp(`\\bmakes (${WORDS}) (?:([\\w' -]+?) )?attacks?\\b`, "i").exec(text);
  if (!m) return [main];
  const named = m[2] ? strikes.find((k) => plain(k.name) === m[2].toLowerCase()) : undefined;
  return Array.from({ length: count(m[1]) }, () => named ?? main);
}

export interface Blow {
  name: string;
  total: number;
  hit: boolean;
  critical: boolean;
  damage: number;
}

export interface FoeTurn {
  /** What it does, by the stat block's name; none when only words are left. */
  action?: string;
  /** What to go by when there's no roll. */
  text?: string;
  /** Whoever it goes for; everyone caught, for something with a save. */
  targets: string[];
  /** Where it walks first, and how far in the map's unit. */
  move?: Spot & { far: number };
  /** It couldn't get close enough to act. */
  short?: boolean;
  blows: Blow[];
  save?: { ability: Ability; dc: number; half: boolean };
  /** All of it: what hits, or what a failed save costs. */
  damage: number;
  /** Uses spent or come back. */
  used?: Combatant["used"];
  /** Something it had spent is ready again. */
  back?: string;
}

export interface Ground {
  map: Pick<MapData, "width" | "unit" | "grid">;
  /** The picture's height / width. */
  aspect: number;
}
/** A fighter as it is now: its numbers may live on its character. */
export type Standing = Pick<Combatant, "id" | "name" | "pos" | "characterId" | "hidden"> & { hp?: number; ac?: number };

const total = (s: Strike) => s.damage.reduce((n, d) => n + d.flat + (d.dice ? rollFormula(d.dice, (die) => Math.ceil(die / 2)).total : 0), 0);
const far = (s: Strike) => Math.max(s.reach ?? 0, s.range ?? 0);
const pickOne = <T>(list: T[], roll: Roller): T => list[Math.min(list.length, Math.max(1, roll(list.length))) - 1];

/** The free place nearest to `from` that has `to` within `want` (in the map's unit), and is no further than `reach` steps away. */
export function walkTo(from: Spot, to: Spot, want: number, speed: number, ground: Ground, taken: Spot[]): Spot {
  const { map, aspect } = ground;
  const d = (a: Spot, b: Spot) => battleDistance(a, b, map, aspect);
  if (d(from, to) <= want) return from;
  const width = battleScale(map).across;
  const cell = map.grid ? 100 / map.grid.cells : 0;
  const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, (a.y - b.y) * aspect);
  const free = (s: Spot) => taken.every((o) => apart(o, s) > (cell || 2) * 0.6);
  const onMap = (s: Spot) => s.x >= 0 && s.x <= 100 && s.y >= 0 && s.y <= 100;
  const snap = (s: Spot): Spot => {
    if (!map.grid) return { x: round2(s.x), y: round2(s.y) };
    const [x, y] = snapToGrid([s.x, s.y], map.grid, aspect);
    return { x: round2(x), y: round2(y) };
  };
  // Places all around the target, and along the way there for when it's too far.
  const places: Spot[] = [];
  const near = cell || (5 / width) * 100;
  for (let ring = 1; ring * near <= Math.max(near, (want / width) * 100) + 0.01 && ring <= 12; ring++)
    for (let i = 0; i < 8 * ring; i++) {
      const turn = (i / (8 * ring)) * 2 * Math.PI;
      // A square ring on a grid, so its corners count too.
      const r = map.grid?.kind === "square" ? (ring * near) / Math.max(Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))) : ring * near;
      places.push(snap({ x: to.x + r * Math.cos(turn), y: to.y + (r * Math.sin(turn)) / aspect }));
    }
  const reachable = places.filter((s) => onMap(s) && free(s) && d(s, to) <= want && d(from, s) <= speed).sort((a, b) => apart(from, a) - apart(from, b));
  if (reachable[0]) return reachable[0];
  const whole = apart(from, to);
  for (let share = 1; share > 0; share -= 0.04) {
    const s = snap({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share });
    if (whole > 0 && onMap(s) && free(s) && d(from, s) <= speed) return apart(s, to) < whole ? s : from;
  }
  return from;
}

/** What a foe nothing is known about does: the table fills in the rest. */
const intents = () => [
  t("Goes for whoever is nearest."),
  t("Goes for whoever hurt it last."),
  t("Holds its ground and waits for an opening."),
  t("Tries to get someone away from the others."),
  t("Falls back toward its friends."),
  t("Does something nobody expected. Ask the oracle what."),
];

const usableAgain = (def: Creature, x: Combatant, roll: Roller): { used: Combatant["used"]; back?: string } => {
  let used = x.used;
  let back: string | undefined;
  for (const u of foeUses(def))
    if (u.recharge && !usesLeft({ used }, u) && roll(6) >= u.recharge) {
      used = spendUse({ used }, u, -1);
      back = u.key;
    }
  return { used, back };
};

/**
 * One foe's turn. `others`: everyone in the fight as they are now. `target`: whom it should go for, when the table
 * wants someone else than it picked.
 */
export function foeTurn(
  { foe: x, def, plan, combat, others, ground, target }: { foe: Combatant; def?: Creature; plan?: Plan; combat: Pick<Combat, "round">; others: Standing[]; ground?: Ground; target?: string },
  reg: ContentRegistry,
  roll: Roller,
): FoeTurn {
  const words = plan?.[currentStep(plan, x, combat.round)].trim();
  const nothing: FoeTurn = { targets: [], blows: [], damage: 0 };
  const strikes = [...(def?.actions ?? []), ...(def?.bonusActions ?? [])].flatMap((p) => readStrike(p) ?? []);
  const prey = others.filter((o) => o.characterId && o.hp !== 0);
  if (!def || !strikes.length || !prey.length) return { ...nothing, text: words || pickOne(intents(), roll), targets: target ? [target] : [] };

  const { used, back } = usableAgain(def, x, roll);
  const state = { ...nothing, ...(used !== x.used ? { used } : {}), ...(back ? { back } : {}) };
  const spot = ground && x.pos;
  const scale = ground && battleScale(ground.map);
  const inFeet = (n: number) => n * (scale?.foot ?? 1);
  const away = (o: Standing) => (spot && o.pos ? battleDistance(spot, o.pos, ground.map, ground.aspect) : Infinity);
  const nearest = Math.min(...prey.map(away));
  const chosen =
    prey.find((o) => o.id === target) ??
    pickOne(
      prey.filter((o) => away(o) === nearest || nearest === Infinity),
      roll,
    );
  const speed = inFeet(Math.max(def.speed.walk ?? 0, def.speed.fly ?? 0) || 30);
  const taken = others.flatMap((o) => (o.id !== x.id && o.pos ? [o.pos] : []));
  const goTo = (want: number, by = speed): FoeTurn["move"] => {
    if (!spot || !chosen.pos || !ground) return undefined;
    const to = walkTo(spot, chosen.pos, want, by, ground, taken);
    return to === spot ? undefined : { ...to, far: battleDistance(spot, to, ground.map, ground.aspect) };
  };
  const after = (move: FoeTurn["move"]) => (ground && chosen.pos && (move ?? spot) ? battleDistance((move ?? spot)!, chosen.pos, ground.map, ground.aspect) : 0);

  // Something with a save, while it has it: a breath, a burst.
  const parts = [...def.actions, ...def.bonusActions];
  const blast = parts
    .flatMap((p) => {
      const limit = useOf(p.name);
      return limit && usesLeft({ used }, limit) > 0 ? (readBlast(p) ?? []) : [];
    })
    .at(0);
  if (blast) {
    const size = inFeet(blast.area?.size ?? 5);
    const move = goTo(size);
    if (after(move) <= size) {
      const from = move ?? spot;
      // Whoever stands close to the one it's aimed at is likely in it too; the table can say otherwise.
      const wide = blast.area ? size / (blast.area.shape === "circle" ? 1 : 2) : 0;
      const caught = from && chosen.pos ? prey.filter((o) => o.id === chosen.id || (o.pos && battleDistance(o.pos, chosen.pos!, ground!.map, ground!.aspect) <= wide / 2)) : [chosen];
      const damage = rollFormula(blast.dice, roll).total;
      const limit = useOf(blast.name)!;
      return {
        ...state,
        action: blast.name,
        targets: caught.map((o) => o.id),
        ...(move ? { move } : {}),
        save: { ability: blast.ability, dc: blast.dc, half: blast.half },
        damage,
        used: spendUse({ used }, limit, 1),
      };
    }
  }

  const melee = strikes.filter((s) => s.reach).sort((a, b) => total(b) - total(a))[0];
  const ranged = strikes.filter((s) => s.range).sort((a, b) => total(b) - total(a))[0];
  const keepsAway = !!readCreature(def, reg).ranged;
  // Close by it uses what hurts most; one that's better from afar stays there.
  const order = (keepsAway ? [ranged, melee] : [melee, ranged]).filter((s): s is Strike => !!s);
  const ways = order.map((s) => {
    const want = inFeet(far(s) === s.range && s !== melee ? far(s) : (s.reach ?? far(s)));
    const move = goTo(want);
    return { s, move, there: after(move) <= want };
  });
  const way = ways.find((w) => w.there);
  if (!way) {
    // Nothing gets there: it runs, twice as far.
    const move = goTo(inFeet(far(order[0])), speed * 2);
    return { ...state, targets: [chosen.id], ...(move ? { move } : {}), short: true };
  }
  const reachNow = after(way.move);
  const attacks = attacksOf(def, way.s, strikes).map((s) => (inFeet(far(s)) >= reachNow ? s : way.s));
  const blows = attacks.map((s): Blow => {
    const d = rollD20(s.bonus, "normal", roll);
    const critical = d.natural === 20;
    // Without an armour class to go by, the table says whether it hits.
    const hit = critical || (d.natural !== 1 && (chosen.ac === undefined || d.total >= chosen.ac));
    const damage = s.damage.reduce((n, k) => n + k.flat + (k.dice ? Math.max(0, rollFormula(k.dice, roll, critical).total) : 0), 0);
    return { name: s.name, total: d.total, hit, critical, damage };
  });
  return { ...state, action: way.s.name, targets: [chosen.id], ...(way.move ? { move: way.move } : {}), blows, damage: blows.reduce((n, b) => n + (b.hit ? b.damage : 0), 0) };
}
