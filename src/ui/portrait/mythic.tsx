/** Portrait frames: myth & legend (Norse, Egyptian, Japanese, Celtic). */
import { msg } from "@/i18n";
import { around, at, type Frame, pal, ring, rot, wavy } from "./draw";

/** Rune-like marks (in a 3 × 6 box), carved around the runestone. */
const RUNES = [
  "M0 0 V6 M0 1 L3 0 M0 3 L3 2",
  "M0 6 V0 L3 2 V6",
  "M0 0 V6 M0 2 L2 3 L0 4",
  "M0 6 V0 L2.5 1.5 L0 3 L3 6",
  "M3 0 L0 3 L3 6",
  "M0 0 L3 6 M3 0 L0 6",
  "M1.5 0 V6 M0 0 L1.5 2 L3 0",
  "M1.5 0 V6 M0 2 L1.5 0 L3 2",
  "M0 6 V0 L2.5 1.5 L0 3",
  "M0 0 V6 M3 0 V6 M0 1 L3 4",
];

/** A five-petal blossom. */
const blossom = (x: number, y: number, r: number, petal: string, heart: string, key: string | number) => (
  <g key={key}>
    {around(5, (a, k) => {
      const [px, py] = at(r, a, x, y);
      return <ellipse key={k} cx={px} cy={py} rx={r * 0.75} ry={r} transform={rot(a, px, py)} fill={petal} />;
    })}
    <circle cx={x} cy={y} r={r * 0.45} fill={heart} />
  </g>
);

export const MYTHIC: Frame[] = [
  {
    id: "norse",
    label: msg("Runestone"),
    genre: "mythic",
    colors: pal("#8a8d94", "#a6303b", "#3c3e44", "#c9ccd2"),
    clip: { inset: 11 },
    draw: (p) => (
      <>
        {ring(44.5, 10, p.main)}
        {ring(49.4, 1.2, p.dark)}
        {ring(39.6, 1.2, p.dark)}
        {/* Weathered stone: a few darker patches. */}
        {ring(44.5, 10, p.dark, { strokeDasharray: "7 19 3 23", opacity: 0.18 })}
        {around(18, (d, i) => {
          const [x, y] = at(44.5, d);
          return (
            <path
              key={i}
              d={RUNES[i % RUNES.length]}
              transform={`translate(${x} ${y}) rotate(${d}) translate(-1.5 -3)`}
              fill="none"
              stroke={i % 6 === 0 ? p.accent : p.dark}
              strokeWidth="0.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}
      </>
    ),
  },
  {
    id: "egypt",
    label: msg("Pharaoh"),
    genre: "mythic",
    colors: pal("#e0ae3a", "#2f4f9e", "#8a6210", "#fff4d0"),
    clip: { inset: 12 },
    draw: (p) => (
      <>
        {ring(43, 9, p.main)}
        {/* Lapis bands, like a pharaoh's collar. */}
        {ring(43, 9, p.accent, { strokeDasharray: "2.2 2.6" })}
        {ring(47.6, 1, p.dark)}
        {ring(38.4, 1, p.dark)}
        {/* The winged sun on top. */}
        {[-1, 1].map((s) => (
          <g key={s}>
            {[0, 1, 2, 3].map((k) => (
              <path
                key={k}
                d={`M${50 + s * 6} ${4 + k * 1.6} Q${50 + s * (18 + k * 4)} ${-1 + k * 2.4} ${50 + s * (30 - k * 3)} ${6 + k * 2.2} Q${50 + s * 16} ${7 + k * 1.6} ${50 + s * 6} ${7 + k * 1.6} Z`}
                fill={k % 2 ? p.accent : p.main}
                stroke={p.dark}
                strokeWidth="0.4"
              />
            ))}
          </g>
        ))}
        <circle cx="50" cy="6" r="5" fill="#c8302a" stroke={p.dark} strokeWidth="0.7" />
        {/* An ankh at the bottom. */}
        <g transform="translate(50 92)" fill={p.main} stroke={p.dark} strokeWidth="0.6">
          <path d="M0 -8.5 a3.2 3.6 0 1 1 0.01 0 Z M0 -7.2 a1.9 2.3 0 1 0 0.01 0 Z" fillRule="evenodd" />
          <rect x="-5" y="-2" width="10" height="2" />
          <rect x="-1.1" y="-1" width="2.2" height="8" />
        </g>
      </>
    ),
  },
  {
    id: "sakura",
    label: msg("Sakura"),
    genre: "mythic",
    colors: pal("#b3262e", "#ffb7c9", "#5c1015", "#f0a0a6"),
    clip: { inset: 9 },
    draw: (p) => (
      <>
        {ring(45, 5, p.main)}
        {ring(41.6, 0.8, p.dark)}
        {/* A cherry branch over the top left. */}
        <path d={`M${at(47, 200).join(" ")} A47 47 0 0 1 ${at(47, 20).join(" ")}`} fill="none" stroke="#4a2c1c" strokeWidth="2.4" strokeLinecap="round" />
        {[
          [250, 8],
          [290, 12],
          [330, 6],
        ].map(([d, len]) => {
          const [x, y] = at(47, d);
          const [x2, y2] = at(47 + len, d + 8);
          return <line key={d} x1={x} y1={y} x2={x2} y2={y2} stroke="#4a2c1c" strokeWidth="1.4" strokeLinecap="round" />;
        })}
        {[215, 240, 262, 285, 305, 322, 345, 8].map((d, i) => {
          const [x, y] = at(i % 2 ? 50 : 46, d);
          return blossom(x, y, i % 3 ? 2.4 : 3, i % 2 ? p.accent : p.light, "#ffe08a", d);
        })}
        {/* A red seal, bottom right. */}
        <rect x="78" y="80" width="12" height="12" rx="1.5" fill={p.main} transform={rot(-8, 84, 86)} />
        <path d="M81 83 h6 M84 83 v7 M81.5 87 h5 M82 90 l2 -3 l2 3" fill="none" stroke="#fff" strokeWidth="0.9" strokeLinecap="round" transform={rot(-8, 84, 86)} />
      </>
    ),
  },
  {
    id: "celtic",
    label: msg("Celtic knot"),
    genre: "mythic",
    colors: pal("#2f7a4b", "#e0ae3a", "#163d25", "#8fd0a6"),
    clip: { inset: 11 },
    draw: (p) => {
      const a = wavy((d) => 44.5 + 3 * Math.sin((d * Math.PI) / 15), 240);
      const b = wavy((d) => 44.5 - 3 * Math.sin((d * Math.PI) / 15), 240);
      return (
        <>
          {ring(44.5, 11, p.dark, { opacity: 0.85 })}
          {/* Two strands, outlined, crossing over and under. */}
          {[a, b].map((d, i) => (
            <g key={d.length + i}>
              <path d={d} fill="none" stroke={p.dark} strokeWidth="3.6" />
              <path d={d} fill="none" stroke={i ? p.main : p.accent} strokeWidth="2" />
            </g>
          ))}
          {ring(49.8, 0.8, p.accent)}
          {ring(39.2, 0.8, p.accent)}
        </>
      );
    },
  },
];
