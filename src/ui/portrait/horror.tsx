/** Portrait frames: horror. */
import { msg } from "@/i18n";
import { type Frame, at, around, ring, wavy, rot, wobble, pal } from "./draw";

export const HORROR: Frame[] = [
  {
    id: "bones",
    label: msg("Bones"),
    genre: "horror",
    colors: pal("#ece3cc", "#a6303b", "#5b5242", "#fffaf0"),
    clip: { inset: 11 },
    draw: (p) => (
      <>
        {ring(44, 9, "#2b2621")}
        {around(8, (d, i) => {
          const [x1, y1] = at(44, d + 12);
          const [x2, y2] = at(44, d + 33);
          const dx = (x2 - x1) / 14;
          const dy = (y2 - y1) / 14;
          return (
            <g key={i} stroke={p.dark} strokeWidth="0.6" fill={p.main}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={p.main} strokeWidth="3.4" strokeLinecap="round" />
              {[
                [x1, y1],
                [x2, y2],
              ].map(([x, y]) => (
                <g key={x}>
                  <circle cx={x - dy * 1.1} cy={y + dx * 1.1} r="2.1" />
                  <circle cx={x + dy * 1.1} cy={y - dx * 1.1} r="2.1" />
                </g>
              ))}
            </g>
          );
        })}
        {around(4, (d, i) => {
          const [x, y] = at(44, d);
          return (
            <g key={i} transform={rot(d, x, y)}>
              <path d={`M${x - 6} ${y} a6 6.4 0 1 1 12 0 v2.6 h-2.4 v2.4 h-7.2 v-2.4 h-2.4 Z`} fill={p.light} stroke={p.dark} strokeWidth="0.7" />
              <circle cx={x - 2.4} cy={y - 0.5} r="1.7" fill="#1a1614" />
              <circle cx={x + 2.4} cy={y - 0.5} r="1.7" fill="#1a1614" />
              <circle cx={x - 2.4} cy={y - 0.5} r="0.5" fill={p.accent} />
              <circle cx={x + 2.4} cy={y - 0.5} r="0.5" fill={p.accent} />
              <path d={`M${x} ${y + 1} l-0.9 1.6 h1.8 Z`} fill="#1a1614" />
            </g>
          );
        })}
      </>
    ),
  },
  {
    id: "tentacles",
    label: msg("Tentacles"),
    genre: "horror",
    colors: pal("#5b3a7a", "#c6f06a", "#2d1a40", "#c9a6e6"),
    clip: { inset: 11 },
    draw: (p) => (
      <>
        {ring(44, 8, p.dark)}
        {around(7, (d, i) => (
          <g key={i} transform={rot(d + wobble(i) * 20)}>
            <path d="M44 -1 C38 4 50 7 46 12 C43 16 49 16 47 19 C46 20.5 44.5 19.5 45.5 18.5" fill="none" stroke={p.main} strokeWidth="4.2" strokeLinecap="round" />
            <path d="M44 -1 C38 4 50 7 46 12" fill="none" stroke={p.light} strokeWidth="0.9" strokeDasharray="0.1 2.4" strokeLinecap="round" />
          </g>
        ))}
        {around(3, (d, i) => {
          const [x, y] = at(44, d + 60);
          return (
            <g key={i}>
              <circle cx={x} cy={y} r="2.6" fill={p.accent} />
              <ellipse cx={x} cy={y} rx="0.6" ry="2" fill="#111" />
            </g>
          );
        })}
      </>
    ),
  },
  {
    id: "drip",
    label: msg("Dripping"),
    genre: "horror",
    colors: pal("#9c1424", "#ff4d5e", "#4e0a12", "#e0606e"),
    clip: { inset: 9 },
    draw: (p) => (
      <>
        {ring(45, 7, p.main)}
        {ring(41.6, 0.8, p.dark)}
        {around(14, (d, i) => {
          if (d < 95 || d > 265) return null;
          const [x, y] = at(47, d);
          const len = 3 + Math.abs(wobble(i + 3)) * 7;
          return <path key={i} d={`M${x - 1.8} ${y - 2} v${len} a1.8 1.8 0 0 0 3.6 0 v-${len} Z`} fill={p.main} />;
        })}
        {around(5, (d, i) => {
          const [x, y] = at(46, d + 20);
          return <ellipse key={i} cx={x - 1} cy={y - 1.6} rx="1.2" ry="0.7" fill={p.light} opacity="0.6" />;
        })}
      </>
    ),
  },
  {
    id: "spider",
    label: msg("Spiderweb"),
    genre: "horror",
    colors: pal("#cfd2d8", "#a6303b", "#22242b", "#ffffff"),
    clip: { inset: 11 },
    draw: (p) => (
      <>
        {ring(44.5, 9, p.dark)}
        {around(12, (d, i) => {
          const [a, b] = at(40, d);
          const [c, e] = at(49.5, d);
          return <line key={i} x1={a} y1={b} x2={c} y2={e} stroke={p.main} strokeWidth="0.6" />;
        })}
        {[42.5, 45.5, 48.5].map((r) => (
          <path key={r} d={wavy((d) => r - 1.2 * Math.abs(Math.sin((d * Math.PI) / 30)), 240)} fill="none" stroke={p.main} strokeWidth="0.5" />
        ))}
        <line x1="78" y1="16" x2="78" y2="30" stroke={p.main} strokeWidth="0.5" />
        <g transform="translate(78 33)">
          {[-1, 1].map((s) => [-2, 0, 2, 4].map((k) => <path key={`${s}${k}`} d={`M0 ${k * 0.5} q${s * 3} ${-2 + k} ${s * 4.5} ${k * 0.8 + 1.5}`} fill="none" stroke="#111" strokeWidth="0.7" />))}
          <ellipse cx="0" cy="1.6" rx="2.4" ry="3" fill="#111" />
          <circle cx="0" cy="-1.6" r="1.6" fill="#111" />
          <path d="M-0.8 1 h1.6 l-0.8 1.6 Z" fill={p.accent} />
        </g>
      </>
    ),
  },
  {
    id: "vampire",
    label: msg("Vampire"),
    genre: "horror",
    colors: pal("#5a0f1e", "#1d1d22", "#2a0610", "#b0404f"),
    clip: { inset: 10 },
    draw: (p) => (
      <>
        {/* Bat wings, scalloped. */}
        {[-1, 1].map((s) => (
          <path
            key={s}
            d={`M${50 + s * 40} 34 Q${50 + s * 52} 18 ${50 + s * 60} 26 Q${50 + s * 56} 34 ${50 + s * 58} 40 Q${50 + s * 52} 40 ${50 + s * 52} 48 Q${50 + s * 47} 46 ${50 + s * 44} 54 Z`}
            fill={p.accent}
            stroke="#000"
            strokeWidth="0.6"
          />
        ))}
        {ring(45, 7, p.main)}
        {ring(49, 1, "#000")}
        {ring(41.4, 1, p.light, { opacity: 0.6 })}
        {/* Fangs at the bottom, and a drop. */}
        <path d="M44 88 l2 7 l2 -7 Z M52 88 l2 7 l2 -7 Z" fill="#fff" stroke="#555" strokeWidth="0.4" />
        <path d="M55 95 q1 2 0 3 q-1 -1 0 -3 Z" fill="#c8102e" />
        {/* Little bats. */}
        {[
          [18, 6, 1],
          [84, 10, 0.8],
        ].map(([x, y, k]) => (
          <path key={x} d={`M${x} ${y} q-3 -3 -6 0 q2 0 2 2 q2 -1 4 1 q2 -2 4 -1 q0 -2 2 -2 q-3 -3 -6 0 Z`} transform={`translate(${x * (1 - k)} ${y * (1 - k)}) scale(${k})`} fill={p.accent} />
        ))}
      </>
    ),
  },
  {
    id: "eyes",
    label: msg("Eldritch eyes"),
    genre: "horror",
    colors: pal("#4a2a5a", "#e0d040", "#22122c", "#8f6aa3"),
    clip: { inset: 11 },
    draw: (p) => (
      <>
        {ring(44.5, 11, p.main)}
        {ring(44.5, 11, p.dark, { strokeDasharray: "3 5 1 4", opacity: 0.4 })}
        {around(11, (d, i) => {
          const [x, y] = at(44.5 + wobble(i) * 1.5, d + wobble(i + 2) * 8);
          const r = 2.6 + Math.abs(wobble(i + 5)) * 2.4;
          return (
            <g key={i} transform={rot(d + 90, x, y)}>
              <ellipse cx={x} cy={y} rx={r * 1.4} ry={r} fill="#f4efe2" stroke={p.dark} strokeWidth="0.6" />
              <circle cx={x + wobble(i) * r * 0.3} cy={y} r={r * 0.7} fill={p.accent} />
              <ellipse cx={x + wobble(i) * r * 0.3} cy={y} rx={r * 0.18} ry={r * 0.6} fill="#111" />
            </g>
          );
        })}
      </>
    ),
  },
  {
    id: "tombstone",
    label: msg("Tombstone"),
    genre: "horror",
    colors: pal("#9a9ca3", "#4f8f5a", "#4a4c52", "#c9ccd2"),
    box: [88, 108],
    clip: { path: "M18 78 V44 A26 26 0 0 1 70 44 V78 Z", rect: [18, 18, 52, 60] },
    draw: (p) => (
      <>
        <path d="M6 100 V44 A38 38 0 0 1 82 44 V100 Z M18 78 V44 A26 26 0 0 1 70 44 V78 Z" fillRule="evenodd" fill={p.main} stroke={p.dark} strokeWidth="1.2" />
        <path d="M18 78 V44 A26 26 0 0 1 70 44 V78 Z" fill="none" stroke={p.dark} strokeWidth="1" />
        <text x="44" y="92" textAnchor="middle" fontFamily="Alegreya, Georgia, serif" fontWeight="900" fontSize="9" letterSpacing="1" fill={p.dark}>
          R.I.P.
        </text>
        {/* A crack, moss and grass at the foot. */}
        <path d="M74 18 l-3 6 l3 3 l-2 6" fill="none" stroke={p.dark} strokeWidth="0.8" />
        <path d="M10 40 q4 -4 8 -2 q-2 3 -8 2 Z M76 60 q4 2 4 6 q-4 -1 -4 -6 Z" fill={p.accent} opacity="0.8" />
        {Array.from({ length: 22 }, (_, i) => (
          <path key={i} d={`M${2 + i * 4} 108 l${1 + wobble(i)} -${5 + Math.abs(wobble(i + 9)) * 4} l1.6 ${5 + Math.abs(wobble(i + 9)) * 4} Z`} fill={p.accent} />
        ))}
      </>
    ),
  },
  {
    id: "lights",
    label: msg("String lights"),
    genre: "horror",
    colors: pal("#2b2d3a", "#ff4d4d", "#111218", "#6c6f80"),
    clip: { inset: 10 },
    draw: (p, uid) => {
      const bulbs = ["#ff4d4d", "#ffd23f", "#3fb8ff", "#7ee05a", "#ff8fc2"];
      return (
        <>
          <defs>
            <filter id={`bulb-${uid}`} x="-100%" y="-100%" width="300%" height="300%">
              <feGaussianBlur stdDeviation="1.4" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          {ring(45, 8, p.main)}
          {/* A sagging wire with coloured bulbs, one of them flickering out. */}
          <path d={wavy((d) => 45 + 2 * Math.abs(Math.sin((d * Math.PI) / 30)), 240)} fill="none" stroke={p.dark} strokeWidth="0.9" />
          {around(12, (d, i) => {
            const [x, y] = at(47, d + 15);
            return (
              <g key={i} transform={rot(d + 15 + 180, x, y)}>
                <rect x={x - 1} y={y - 2} width="2" height="2" fill="#333" />
                <ellipse cx={x} cy={y + 1.8} rx="1.8" ry="2.6" fill={bulbs[i % bulbs.length]} opacity={i === 7 ? 0.25 : 1} filter={i === 7 ? undefined : `url(#bulb-${uid})`} />
              </g>
            );
          })}
        </>
      );
    },
  },
  {
    id: "apocalypse",
    label: msg("Apocalypse"),
    genre: "horror",
    colors: pal("#6b6f5a", "#e8c82a", "#2b2d24", "#a8ab94"),
    clip: { inset: 11 },
    draw: (p) => (
      <>
        {ring(44.5, 10, p.main)}
        {ring(44.5, 10, p.dark, { strokeDasharray: "2 7 5 4", opacity: 0.35 })}
        {/* Barbed wire twisted round, and a hazard sign. */}
        <path d={wavy((d) => 44.5 + 1.6 * Math.sin((d * Math.PI) / 10), 240)} fill="none" stroke="#3a3c40" strokeWidth="1" />
        <path d={wavy((d) => 44.5 - 1.6 * Math.sin((d * Math.PI) / 10), 240)} fill="none" stroke="#5a5c60" strokeWidth="1" />
        {around(18, (d, i) => {
          const [x, y] = at(44.5, d);
          return <path key={i} d={`M${x - 2} ${y - 2} L${x + 2} ${y + 2} M${x + 2} ${y - 2} L${x - 2} ${y + 2}`} stroke="#3a3c40" strokeWidth="0.8" />;
        })}
        <g transform="translate(84 84)">
          <path d="M0 -9 L9 7 H-9 Z" fill={p.accent} stroke="#111" strokeWidth="1" strokeLinejoin="round" />
          <text x="0" y="5" textAnchor="middle" fontFamily="Impact, 'Arial Black', sans-serif" fontWeight="900" fontSize="9" fill="#111">
            !
          </text>
        </g>
      </>
    ),
  },
];
