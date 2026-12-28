/**
 * The tapestry as a chart: every session a border of the kind sewn along the hem of a cloth, its pattern chosen by what
 * the session was mostly about. The patterns are plain counted-thread geometry (stars, lozenges) and a few drawn here
 * by hand; each is given as its right half from the middle column on, and repeats mirrored, so a border is always even
 * on both sides.
 */
import { type Band, type Motif, motifOf } from "../../core/tapestry";

/** A half pattern from a rule: is there a stitch `x` columns from the middle, `y` rows from the centre? */
const drawn = (half: number, height: number, stitch: (x: number, y: number) => boolean) =>
  Array.from({ length: height }, (_, row) => Array.from({ length: half }, (_, x) => (stitch(x, row - (height - 1) / 2) ? "#" : ".")).join(""));

/** The eight-pointed star of old samplers, small crosses between them. */
const STAR = drawn(10, 13, (x, y) => {
  const [low, high] = [Math.min(x, Math.abs(y)), Math.max(x, Math.abs(y))];
  return (low > 0 && high > low && low <= 3 && high - low <= 3) || Math.abs(x - 9) + Math.abs(y) <= 1;
});
/** Lozenges, one in another, like the faces of a die. */
const LOZENGE = drawn(8, 13, (x, y) => {
  const d = x + Math.abs(y);
  return d <= 1 || d === 3 || d === 4 || d === 6 || (x === 7 && Math.abs(y) >= 5);
});
/** Swords, points up and down in turn. */
const SWORD = ["#......##", "##.....##", "##......#", "##......#", "##..#####", "##.....##", "##.....##", "##.....##", "#####..##", "#......##", "#......##", "##.....##", "##......#"];
/** Hearts on their stems, as on wedding cloths. */
const HEART = [".##.....#.", "####...###", "#####...#.", "#####.....", "####....##", "###....###", "##....###.", "#.....##..", "#..##.##..", "#.###.##..", "####...##.", "##......##", "#........#"];
const PLAIN = ["#....#", ".#..#.", "..##..", ".#..#.", "#....#"];
const BORDERS: Record<Motif, string[]> = { battle: SWORD, magic: STAR, dice: LOZENGE, rest: HEART, quiet: PLAIN };

const CROWN = ["#....#....#", "##..###..##", "###.###.###", "###########", ".#########."];
const SPARK = ["..#..", "..#..", "##.##", "..#..", "..#.."];
const TEAR = ["..#..", "..#..", ".###.", ".###.", "..#.."];

/** Stitches across: more of them, smaller, as the cloth gets longer. Odd, so that there's a middle one. */
const WIDTHS = [95, 143, 191, 239];

/** A half pattern repeated, mirrored, from the middle of the cloth to both sides. */
function border(motif: Motif, across: number): string[] {
  const half = BORDERS[motif];
  const turn = half[0].length - 1;
  const middle = (across - 1) / 2;
  // No sword is cut by the edge of the cloth.
  const end = motif === "battle" ? Math.floor((middle - 4) / turn) * turn + 4 : middle;
  return half.map((row) =>
    Array.from({ length: across }, (_, i) => {
      const at = Math.abs(i - middle);
      const d = at % (2 * turn);
      return at > end ? "." : row[d > turn ? 2 * turn - d : d];
    }).join(""),
  );
}

/** Small signs in a row in the middle of the cloth. */
function signs(marks: string[][], across: number): string[] {
  const rows = marks[0].map((_, y) => marks.map((m) => m[y]).join("..."));
  const left = Math.floor((across - rows[0].length) / 2);
  return rows.map((r) => r.padStart(left + r.length, ".").padEnd(across, "."));
}

/** One session's rows: its border, then what's worth a sign of its own (a level gained, natural 20s, falls). */
function bandRows(b: Band, before: Band | undefined, across: number): string[] {
  const [gap, line] = [".".repeat(across), "#".repeat(across)];
  const marks = [...(before && before.level > 0 && b.level > before.level ? [CROWN] : []), ...Array<string[]>(Math.min(5, b.best)).fill(SPARK), ...Array<string[]>(Math.min(5, b.falls)).fill(TEAR)];
  return [...border(motifOf(b), across), gap, ...(marks.length ? [line, gap, ...signs(marks, across), gap] : []), line, gap];
}

/** The cloth for a space `shape` times as tall as wide: all of it if it fits, else the newest sessions. The oldest is at the top, as they were sewn. */
export function tapestryChart(cloth: Band[], shape: number): string {
  for (const across of WIDTHS) {
    const most = Math.floor(across * shape);
    const [gap, line] = [".".repeat(across), "#".repeat(across)];
    const bands = cloth.map((b, i) => bandRows(b, cloth[i - 1], across));
    let first = bands.length;
    for (let rows = 1; first > 0 && rows + bands[first - 1].length <= most; first--) rows += bands[first - 1].length;
    if (first > 0 && across !== WIDTHS.at(-1)) continue;
    return [line, gap, ...bands.slice(first).flat()].slice(0, -1).join("\n");
  }
  return "";
}
