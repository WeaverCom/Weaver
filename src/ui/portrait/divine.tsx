/** Portrait frames: holy & infernal (angel, demon, sun, stained glass). */
import { msg } from "@/i18n";
import { around, at, type Frame, pal, ring, rot } from "./draw";

/** A wing on one side (s = -1 left, 1 right): layered feathers. */
const wing = (s: number, fill: string, edge: string) => (
  <g key={s}>
    {[0, 1, 2, 3, 4].map((k) => (
      <ellipse
        key={k}
        cx={50 + s * (44 + k * 1.2)}
        cy={34 + k * 7}
        rx={9 - k}
        ry="3.2"
        transform={rot(s * (-30 + k * 14), 50 + s * (44 + k * 1.2), 34 + k * 7)}
        fill={fill}
        stroke={edge}
        strokeWidth="0.6"
      />
    ))}
    <path d={`M${50 + s * 40} 30 Q${50 + s * 58} 22 ${50 + s * 56} 36 Q${50 + s * 50} 40 ${50 + s * 42} 42 Z`} fill={fill} stroke={edge} strokeWidth="0.6" />
  </g>
);

export const DIVINE: Frame[] = [
  {
    id: "halo",
    label: msg("Angelic"),
    genre: "divine",
    colors: pal("#e0ae3a", "#ffffff", "#8a6210", "#fff4d0"),
    clip: { inset: 10 },
    draw: (p) => (
      <>
        {wing(-1, p.accent, "#c9c3b0")}
        {wing(1, p.accent, "#c9c3b0")}
        {ring(45, 4, p.main)}
        {ring(41.5, 1, p.light)}
        <ellipse cx="50" cy="0" rx="17" ry="4.5" fill="none" stroke={p.main} strokeWidth="2.6" />
        <ellipse cx="50" cy="0" rx="17" ry="4.5" fill="none" stroke={p.light} strokeWidth="0.8" />
        {around(8, (d, i) => {
          const [x, y] = at(45, d + 22.5);
          return (
            <path
              key={i}
              d={`M${x} ${y - 2} L${x + 0.6} ${y - 0.6} L${x + 2} ${y} L${x + 0.6} ${y + 0.6} L${x} ${y + 2} L${x - 0.6} ${y + 0.6} L${x - 2} ${y} L${x - 0.6} ${y - 0.6} Z`}
              fill={p.light}
            />
          );
        })}
      </>
    ),
  },
  {
    id: "infernal",
    label: msg("Infernal"),
    genre: "divine",
    colors: pal("#8f1d1d", "#ff7a1a", "#3d0a0a", "#d65a4a"),
    clip: { inset: 10 },
    draw: (p) => (
      <>
        {/* Horns. */}
        {[-1, 1].map((s) => (
          <path
            key={s}
            d={`M${50 + s * 18} 10 C${50 + s * 24} -2 ${50 + s * 34} -6 ${50 + s * 40} -10 C${50 + s * 36} 0 ${50 + s * 34} 8 ${50 + s * 28} 14 Z`}
            fill="#2b1010"
            stroke={p.dark}
            strokeWidth="0.8"
          />
        ))}
        {ring(45, 8, p.main)}
        {ring(45, 2, p.accent, { strokeDasharray: "1 6", opacity: 0.8 })}
        {ring(49.5, 1, p.dark)}
        {/* Flames licking up from the bottom. */}
        {around(9, (d, i) => {
          if (d < 120 || d > 240) return null;
          const [x, y] = at(48, d);
          return <path key={i} d={`M${x - 3} ${y} Q${x - 2} ${y + 5} ${x} ${y + 8} Q${x + 2} ${y + 5} ${x + 3} ${y} Z`} fill={p.accent} transform={rot(d + 180, x, y)} />;
        })}
        {/* A pointed tail curling out on the right. */}
        <path d="M92 70 C100 74 102 84 96 90" fill="none" stroke="#2b1010" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M96 90 l-4 -1 l3 5 l2 -5 Z" fill="#2b1010" />
      </>
    ),
  },
  {
    id: "sun",
    label: msg("Sunburst"),
    genre: "divine",
    colors: pal("#f2b632", "#e8572a", "#8a5a08", "#fff0b8"),
    clip: { inset: 14 },
    draw: (p) => (
      <>
        {around(24, (d, i) => {
          const long = i % 2 === 0;
          const [a, b] = at(38, d - 5);
          const [c, e] = at(long ? 50 : 45, d);
          const [f, g] = at(38, d + 5);
          return <path key={i} d={`M${a} ${b} L${c} ${e} L${f} ${g} Z`} fill={long ? p.main : p.accent} stroke={p.dark} strokeWidth="0.4" />;
        })}
        {ring(38, 5, p.main)}
        {ring(35.8, 0.8, p.dark)}
        {ring(40.4, 0.8, p.dark)}
      </>
    ),
  },
  {
    id: "stained",
    label: msg("Stained glass"),
    genre: "divine",
    colors: pal("#2b2d3a", "#e0ae3a", "#111218", "#6c6f80"),
    clip: { inset: 13 },
    draw: (p) => {
      const glass = ["#c8302a", "#2f4f9e", "#e0ae3a", "#2f7a4b", "#6b3f8f", "#1f8fa8"];
      return (
        <>
          {/* A rose window: panes of coloured glass between lead lines. */}
          {around(16, (d, i) => {
            const [a, b] = at(37, d);
            const [c, e] = at(49, d);
            const [f, g] = at(49, d + 22.5);
            const [h, k] = at(37, d + 22.5);
            return (
              <path
                key={i}
                d={`M${a} ${b} L${c} ${e} A49 49 0 0 1 ${f} ${g} L${h} ${k} A37 37 0 0 0 ${a} ${b} Z`}
                fill={glass[i % glass.length]}
                opacity="0.85"
                stroke={p.main}
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            );
          })}
          {around(16, (d, i) => {
            const [x, y] = at(43, d + 11.25);
            return <circle key={i} cx={x} cy={y} r="1.6" fill="#fff" opacity="0.45" />;
          })}
          {ring(49, 1.6, p.main)}
          {ring(37, 2, p.main)}
          {ring(36, 0.6, p.accent)}
        </>
      );
    },
  },
];
