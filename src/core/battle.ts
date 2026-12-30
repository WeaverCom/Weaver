/**
 * What players do on the battle map themselves: move their own token, lay down a spell's area, and say who they hit
 * for how much. It works like the GM's asks (core/asks.ts) the other way around: it travels on the player's
 * character, and the GM's device decides. Moves and areas count at once, within the GM's rule on when tokens may
 * move; damage waits until the GM says so. The GM's numbers for foes never leave their device.
 */
import { ask } from "./asks";
import type { BattleArea, Hit } from "./battleRecords";
import type { Campaign, Combat, Combatant } from "./campaign";
import { currentCombatant, hurtCombatant, turnOrder } from "./campaignTools";
import type { Character } from "./character";
import { distance, type MapData, type MapPoint, round2 } from "./mapData";

/** After this long, what a player did and the GM never answered no longer matters. */
const STALE_MS = 6 * 3_600_000;
/** How long a player's own move shows before the GM's device has said anything about it. */
const OWN_MOVE_MS = 60_000;
const HITS_KEPT = 20;
const ANSWERS_KEPT = 200;

type HasBattle = Pick<Character, "id" | "name" | "battle">;
type Table = Pick<Campaign, "combat" | "rules" | "party">;

const fresh = (at: string, now: number) => now - Date.parse(at) < STALE_MS;

/** A character's own fighter in the fight. */
export const fighterOf = (combat: Combat | undefined, characterId: string): Combatant | undefined => combat?.combatants.find((x) => x.characterId === characterId);

// ---------- moving ----------

/** May this fighter's player move its token now, by the GM's rule? */
export function mayMove(c: Pick<Campaign, "combat" | "rules">, who: string): boolean {
  if (!c.combat?.mapId || c.rules.tokenMoves === "off") return false;
  return c.rules.tokenMoves === "free" || currentCombatant(c.combat)?.id === who;
}

/** Whoever acted just before: their last move may arrive after the turn has passed. */
function actedBefore(combat: Combat): string | undefined {
  const order = turnOrder(combat);
  return order.length ? order[(combat.turn - 1 + order.length) % order.length]?.id : undefined;
}

/** GM's device: puts the players' latest moves on the map, each once. One that isn't allowed is dropped, and the token stays where it was. */
export function applyMoves<T extends Table>(c: T, now = Date.now()): T {
  const combat = c.combat;
  if (!combat?.active) return c;
  let changed = false;
  const combatants = combat.combatants.map((x) => {
    const move = x.characterId ? c.party.find((p) => p.id === x.characterId)?.battle.move : undefined;
    // By time, not by id: undoing something on a sheet brings back an older move, which mustn't count again.
    if (!move || move.who !== x.id || move.at <= (x.moved ?? "") || !fresh(move.at, now)) return x;
    changed = true;
    const allowed = mayMove(c, x.id) || (c.rules.tokenMoves === "turn" && actedBefore(combat) === x.id);
    return { ...x, moved: move.at, ...(allowed ? { pos: { x: move.x, y: move.y } } : {}) };
  });
  return changed ? { ...c, combat: { ...combat, combatants } } : c;
}

export const moveSelf = <T extends HasBattle>(ch: T, who: string, to: { x: number; y: number }, now = new Date().toISOString()): T => ({
  ...ch,
  battle: {
    ...ch.battle,
    move: { who, x: to.x, y: to.y, at: now },
    // A cone or a line starts at whoever makes it, so it comes along.
    ...(ch.battle.area && fromSelf(ch.battle.area) ? { area: { ...ch.battle.area, x: to.x, y: to.y } } : {}),
  },
  updatedAt: now,
});

// ---------- areas ----------

/** Does this shape start at its maker's token, and only turn? The others go anywhere. */
export const fromSelf = (a: Pick<BattleArea, "shape">): boolean => a.shape === "cone" || a.shape === "line";

export const layArea = <T extends HasBattle>(ch: T, area: BattleArea | undefined, now = new Date().toISOString()): T => ({ ...ch, battle: { ...ch.battle, area }, updatedAt: now });

/** The areas lying on the battle map now, from the party's characters. */
export function areasOf(c: Table): BattleArea[] {
  const combat = c.combat;
  if (!combat?.active || !combat.mapId) return [];
  const gone = new Set((combat.answers ?? []).map((a) => a.id));
  return c.party.flatMap(({ id, battle }) => {
    const a = battle.area;
    return a && a.mapId === combat.mapId && !gone.has(a.id) && fighterOf(combat, id)?.id === a.who ? [a] : [];
  });
}

/** Is a point inside an area? `aspect`: the picture's height / width. */
export function inArea(a: BattleArea, p: { x: number; y: number }, aspect: number): boolean {
  const dx = p.x - a.x;
  const dy = (p.y - a.y) * aspect;
  const near = 0.01;
  if (a.shape === "circle") return Math.hypot(dx, dy) <= a.size + near;
  if (a.shape === "square") return Math.abs(dx) <= a.size / 2 + near && Math.abs(dy) <= a.size / 2 + near;
  const turn = (a.angle * Math.PI) / 180;
  const along = dx * Math.cos(turn) + dy * Math.sin(turn);
  const across = Math.abs(dy * Math.cos(turn) - dx * Math.sin(turn));
  // Whoever makes it stands at its tip, and isn't in it.
  if (along <= near || along > a.size + near) return false;
  return across <= (a.shape === "cone" ? along / 2 : a.wide / 2) + near;
}

/** Everyone standing in an area, without whoever made it from their own place. */
export const caughtIn = (a: BattleArea, combat: Pick<Combat, "combatants">, aspect: number): Combatant[] => combat.combatants.filter((x) => x.pos && inArea(a, x.pos, aspect));

/** An area's outline, in the map's drawing units (both axes in % of the picture's width). A circle has none: it's drawn as one. */
export function areaCorners(a: BattleArea, aspect: number): MapPoint[] {
  const [x, y] = [a.x, a.y * aspect];
  if (a.shape === "circle") return [];
  if (a.shape === "square") {
    const r = a.size / 2;
    return [
      [x - r, y - r],
      [x + r, y - r],
      [x + r, y + r],
      [x - r, y + r],
    ];
  }
  const turn = (a.angle * Math.PI) / 180;
  const at = (along: number, across: number): MapPoint => [x + along * Math.cos(turn) - across * Math.sin(turn), y + along * Math.sin(turn) + across * Math.cos(turn)];
  return a.shape === "cone" ? [at(0, 0), at(a.size, -a.size / 2), at(a.size, a.size / 2)] : [at(0, -a.wide / 2), at(a.size, -a.wide / 2), at(a.size, a.wide / 2), at(0, a.wide / 2)];
}

/**
 * How big things are on a map: its own scale when the GM set one, else five feet to a cell of its grid, else a
 * picture a hundred feet across. `foot` is how much of the unit a foot is, for sizes that rules give in feet.
 */
export function battleScale(map: Pick<MapData, "width" | "unit" | "grid"> | undefined): { unit: string; across: number; foot: number } {
  if (map?.width) {
    const metres = /^(m|met(re|er)s?|metros?)$/i.test(map.unit.trim());
    return { unit: map.unit, across: map.width, foot: metres ? 0.3 : 1 };
  }
  return { unit: "ft", across: map?.grid ? map.grid.cells * 5 : 100, foot: 1 };
}

/** A size in the map's unit as a share of the picture's width (what areas keep), and back. */
export const toMap = (size: number, scale: { across: number }): number => round2(Math.min(100, Math.max(0.1, (size / scale.across) * 100)));
export const fromMap = (size: number, scale: { across: number }): number => Math.round((size / 100) * scale.across * 10) / 10;

/** How far apart two places are, in the map's unit, to the whole cell when it has a grid. */
export function battleDistance(a: { x: number; y: number }, b: { x: number; y: number }, map: Pick<MapData, "width" | "unit" | "grid"> | undefined, aspect: number): number {
  const scale = battleScale(map);
  if (map?.grid?.kind === "square") {
    // As the board game does it: a diagonal step costs the same as a straight one.
    const cell = 100 / map.grid.cells;
    const steps = Math.max(Math.round(Math.abs(b.x - a.x) / cell), Math.round((Math.abs(b.y - a.y) * aspect) / cell));
    return Math.round(steps * (scale.across / map.grid.cells) * 10) / 10;
  }
  return Math.round(distance([a.x, a.y], [b.x, b.y], aspect, scale.across));
}

/**
 * The area a spell's own text describes ("20-foot-radius Sphere", "15-foot Cone", "a Line 100 feet long and 5 feet
 * wide"), in feet. Nothing when it doesn't say one this way.
 */
export function areaInText(text: string): { shape: BattleArea["shape"]; size: number; wide?: number } | undefined {
  const found: { at: number; shape: BattleArea["shape"]; size: number; wide?: number }[] = [];
  const look = (re: RegExp, make: (m: RegExpExecArray) => Omit<(typeof found)[number], "at"> | undefined) => {
    const m = re.exec(text);
    const area = m && make(m);
    if (m && area && area.size > 0 && area.size <= 1_000) found.push({ at: m.index, ...area });
  };
  look(/(\d+)[- ]f(?:oo|ee)t[- ]radius/i, (m) => ({ shape: "circle", size: Number(m[1]) }));
  look(/(\d+)[- ]foot[- ]emanation/i, (m) => ({ shape: "circle", size: Number(m[1]) }));
  look(/(\d+)[- ]foot[- ]diameter/i, (m) => ({ shape: "circle", size: Number(m[1]) / 2 }));
  look(/(\d+)[- ]foot[- ]cone/i, (m) => ({ shape: "cone", size: Number(m[1]) }));
  look(/(\d+)[- ]f(?:oo|ee)t[- ](?:cube\b|square\b)/i, (m) => ({ shape: "square", size: Number(m[1]) }));
  look(/\bline\b[^.]*?(\d+) feet long and (\d+) feet wide/i, (m) => ({ shape: "line", size: Number(m[1]), wide: Number(m[2]) }));
  look(/(\d+)[- ]foot[- ]wide, (\d+)[- ]foot[- ]long line/i, (m) => ({ shape: "line", size: Number(m[2]), wide: Number(m[1]) }));
  const first = found.sort((a, b) => a.at - b.at)[0];
  if (!first) return undefined;
  const { at: _, ...area } = first;
  return area;
}

// ---------- damage ----------

/** Notes a hit on the character, for the GM. Those the GM has answered already are let go. */
export function sendHit<T extends HasBattle>(ch: T, hit: Omit<Hit, "id" | "at">, combat: Combat | undefined, now = new Date().toISOString()): T {
  const answered = new Set((combat?.answers ?? []).map((a) => a.id));
  const hits = ch.battle.hits.filter((h) => !answered.has(h.id));
  return { ...ch, battle: { ...ch.battle, hits: [...hits, { ...hit, id: crypto.randomUUID(), at: now }].slice(-HITS_KEPT) }, updatedAt: now };
}

export interface WaitingHit {
  hit: Hit;
  by: Pick<Character, "id" | "name">;
  to: Combatant[];
}

const waitingOf = (combat: Combat | undefined, chars: HasBattle[], now: number): WaitingHit[] => {
  if (!combat?.active) return [];
  const answered = new Set((combat.answers ?? []).map((a) => a.id));
  return chars
    .flatMap((by) =>
      by.battle.hits.flatMap((hit) => {
        if (answered.has(hit.id) || !fresh(hit.at, now) || fighterOf(combat, by.id)?.id !== hit.who) return [];
        const to = combat.combatants.filter((x) => hit.to.includes(x.id));
        return to.length ? [{ hit, by, to }] : [];
      }),
    )
    .sort((a, b) => a.hit.at.localeCompare(b.hit.at));
};

/** GM: the damage players sent that nobody has answered yet, oldest first. */
export const waitingHits = (c: Table, now = Date.now()): WaitingHit[] => waitingOf(c.combat, c.party, now);
/** Player: what they sent that their GM hasn't answered. */
export const myWaitingHits = (c: Pick<Campaign, "combat">, ch: HasBattle, now = Date.now()): WaitingHit[] => waitingOf(c.combat, [ch], now);

const answer = (c: Campaign, id: string, taken: boolean): Campaign =>
  c.combat ? { ...c, combat: { ...c.combat, answers: [...(c.combat.answers ?? []), { id, taken }].slice(-ANSWERS_KEPT) }, updatedAt: new Date().toISOString() } : c;

/** How much of a hit someone takes: all of it, half (a save made, a resistance), or nothing. */
export type Share = 1 | 0.5 | 0;

/**
 * GM: takes a hit. Foes lose the hit points at once; a party member whose player can be reached is asked, like
 * for any other damage.
 */
export function takeHit(c: Campaign, w: WaitingHit, shares: Record<string, Share>, reaches: (ch: Character) => boolean): Campaign {
  let next = answer(c, w.hit.id, true);
  const asked = new Map<number, string[]>();
  for (const x of w.to) {
    const n = Math.floor(w.hit.amount * (shares[x.id] ?? 1));
    if (!n) continue;
    const player = x.characterId ? c.party.find((p) => p.id === x.characterId) : undefined;
    if (player && reaches(player)) asked.set(n, [...(asked.get(n) ?? []), player.id]);
    else next = hurtCombatant(next, x.id, w.hit.heals ? -n : n);
  }
  for (const [amount, to] of asked) next = ask(next, { to, kind: w.hit.heals ? "heal" : "damage", amount });
  return next;
}

export const refuseHit = (c: Campaign, id: string): Campaign => answer(c, id, false);
/** GM: takes a player's area off the map. */
export const liftArea = (c: Campaign, id: string): Campaign => answer(c, id, true);

// ---------- the player's own view ----------

/**
 * The fight as a player's device shows it: what the GM shared, with the player's own latest move and area on top,
 * so they see them at once and not when the GM's device has answered.
 */
export function withOwnActs(combat: Combat, mine: HasBattle[], now = Date.now()): Combat {
  if (!combat.active) return combat;
  const own = new Map(mine.map((ch) => [ch.id, ch.battle]));
  const gone = new Set((combat.answers ?? []).map((a) => a.id));
  const fighters = new Set(combat.combatants.flatMap((x) => (x.characterId && own.has(x.characterId) ? [x.id] : [])));
  return {
    ...combat,
    combatants: combat.combatants.map((x) => {
      const move = x.characterId ? own.get(x.characterId)?.move : undefined;
      if (!move || move.who !== x.id || move.at <= (x.moved ?? "") || now - Date.parse(move.at) > OWN_MOVE_MS) return x;
      return { ...x, pos: { x: move.x, y: move.y } };
    }),
    areas: [
      ...(combat.areas ?? []).filter((a) => !fighters.has(a.who)),
      ...[...own.values()].flatMap(({ area: a }) => (a && a.mapId === combat.mapId && fighters.has(a.who) && !gone.has(a.id) ? [a] : [])),
    ],
  };
}
