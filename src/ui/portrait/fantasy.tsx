/** Portrait frames: fantasy. */
import { msg, t } from "@/i18n";
import { type Frame, at, around, ring, wavy, rot, wobble, pal, rectPath, GOLD } from "./draw";

export const FANTASY: Frame[] = [
  {
    id: "arcane",
    label: msg("Arcane"),
    genre: "fantasy",
    colors: pal("#6b3f8f", "#e0ae3a", "#3d2257", "#e9dcff"),
    clip: { inset: 10 },
    draw: (p) => (
      <>
        {ring(44.5, 9, p.main, { opacity: 0.92 })}
        {ring(44.5, 2.6, p.light, { strokeDasharray: "0.8 4.2" })}
        {ring(49.4, 1, p.accent)}
        {ring(39.8, 1, p.accent)}
        {around(4, (d, i) => {
          const [x, y] = at(44.5, d);
          return <path key={i} d={`M${x} ${y - 5.5} L${x + 3.6} ${y} L${x} ${y + 5.5} L${x - 3.6} ${y} Z`} transform={rot(d, x, y)} fill={p.accent} stroke={p.dark} strokeWidth="0.6" />;
        })}
      </>
    ),
  },
  {
    id: "dragon",
    label: msg("Ouroboros"),
    genre: "fantasy",
    colors: pal("#2f7a4b", "#e0ae3a"),
    clip: { inset: 11 },
    draw: (p) => {
      const [hx, hy] = at(44, 18);
      const [sx, sy] = at(44, 30);
      const [ex, ey] = at(44, 340);
      const body = `M${sx} ${sy} A44 44 0 1 1 ${ex} ${ey}`;
      return (
        <>
          {/* The body, biting its own tail at the top. */}
          <path d={body} fill="none" stroke={p.main} strokeWidth="9" strokeLinecap="round" />
          <path d={body} fill="none" stroke={p.light} strokeWidth="5" strokeDasharray="1.6 2.6" opacity="0.55" />
          {/* Spines along the back. */}
          {around(22, (d, i) => {
            if (d < 36 || d > 336) return null;
            const [a, b] = at(48.5, d - 3);
            const [c, e] = at(53, d);
            const [f, g] = at(48.5, d + 3);
            return <path key={i} d={`M${a} ${b} L${c} ${e} L${f} ${g} Z`} fill={p.dark} />;
          })}
          {/* The tail tip, in the mouth. */}
          <path d={`M${at(47, 340).join(" ")} L${at(44, 356).join(" ")} L${at(41, 340).join(" ")} Z`} fill={p.main} />
          <g transform={rot(108, hx, hy)}>
            <ellipse cx={hx} cy={hy} rx="9" ry="6.5" fill={p.main} stroke={p.dark} strokeWidth="1" />
            <path d={`M${hx - 3} ${hy - 6} L${hx - 7} ${hy - 12} L${hx} ${hy - 6.5} Z`} fill={p.dark} />
            <path d={`M${hx + 2} ${hy - 6} L${hx + 1} ${hy - 13} L${hx + 5} ${hy - 5.5} Z`} fill={p.dark} />
            <circle cx={hx + 2} cy={hy - 1.5} r="2" fill={p.accent} />
            <circle cx={hx + 2.4} cy={hy - 1.5} r="0.8" fill="#111" />
            <path d={`M${hx - 8} ${hy + 2.5} Q${hx - 2} ${hy + 4.5} ${hx + 5} ${hy + 3}`} fill="none" stroke={p.dark} strokeWidth="0.9" />
          </g>
        </>
      );
    },
  },
  {
    id: "elven",
    label: msg("Elven vines"),
    genre: "fantasy",
    colors: pal("#4f8f5a", "#e0ae3a", "#2a5432", "#c7e8b5"),
    clip: { inset: 11 },
    draw: (p) => (
      <>
        {ring(41, 1.6, p.accent)}
        <path d={wavy((d) => 45 + 2.6 * Math.sin((d * Math.PI) / 22.5))} fill="none" stroke={p.dark} strokeWidth="1.8" />
        {around(16, (d, i) => {
          const [x, y] = at(i % 2 ? 47.5 : 42.5, d + 5.6);
          return <ellipse key={i} cx={x} cy={y} rx="1.9" ry="4.2" transform={rot(d + (i % 2 ? 50 : -50), x, y)} fill={p.main} stroke={p.dark} strokeWidth="0.5" />;
        })}
        {around(8, (d, i) => {
          const [x, y] = at(48.5, d + 16);
          return <path key={i} d={`M${x} ${y} q2 -2.5 0 -4 q-2 -1 -2.5 1`} transform={rot(d, x, y)} fill="none" stroke={p.dark} strokeWidth="0.8" strokeLinecap="round" />;
        })}
        {around(4, (d, i) => {
          const [x, y] = at(45, d + 45);
          return <circle key={i} cx={x} cy={y} r="1.8" fill={p.light} stroke={p.accent} strokeWidth="0.6" />;
        })}
      </>
    ),
  },
  {
    id: "crown",
    label: msg("Crown"),
    genre: "fantasy",
    colors: GOLD,
    clip: { inset: 14 },
    draw: (p) => (
      <>
        {ring(38.5, 5, p.main)}
        {ring(41.5, 0.8, p.dark)}
        {around(12, (d, i) => {
          const [x, y] = at(38.5, d);
          return <circle key={i} cx={x} cy={y} r="1.2" fill={i % 3 ? p.light : p.accent} />;
        })}
        <path d="M27 18 L24 2 L35 10 L42 0 L50 8 L58 0 L65 10 L76 2 L73 18 Z" fill={p.main} stroke={p.dark} strokeWidth="1.2" strokeLinejoin="round" />
        <rect x="27" y="14" width="46" height="5" rx="1" fill={p.dark} />
        {[
          [24, 2],
          [42, 0],
          [58, 0],
          [76, 2],
        ].map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r="1.8" fill={p.light} stroke={p.dark} strokeWidth="0.5" />
        ))}
        <circle cx="50" cy="12" r="2.6" fill={p.accent} stroke={p.dark} strokeWidth="0.6" />
        <circle cx="36" cy="16.5" r="1.4" fill="#2f7a4b" />
        <circle cx="64" cy="16.5" r="1.4" fill="#2f4f9e" />
      </>
    ),
  },
  {
    id: "tarot",
    label: msg("Tarot card"),
    genre: "fantasy",
    colors: pal("#1d2350", "#e0ae3a", "#0b0e24", "#5a64b8"),
    box: [76, 120],
    clip: { path: rectPath(12, 20, 52, 74), rect: [12, 20, 52, 74] },
    draw: (p) => (
      <>
        <path d={`M5 1 H71 Q75 1 75 5 V115 Q75 119 71 119 H5 Q1 119 1 115 V5 Q1 1 5 1 Z ${rectPath(12, 20, 52, 74)}`} fillRule="evenodd" fill={p.main} stroke={p.accent} strokeWidth="1.2" />
        <rect x="5" y="5" width="66" height="110" rx="2" fill="none" stroke={p.accent} strokeWidth="0.6" strokeDasharray="2 1.4" />
        <rect x="12" y="20" width="52" height="74" fill="none" stroke={p.accent} strokeWidth="1.4" />
        <text x="38" y="15" textAnchor="middle" fontFamily="Alegreya, Georgia, serif" fontWeight="700" fontSize="7" fill={p.accent}>
          0
        </text>
        {/* A crescent and stars over the top. */}
        <path d="M22 13 a4 4 0 1 0 4 -5 a3 3 0 1 1 -4 5 Z" fill={p.accent} />
        {[
          [52, 10],
          [58, 14],
          [47, 15],
        ].map(([x, y]) => (
          <path
            key={x}
            d={`M${x} ${y - 2} L${x + 0.6} ${y - 0.6} L${x + 2} ${y} L${x + 0.6} ${y + 0.6} L${x} ${y + 2} L${x - 0.6} ${y + 0.6} L${x - 2} ${y} L${x - 0.6} ${y - 0.6} Z`}
            fill={p.accent}
          />
        ))}
        <rect x="10" y="99" width="56" height="12" rx="1" fill={p.dark} stroke={p.accent} strokeWidth="0.6" />
        <text x="38" y="107.5" textAnchor="middle" fontFamily="Alegreya, Georgia, serif" fontWeight="700" fontSize="6.4" letterSpacing="0.6" fill={p.accent}>
          {t("THE HERO")}
        </text>
      </>
    ),
  },
  {
    id: "inscription",
    label: msg("Fiery inscription"),
    genre: "fantasy",
    colors: pal("#e0ae3a", "#ff7a1a", "#8a6210", "#fff4d0"),
    clip: { inset: 12 },
    draw: (p, uid) => (
      <>
        <defs>
          <filter id={`fire-${uid}`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="0.9" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {ring(44, 10, p.main)}
        {ring(48.6, 1, p.light, { opacity: 0.8 })}
        {ring(39.4, 1, p.dark)}
        {/* Flowing script that is no language at all, glowing like hot metal. */}
        <g filter={`url(#fire-${uid})`}>
          {around(16, (d, i) => {
            const [x, y] = at(44, d);
            return (
              <path
                key={i}
                d={`M-4 0 q1 -2.6 2 0 t2 0 q0.6 -3 1.6 -0.4 q1 1.8 2.4 -0.6`}
                transform={`translate(${x} ${y}) rotate(${d + 90})`}
                fill="none"
                stroke={p.accent}
                strokeWidth="0.9"
                strokeLinecap="round"
              />
            );
          })}
        </g>
      </>
    ),
  },
  {
    id: "owl",
    label: msg("Wizard school"),
    genre: "fantasy",
    colors: pal("#5a2a2a", "#e0ae3a", "#2a1010", "#a86060"),
    clip: { inset: 10 },
    draw: (p) => (
      <>
        {ring(45, 8, p.main)}
        {ring(45, 2, p.accent, { strokeDasharray: "5 3" })}
        {ring(49.4, 0.8, p.accent)}
        {/* Floating candles. */}
        {[12, 88, 22].map((x, i) => (
          <g key={x} transform={`translate(${x} ${[30, 36, 12][i]})`}>
            <rect x="-1.4" y="0" width="2.8" height="7" fill="#f4efe2" stroke="#b8b4a8" strokeWidth="0.3" />
            <path d="M0 -3.4 q1.4 1.6 0 3 q-1.4 -1.4 0 -3 Z" fill="#ffb84a" />
          </g>
        ))}
        {/* An owl perched on the rim. */}
        <g transform="translate(72 8)">
          <ellipse cx="0" cy="4" rx="6" ry="7.5" fill="#8a6a4a" stroke="#4a3018" strokeWidth="0.6" />
          <ellipse cx="0" cy="6" rx="3.6" ry="4.6" fill="#d8c0a0" />
          <path d="M-5 -1.6 L-4 -5.4 L-2 -2.4 Z M5 -1.6 L4 -5.4 L2 -2.4 Z" fill="#8a6a4a" />
          <circle cx="-2.2" cy="0" r="2" fill="#fff" />
          <circle cx="2.2" cy="0" r="2" fill="#fff" />
          <circle cx="-2.2" cy="0.2" r="1.1" fill="#111" />
          <circle cx="2.2" cy="0.2" r="1.1" fill="#111" />
          <path d="M-0.8 1.6 L0 3 L0.8 1.6 Z" fill="#e0ae3a" />
        </g>
      </>
    ),
  },
  {
    id: "swords",
    label: msg("Throne of swords"),
    genre: "fantasy",
    colors: pal("#8a8f9c", "#5a3a20", "#2b2d3a", "#dfe3ea"),
    clip: { inset: 13 },
    draw: (p) => (
      <>
        {ring(39.5, 4, p.dark)}
        {/* Blades pointing out all round, of uneven length, hilts at the ring. */}
        {around(28, (d, i) => {
          const len = 8 + Math.abs(wobble(i)) * 6;
          const [x, y] = at(40, d);
          return (
            <g key={i} transform={`translate(${x} ${y}) rotate(${d})`}>
              <path d={`M-1 0 L-1 ${-len} L0 ${-len - 2.4} L1 ${-len} L1 0 Z`} fill={p.light} stroke={p.dark} strokeWidth="0.3" />
              <rect x="-2.4" y="-0.6" width="4.8" height="1.2" fill={p.main} />
              <rect x="-0.6" y="0.6" width="1.2" height="2.4" fill={p.accent} />
            </g>
          );
        })}
      </>
    ),
  },
];
