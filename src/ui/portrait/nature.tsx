/** Portrait frames: nature. */
import { msg } from "@/i18n";
import { type Frame, at, around, ring, wavy, hole, rot, wobble, pal } from "./draw";

export const NATURE: Frame[] = [
  {
    id: "laurel",
    label: msg("Laurel"),
    genre: "nature",
    colors: pal("#2f7a4b", "#e0ae3a"),
    clip: { inset: 12 },
    draw: (p) => (
      <>
        {ring(39, 2.5, p.accent)}
        {around(28, (d, i) => {
          if (i === 0 || i === 1 || i === 27 || i === 14) return null;
          const [x, y] = at(44.5, d);
          return <ellipse key={i} cx={x} cy={y} rx="2.6" ry="5.2" transform={rot(d + (i < 14 ? 35 : -35), x, y)} fill={p.main} stroke={p.accent} strokeWidth="0.7" />;
        })}
        <circle cx="50" cy="94" r="3" fill={p.accent} stroke={p.dark} strokeWidth="0.8" />
      </>
    ),
  },
  {
    id: "flame",
    label: msg("Flames"),
    genre: "nature",
    colors: pal("#ff6a1f", "#ffd23f", "#9c2a08", "#ffb36b"),
    clip: { inset: 12 },
    draw: (p) => (
      <>
        <path d={wavy((d) => 43 + Math.max(0, Math.sin((d * Math.PI) / 18)) * (6 + 3 * wobble(Math.floor(d / 20))), 240) + hole(38)} fillRule="evenodd" fill={p.main} />
        <path d={wavy((d) => 41.5 + Math.max(0, Math.sin(((d + 10) * Math.PI) / 18)) * (3 + 2 * wobble(Math.floor(d / 20) + 5)), 240) + hole(38)} fillRule="evenodd" fill={p.accent} />
        {ring(38.5, 2, p.dark)}
        {around(6, (d, i) => {
          const [x, y] = at(50, d + 30);
          return <circle key={i} cx={x} cy={y} r="0.9" fill={p.accent} />;
        })}
      </>
    ),
  },
  {
    id: "frost",
    label: msg("Frost"),
    genre: "nature",
    colors: pal("#8fd3ff", "#ffffff", "#2b6f99", "#e3f5ff"),
    clip: { inset: 11 },
    draw: (p) => (
      <>
        <path d={wavy((d) => 45 + (Math.floor(d / 6) % 2 ? 1 : 4.5) * (0.6 + Math.abs(wobble(Math.floor(d / 6))) * 0.6), 120) + hole(39)} fillRule="evenodd" fill={p.light} opacity="0.9" />
        {ring(41, 4, p.main)}
        {ring(39, 0.8, p.dark, { opacity: 0.5 })}
        {around(6, (d, i) => {
          const [x, y] = at(45, d);
          return (
            <g key={i} stroke={p.dark} strokeWidth="0.8" strokeLinecap="round">
              {[0, 60, 120].map((a) => (
                <g key={a} transform={rot(a, x, y)}>
                  <line x1={x} y1={y - 4.5} x2={x} y2={y + 4.5} />
                  <path d={`M${x - 1.4} ${y - 3.4} L${x} ${y - 2.2} L${x + 1.4} ${y - 3.4} M${x - 1.4} ${y + 3.4} L${x} ${y + 2.2} L${x + 1.4} ${y + 3.4}`} fill="none" />
                </g>
              ))}
            </g>
          );
        })}
        {around(9, (d, i) => {
          if (d < 110 || d > 250) return null;
          const [x, y] = at(48, d);
          return <path key={i} d={`M${x - 1.6} ${y - 1} L${x + 1.6} ${y - 1} L${x} ${y + 4 + Math.abs(wobble(i)) * 4} Z`} fill={p.light} stroke={p.main} strokeWidth="0.5" />;
        })}
      </>
    ),
  },
  {
    id: "flowers",
    label: msg("Flower crown"),
    genre: "nature",
    colors: pal("#ff8fb1", "#ffd23f", "#b04a6c", "#ffe3ec"),
    clip: { inset: 11 },
    draw: (p) => (
      <>
        {ring(44, 2, "#4f8f5a")}
        {around(10, (d, i) => {
          const [x, y] = at(44, d + 18);
          return <ellipse key={i} cx={x} cy={y} rx="2" ry="4.4" transform={rot(d + 18 + 60, x, y)} fill="#4f8f5a" />;
        })}
        {around(10, (d, i) => {
          const [x, y] = at(44, d);
          const petal = i % 2 ? p.main : p.light;
          return (
            <g key={i}>
              {around(5, (a, k) => {
                const [px, py] = at(3.2, a, x, y);
                return <ellipse key={k} cx={px} cy={py} rx="2.4" ry="3.2" transform={rot(a, px, py)} fill={petal} stroke={p.dark} strokeWidth="0.4" />;
              })}
              <circle cx={x} cy={y} r="1.9" fill={p.accent} />
            </g>
          );
        })}
      </>
    ),
  },
  {
    id: "ocean",
    label: msg("Under the sea"),
    genre: "nature",
    colors: pal("#2a7fb8", "#ff9a3c", "#123c5a", "#a8dcf5"),
    clip: { inset: 11 },
    draw: (p) => (
      <>
        <path d={wavy((d) => 46 + 2.2 * Math.sin((d * Math.PI) / 15), 240) + hole(39)} fillRule="evenodd" fill={p.main} />
        <path d={wavy((d) => 44 + 1.4 * Math.sin(((d + 6) * Math.PI) / 15), 240) + hole(40.5)} fillRule="evenodd" fill={p.light} opacity="0.5" />
        {/* Seaweed on both sides of the bottom. */}
        {[-1, 1].map((s) => (
          <path key={s} d={`M${50 + s * 30} 96 q${s * -4} -8 0 -14 q${s * 4} -6 0 -12 q${s * -3} -4 0 -8`} fill="none" stroke="#3f9a52" strokeWidth="2.4" strokeLinecap="round" />
        ))}
        {/* Bubbles rising on the right, and a fish. */}
        {[
          [90, 40, 2.4],
          [94, 30, 1.6],
          [89, 22, 1.2],
          [93, 14, 0.9],
        ].map(([x, y, r]) => (
          <circle key={y} cx={x} cy={y} r={r} fill="none" stroke="#fff" strokeWidth="0.7" />
        ))}
        <g transform="translate(8 26)">
          <path d="M0 0 q6 -5 12 0 q-6 5 -12 0 Z M12 0 l5 -4 v8 Z" fill={p.accent} stroke="#a85a10" strokeWidth="0.5" />
          <circle cx="3" cy="-0.6" r="0.8" fill="#111" />
        </g>
      </>
    ),
  },
  {
    id: "mushroom",
    label: msg("Fairy ring"),
    genre: "nature",
    colors: pal("#4f8f5a", "#d9363e", "#2a5432", "#a8d8a0"),
    clip: { inset: 11 },
    draw: (p) => (
      <>
        {ring(44, 7, p.main)}
        {around(40, (d, i) => {
          const [x, y] = at(48, d);
          return <path key={i} d={`M${x - 1} ${y} l1 -3 l1 3 Z`} transform={rot(d, x, y)} fill={p.dark} />;
        })}
        {around(7, (d, i) => {
          const [x, y] = at(44, d + 10);
          const s = 0.8 + Math.abs(wobble(i)) * 0.5;
          return (
            <g key={i} transform={`translate(${x} ${y}) rotate(${d}) scale(${s})`}>
              <rect x="-1.6" y="-1" width="3.2" height="5" rx="1" fill="#f4efe2" stroke="#8a7f68" strokeWidth="0.4" />
              <path d="M-6 -0.5 Q-6 -7 0 -7 Q6 -7 6 -0.5 Z" fill={p.accent} stroke="#7a1a1e" strokeWidth="0.5" />
              <circle cx="-2.6" cy="-3.6" r="1" fill="#fff" />
              <circle cx="1.8" cy="-4.8" r="0.8" fill="#fff" />
              <circle cx="3" cy="-2" r="0.7" fill="#fff" />
            </g>
          );
        })}
      </>
    ),
  },
  {
    id: "autumn",
    label: msg("Autumn leaves"),
    genre: "nature",
    colors: pal("#8a5a34", "#e8572a", "#4a2c14", "#c8925e"),
    clip: { inset: 11 },
    draw: (p) => {
      const leaf = "M0 -6 L1.4 -3 L4 -4 L3 -1 L5.4 0 L2.6 1.4 L3.4 3.6 L0 2.6 L-3.4 3.6 L-2.6 1.4 L-5.4 0 L-3 -1 L-4 -4 L-1.4 -3 Z";
      const colors = [p.accent, "#e8a22a", "#c8302a", "#d9792a"];
      return (
        <>
          <path d={wavy((d) => 43.5 + 1.2 * Math.sin((d * Math.PI) / 9), 180)} fill="none" stroke={p.main} strokeWidth="2.4" />
          {around(14, (d, i) => {
            const [x, y] = at(45 + wobble(i) * 2.5, d);
            return (
              <g key={i} transform={`translate(${x} ${y}) rotate(${d + wobble(i + 3) * 60}) scale(${0.8 + Math.abs(wobble(i + 1)) * 0.5})`}>
                <path d={leaf} fill={colors[i % colors.length]} stroke={p.dark} strokeWidth="0.4" strokeLinejoin="round" />
                <path d="M0 4 V-4" stroke={p.dark} strokeWidth="0.4" />
              </g>
            );
          })}
        </>
      );
    },
  },
  {
    id: "moon",
    label: msg("Moon phases"),
    genre: "nature",
    colors: pal("#1d2350", "#f6e9b8", "#0b0e24", "#5a64b8"),
    clip: { inset: 11 },
    draw: (p, uid) => (
      <>
        {ring(44.5, 11, p.main)}
        {ring(49.6, 0.8, p.accent, { opacity: 0.6 })}
        {ring(39.4, 0.8, p.accent, { opacity: 0.6 })}
        {around(8, (d, i) => {
          const [x, y] = at(44.5, d);
          // From new moon (0) to full (4) and back: a lit disc with a shadow sliding across it.
          const lit = i <= 4 ? i / 4 : (8 - i) / 4;
          const off = (1 - lit) * 7 * (i <= 4 ? -1 : 1);
          return (
            <g key={i}>
              <circle cx={x} cy={y} r="3.4" fill="#3a4170" />
              <clipPath id={`moon-${uid}-${i}`}>
                <circle cx={x} cy={y} r="3.4" />
              </clipPath>
              <g clipPath={`url(#moon-${uid}-${i})`}>
                <circle cx={x} cy={y} r="3.4" fill={p.accent} />
                <circle cx={x + off} cy={y} r="3.4" fill="#3a4170" opacity={lit === 1 ? 0 : 1} />
              </g>
            </g>
          );
        })}
        {around(16, (d, i) => {
          const [x, y] = at(i % 2 ? 41 : 48, d + 11.25);
          return <circle key={i} cx={x} cy={y} r="0.5" fill={p.accent} />;
        })}
      </>
    ),
  },
];
