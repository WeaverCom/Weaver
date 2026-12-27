/**
 * Places the nodes of a small graph (the world's entries and their relations) so linked ones sit near
 * each other and nothing piles up: a plain force layout, the same every time for the same graph.
 */
export interface Point {
  x: number;
  y: number;
}

/** How big a square a graph of `n` nodes gets, for links about `k` long. */
export const graphSize = (n: number, k = 160) => Math.max(400, Math.round(k * 2.2 * Math.sqrt(Math.max(1, n))));

/** Positions in a `graphSize`×`graphSize` square, keyed by node id; linked nodes end up about `k` apart. */
export function layoutGraph(ids: string[], edges: [string, string][], k = 160, iterations = 300): Record<string, Point> {
  const n = ids.length;
  const out: Record<string, Point> = {};
  if (!n) return out;
  const size = graphSize(n, k);
  const index = new Map(ids.map((id, i) => [id, i]));
  // Start on a circle (golden-angle spiral), in a fixed order, so the result doesn't change between renders.
  const pos = ids.map((_, i) => {
    const r = (size / 2.4) * Math.sqrt((i + 0.5) / n);
    const a = i * 2.399963;
    return { x: size / 2 + r * Math.cos(a), y: size / 2 + r * Math.sin(a) };
  });
  // Several ties between the same two pull as one, and leave more room between them for their labels.
  const joined = new Map<string, { a: number; b: number; ties: number }>();
  for (const [from, to] of edges) {
    const [a, b] = [index.get(from), index.get(to)];
    if (a === undefined || b === undefined || a === b) continue;
    const key = `${Math.min(a, b)}|${Math.max(a, b)}`;
    const link = joined.get(key) ?? { a, b, ties: 0 };
    joined.set(key, { ...link, ties: link.ties + 1 });
  }
  const links = [...joined.values()];
  let temp = size / 10;
  for (let it = 0; it < iterations; it++) {
    const disp = pos.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        let dx = pos[i].x - pos[j].x;
        let dy = pos[i].y - pos[j].y;
        let d = Math.hypot(dx, dy);
        if (d < 0.01) {
          dx = 0.01 * (i - j);
          dy = 0.01;
          d = Math.hypot(dx, dy);
        }
        const f = (k * k) / d;
        disp[i].x += (dx / d) * f;
        disp[i].y += (dy / d) * f;
        disp[j].x -= (dx / d) * f;
        disp[j].y -= (dy / d) * f;
      }
    for (const { a, b, ties } of links) {
      const dx = pos[a].x - pos[b].x;
      const dy = pos[a].y - pos[b].y;
      const d = Math.max(0.01, Math.hypot(dx, dy));
      const f = (d * d) / (k * (0.7 + 0.3 * ties));
      disp[a].x -= (dx / d) * f;
      disp[a].y -= (dy / d) * f;
      disp[b].x += (dx / d) * f;
      disp[b].y += (dy / d) * f;
    }
    for (let i = 0; i < n; i++) {
      // A gentle pull to the middle keeps unlinked entries from drifting off.
      disp[i].x += (size / 2 - pos[i].x) * 0.001 * k;
      disp[i].y += (size / 2 - pos[i].y) * 0.001 * k;
      const d = Math.max(0.01, Math.hypot(disp[i].x, disp[i].y));
      const step = Math.min(d, temp);
      pos[i].x = Math.min(size, Math.max(0, pos[i].x + (disp[i].x / d) * step));
      pos[i].y = Math.min(size, Math.max(0, pos[i].y + (disp[i].y / d) * step));
    }
    temp = Math.max(0.5, temp * 0.97);
  }
  ids.forEach((id, i) => {
    out[id] = pos[i];
  });
  return out;
}

export interface GraphTie {
  id: string;
  from: string;
  to: string;
  label: string;
}
export interface DrawnTie {
  /** SVG path from one node to the edge of the other. */
  path: string;
  /** Middle of the label. */
  label: Point;
}
interface Box extends Point {
  /** Half its width and height; x and y are its middle. */
  w: number;
  h: number;
}

/** Space between the middles of ties that join the same two nodes: a line of text and some air. */
const FAN = 30;
/** Where along a tie its label may go, the best place first. */
const SPOTS = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74];

const overlap = (a: Box, b: Box) => Math.max(0, a.w + b.w - Math.abs(a.x - b.x)) * Math.max(0, a.h + b.h - Math.abs(a.y - b.y));
/** About the room a node with this name takes (an icon and one line, cut when long). */
const nodeBox = (at: Point, name: string): Box => ({ ...at, w: Math.min(176, 44 + name.length * 7.5) / 2, h: 15 });
const labelBox = (at: Point, label: string): Box => ({ ...at, w: label.length * 3.6 + 4, h: 9 });

/** Where a line coming from `a` meets the edge of a box, a little before it. */
function edgeOf(a: Point, box: Box): Point {
  const dx = a.x - box.x;
  const dy = a.y - box.y;
  const share = Math.min(1, (box.w + 4) / Math.max(0.01, Math.abs(dx)), (box.h + 4) / Math.max(0.01, Math.abs(dy)));
  return { x: box.x + dx * share, y: box.y + dy * share };
}

/**
 * How to draw the ties between placed nodes so each can be read: several between the same two nodes fan out
 * instead of lying on each other, and a label slides along its tie, away from nodes and labels already there.
 */
export function drawTies(ties: GraphTie[], nodes: { id: string; name: string; at: Point }[]): Record<string, DrawnTie> {
  const boxes = new Map(nodes.map((n) => [n.id, nodeBox(n.at, n.name)]));
  const pairOf = (x: GraphTie) => (x.from < x.to ? `${x.from}|${x.to}` : `${x.to}|${x.from}`);
  const pairs = new Map<string, string[]>();
  for (const x of ties) pairs.set(pairOf(x), [...(pairs.get(pairOf(x)) ?? []), x.id]);
  const taken = [...boxes.values()];
  const out: Record<string, DrawnTie> = {};
  for (const x of ties) {
    const a = boxes.get(x.from);
    const b = boxes.get(x.to);
    if (!a || !b) continue;
    const same = pairs.get(pairOf(x))!;
    // Which side is which goes by the pair, not by the tie's direction, or two opposite ones would bend the same way.
    const way = x.from < x.to ? 1 : -1;
    const d = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    const bend = (same.indexOf(x.id) - (same.length - 1) / 2) * FAN * way * 2;
    const c = { x: (a.x + b.x) / 2 - ((b.y - a.y) / d) * bend, y: (a.y + b.y) / 2 + ((b.x - a.x) / d) * bend };
    const end = edgeOf(c, b);
    let label = { x: 0, y: 0 };
    let least = Infinity;
    for (const s of x.label ? SPOTS : [0.5]) {
      const at = { x: (1 - s) ** 2 * a.x + 2 * s * (1 - s) * c.x + s * s * b.x, y: (1 - s) ** 2 * a.y + 2 * s * (1 - s) * c.y + s * s * b.y };
      const box = labelBox(at, x.label);
      const hidden = taken.reduce((n, t) => n + overlap(box, t), 0);
      if (hidden < least) [least, label] = [hidden, at];
      if (!hidden) break;
    }
    if (x.label) taken.push(labelBox(label, x.label));
    const n = (v: number) => Math.round(v * 10) / 10;
    out[x.id] = { path: `M${n(a.x)} ${n(a.y)} Q${n(c.x)} ${n(c.y)} ${n(end.x)} ${n(end.y)}`, label };
  }
  return out;
}
