/**
 * Small cross-stitch pictures, drawn stitch by stitch in the look's own thread colours: one for each festival in
 * Settings. Decoration only: hidden from screen readers. Also the pages' titles.
 */
import { useMemo, type ReactNode } from "react";
import type { Festival } from "../core/festivals";
import { cx } from "./kit";

export type Motif = "pine" | "clock" | "redlantern" | "mask" | "egg" | "sun" | "pumpkin";

/** Threads: b the accent, g gold, r red, m green, o orange, i plain. A dot is bare cloth. */
const PATTERNS: Record<Motif, string> = {
  pine: `
......g......
.....ggg.....
......m......
.....mmm.....
....mmrmm....
.....mmm.....
....mmmmm....
...mgmmmrm...
....mmmmm....
...mmmmmmm...
..mmrmmmgmm..
......i......
.....iii.....`,
  clock: `
....bbbbb....
..bb..g..bb..
.b....r....b.
.b....r....b.
b.....r.....b
b.....r.....b
bg....g....gb
b...........b
b...........b
.b.........b.
.b.........b.
..bb..g..bb..
....bbbbb....`,
  redlantern: `
......g......
....ggggg....
...rrrrrrr...
..rrgrrrgrr..
.rrrgrrrgrrr.
.rrrgrrrgrrr.
.rrrgrrrgrrr.
..rrgrrrgrr..
...rrrrrrr...
....ggggg....
......r......
.....r.r.....
.....r.r.....`,
  mask: `
...m.....m...
..r.m...m.r..
...r.g.g.r...
....g.g.g....
.bbb.....bbb.
bbbbbbbbbbbbb
bb...bbb...bb
bb...bbb...bb
bbbbbbgbbbbbb
.bbbbb.bbbbb.
..bbb...bbb..`,
  egg: `
.....bbb.....
....bbbbb....
...ggggggg...
...grgrgrg...
..ggggggggg..
..bbbbbbbbb..
..mbmbmbmbm..
..bbbbbbbbb..
..ggggggggg..
...grgrgrg...
...ggggggg...
....bbbbb....`,
  sun: `
......g......
......g......
..g.......g..
...g.ggg.g...
....grrrg....
...grrrrrg...
gg.grrrrrg.gg
...grrrrrg...
....grrrg....
...g.ggg.g...
..g.......g..
......g......
......g......`,
  pumpkin: `
......m......
.....mm......
...ooooooo...
.ooooooooooo.
ooo..ooo..ooo
ooo..ooo..ooo
ooooooooooooo
oo.o.o.o.o.oo
ooo.o.o.o.ooo
.ooooooooooo.
...ooooooo...`,
};

/** Each festival's picture, in Settings. */
export const FESTIVE: Record<Festival, Motif> = { christmas: "pine", newyear: "clock", carnival: "mask", lunar: "redlantern", easter: "egg", midsummer: "sun", halloween: "pumpkin" };

const THREAD: Record<string, string> = { b: "var(--thread-b)", g: "var(--thread-g)", r: "var(--thread-r)", m: "var(--thread-m)", o: "var(--thread-o)", i: "var(--thread-i)" };

/** One motif: a small x for every stitch. */
export function CrossStitch({ motif, className }: { motif: Motif; className?: string }) {
  const { rows, paths } = useMemo(() => {
    const rows = PATTERNS[motif].trim().split("\n");
    const paths = new Map<string, string>();
    rows.forEach((row, y) => {
      [...row].forEach((c, x) => {
        if (c !== ".") paths.set(c, `${paths.get(c) ?? ""}M${x + 0.2} ${y + 0.2}l.6 .6M${x + 0.8} ${y + 0.2}l-.6 .6`);
      });
    });
    return { rows, paths: [...paths] };
  }, [motif]);
  return (
    <svg aria-hidden="true" viewBox={`0 0 13 ${rows.length}`} className={className} fill="none" strokeWidth={0.36} strokeLinecap="round" data-motif={motif}>
      {paths.map(([c, d]) => (
        <path key={c} d={d} stroke={THREAD[c]} />
      ))}
    </svg>
  );
}

/** A page's title. */
export function PageTitle({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cx("font-serif text-4xl leading-none font-bold md:text-[3.25rem]", className)}>{children}</h2>;
}
