/** Portrait frames: steampunk. */
import { msg } from "@/i18n";
import { type Frame, at, around, ring, wavy, hole, rot, pal } from "./draw";

export const STEAMPUNK: Frame[] = [
  {
    id: "gear",
    label: msg("Cogwheel"),
    genre: "steampunk",
    colors: pal("#b5793a", "#6b4a2b", "#5e3c18", "#f0c48a"),
    clip: { inset: 13 },
    draw: (p) => {
      const cog = (r1: number, r2: number, n: number, cx: number, cy: number) => wavy((d) => (((d * n) / 360) % 1 < 0.5 ? r2 : r1), n * 8, cx, cy);
      return (
        <>
          <path d={cog(43, 49, 18, 50, 50) + hole(38)} fillRule="evenodd" fill={p.main} stroke={p.dark} strokeWidth="1" strokeLinejoin="round" />
          {ring(39.5, 3, p.dark)}
          {around(8, (d, i) => {
            const [x, y] = at(42, d);
            return <circle key={i} cx={x} cy={y} r="1.4" fill={p.light} stroke={p.dark} strokeWidth="0.4" />;
          })}
          <path d={cog(9, 12, 9, 86, 86) + hole(3, 86, 86)} fillRule="evenodd" fill={p.accent} stroke={p.dark} strokeWidth="0.8" />
          <circle cx="86" cy="86" r="3.5" fill={p.dark} />
          <path d={cog(6, 8, 7, 12, 88)} fill={p.light} stroke={p.dark} strokeWidth="0.6" />
          <circle cx="12" cy="88" r="2.2" fill={p.dark} />
        </>
      );
    },
  },
  {
    id: "porthole",
    label: msg("Brass porthole"),
    genre: "steampunk",
    colors: pal("#c9a043", "#2f6f78", "#6e5415", "#f6e2a6"),
    clip: { inset: 13 },
    draw: (p) => (
      <>
        {ring(43, 12, p.main)}
        {ring(48.5, 1.4, p.dark)}
        {ring(37.5, 2.4, p.dark)}
        {ring(43, 1, p.light, { opacity: 0.6, strokeDasharray: "30 8 12 6" })}
        {around(8, (d, i) => {
          const [x, y] = at(43, d + 22.5);
          return (
            <g key={i}>
              <circle cx={x} cy={y} r="2.6" fill={p.dark} />
              <path d={`M${x - 1.6} ${y} h3.2 M${x} ${y - 1.6} v3.2`} stroke={p.light} strokeWidth="0.7" transform={rot(d * 2, x, y)} />
            </g>
          );
        })}
        {/* A pressure gauge on the side. */}
        <circle cx="90" cy="20" r="8" fill={p.light} stroke={p.dark} strokeWidth="1.6" />
        <path d="M84.5 22.5 A6 6 0 0 1 95.5 22.5" fill="none" stroke={p.accent} strokeWidth="1" strokeDasharray="0.6 1.2" />
        <line x1="90" y1="20" x2="94" y2="16" stroke="#a6303b" strokeWidth="1" strokeLinecap="round" />
        <circle cx="90" cy="20" r="1" fill={p.dark} />
      </>
    ),
  },
];
