/**
 * Places the nodes of a small graph (the world's entries and their relations) so linked ones sit near
 * each other and nothing piles up: a plain force layout, the same every time for the same graph.
 */
export interface Point {
  x: number;
  y: number;
}

/** How big a square a graph of `n` nodes gets, for links about `k` long. */
export const graphSize = (n: number, k = 130) => Math.max(400, Math.round(k * 2.2 * Math.sqrt(Math.max(1, n))));

/** Positions in a `graphSize`×`graphSize` square, keyed by node id; linked nodes end up about `k` apart. */
export function layoutGraph(ids: string[], edges: [string, string][], k = 130, iterations = 300): Record<string, Point> {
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
  const links = edges.map(([a, b]) => [index.get(a), index.get(b)] as const).filter((l): l is readonly [number, number] => l[0] !== undefined && l[1] !== undefined && l[0] !== l[1]);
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
    for (const [a, b] of links) {
      const dx = pos[a].x - pos[b].x;
      const dy = pos[a].y - pos[b].y;
      const d = Math.max(0.01, Math.hypot(dx, dy));
      const f = (d * d) / k;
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
