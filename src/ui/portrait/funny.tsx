/** Portrait frames: funny. */
import { msg } from "@/i18n";
import { type Frame, at, around, ring, wavy, hole, rot, wobble, pal } from "./draw";

export const FUNNY: Frame[] = [
  {
    id: "cat",
    label: msg("Cat ears"),
    genre: "funny",
    colors: pal("#f08a3c", "#ff9eb8", "#8a4512", "#ffd2ad"),
    clip: { inset: 8 },
    draw: (p) => (
      <>
        {[-1, 1].map((s) => (
          <g key={s}>
            <path d={`M${50 + s * 16} 8 L${50 + s * 38} -6 L${50 + s * 36} 22 Z`} fill={p.main} stroke={p.dark} strokeWidth="1" strokeLinejoin="round" />
            <path d={`M${50 + s * 20} 9 L${50 + s * 35} 0 L${50 + s * 34} 17 Z`} fill={p.accent} />
            {[0, 1, 2].map((k) => (
              <line key={k} x1={50 + s * 41} y1={58 + k * 4} x2={50 + s * 53} y2={55 + k * 6} stroke={p.dark} strokeWidth="0.8" strokeLinecap="round" />
            ))}
          </g>
        ))}
        {ring(46, 5, p.main)}
        {ring(46, 1.5, p.dark, { strokeDasharray: "6 4", opacity: 0.35 })}
        {[-1, 1].map((s) => (
          <g key={s} transform={`translate(${50 + s * 15} 96)`}>
            <ellipse cx="0" cy="0" rx="7" ry="5" fill={p.light} stroke={p.dark} strokeWidth="0.8" />
            <ellipse cx="0" cy="1" rx="2.6" ry="2" fill={p.accent} />
            {[-3.4, 0, 3.4].map((x) => (
              <circle key={x} cx={x} cy="-2.4" r="1.2" fill={p.accent} />
            ))}
          </g>
        ))}
      </>
    ),
  },
  {
    id: "googly",
    label: msg("Googly eyes"),
    genre: "funny",
    colors: pal("#3fa34d", "#111111", "#1f5a27", "#bdf0c4"),
    clip: { inset: 9 },
    draw: (p) => (
      <>
        {ring(45, 8, p.main)}
        {ring(45, 2, p.light, { strokeDasharray: "0.1 5", strokeLinecap: "round" })}
        {[
          [32, 9, 10, 2.5, 3],
          [66, 8, 12, -2, 4.5],
        ].map(([x, y, r, ox, oy]) => (
          <g key={x}>
            <circle cx={x} cy={y} r={r} fill="#fff" stroke="#222" strokeWidth="1" />
            <circle cx={x + ox} cy={y + oy} r={r * 0.48} fill={p.accent} />
            <circle cx={x + ox - r * 0.15} cy={y + oy - r * 0.18} r={r * 0.12} fill="#fff" />
          </g>
        ))}
        {/* A fine moustache. */}
        <path d="M50 93 C45 88 36 89 31 95 C36 93 42 96 50 95 C58 96 64 93 69 95 C64 89 55 88 50 93 Z" fill="#3a2614" />
      </>
    ),
  },
  {
    id: "party",
    label: msg("Party time"),
    genre: "funny",
    colors: pal("#ff5aa5", "#ffd23f", "#9c1f5c", "#ffd0e6"),
    clip: { inset: 9 },
    draw: (p) => (
      <>
        {ring(45, 7, p.main)}
        {ring(45, 7, p.accent, { strokeDasharray: "4 4" })}
        {around(22, (d, i) => {
          const [x, y] = at(47 + wobble(i) * 3, d + 7);
          const c = ["#3fb8ff", "#7ee05a", "#ffd23f", "#ff5aa5", "#a46bff"][i % 5];
          return i % 3 ? <rect key={i} x={x - 1} y={y - 1.8} width="2" height="3.6" fill={c} transform={rot(d * 3, x, y)} /> : <circle key={i} cx={x} cy={y} r="1.3" fill={c} />;
        })}
        <g transform={rot(24, 74, 14)}>
          <path d="M64 22 L74 -8 L84 22 Z" fill={p.accent} stroke={p.dark} strokeWidth="0.8" strokeLinejoin="round" />
          <path d="M67.5 12 L80.5 12 M70.5 3 L77.5 3" stroke={p.main} strokeWidth="2.4" />
          <circle cx="74" cy="-8" r="3" fill={p.main} />
          <ellipse cx="74" cy="22" rx="11" ry="2.2" fill={p.main} />
        </g>
      </>
    ),
  },
  {
    id: "donut",
    label: msg("Donut"),
    genre: "funny",
    colors: pal("#ff8fc2", "#d99a5b", "#b04a7c", "#ffd3e8"),
    clip: { inset: 12 },
    draw: (p) => (
      <>
        {ring(43.5, 13, p.accent)}
        <path d={`${wavy((d) => 46 + 1.8 * Math.sin((d * Math.PI) / 15) + 0.8 * Math.sin((d * Math.PI) / 7))} ${wavy(() => 38.5, 90)}`} fill={p.main} fillRule="evenodd" />
        {around(26, (d, i) => {
          const [x, y] = at(43 + wobble(i) * 3.5, d + 4);
          const c = ["#3fb8ff", "#7ee05a", "#ffd23f", "#ffffff", "#a46bff", "#ff5a5a"][i % 6];
          return <rect key={i} x={x - 0.6} y={y - 2} width="1.2" height="4" rx="0.6" fill={c} transform={rot(wobble(i + 7) * 180, x, y)} />;
        })}
        {ring(50, 0.8, p.dark, { opacity: 0.25 })}
      </>
    ),
  },
  {
    id: "bow",
    label: msg("Cute bow"),
    genre: "funny",
    colors: pal("#ff8fc2", "#ff4d7a", "#b04a7c", "#ffd3e8"),
    clip: { inset: 9 },
    draw: (p) => (
      <>
        {ring(45, 7, p.main)}
        {around(14, (d, i) => {
          const [x, y] = at(45, d + 12);
          return <path key={i} d={`M${x} ${y + 1.4} l-1.8 -1.8 a1 1 0 0 1 1.8 -1 a1 1 0 0 1 1.8 1 Z`} fill={i % 2 ? "#fff" : p.accent} />;
        })}
        {/* A big bow on top. */}
        <path d="M50 8 L36 -2 Q30 4 32 12 Q36 16 50 10 Z M50 8 L64 -2 Q70 4 68 12 Q64 16 50 10 Z" fill={p.accent} stroke={p.dark} strokeWidth="0.8" strokeLinejoin="round" />
        <path d="M48 11 L42 24 L46 22 L48 25 Z M52 11 L58 24 L54 22 L52 25 Z" fill={p.accent} stroke={p.dark} strokeWidth="0.6" />
        <rect x="46.5" y="5" width="7" height="7" rx="2.4" fill={p.main} stroke={p.dark} strokeWidth="0.8" />
        <path d="M38 6 q3 -2 5 1 M62 6 q-3 -2 -5 1" fill="none" stroke="#fff" strokeWidth="0.8" opacity="0.7" strokeLinecap="round" />
      </>
    ),
  },
  {
    id: "duck",
    label: msg("Bath time"),
    genre: "funny",
    colors: pal("#7cc8f0", "#ffd23f", "#2a6f99", "#e3f5ff"),
    clip: { inset: 10 },
    draw: (p) => (
      <>
        {ring(45, 8, p.main)}
        {around(18, (d, i) => {
          const [x, y] = at(46 + wobble(i) * 2, d + 6);
          return <circle key={i} cx={x} cy={y} r={0.8 + Math.abs(wobble(i + 4)) * 1.4} fill="none" stroke="#fff" strokeWidth="0.6" />;
        })}
        {/* A rubber duck sitting on the rim. */}
        <g transform="translate(70 12)">
          <ellipse cx="0" cy="4" rx="9" ry="5.5" fill={p.accent} stroke="#c48a00" strokeWidth="0.7" />
          <path d="M-9 2 q-3 -2 -2 -5 q3 1 4 3 Z" fill={p.accent} stroke="#c48a00" strokeWidth="0.6" />
          <circle cx="4" cy="-3" r="4.6" fill={p.accent} stroke="#c48a00" strokeWidth="0.7" />
          <path d="M8 -3 q4 0 5 1.5 q-2 1.5 -5 1 Z" fill="#ff7a1a" />
          <circle cx="5.4" cy="-4.4" r="0.9" fill="#111" />
          <path d="M-4 3 q3 3 7 0" fill="none" stroke="#c48a00" strokeWidth="0.6" />
        </g>
      </>
    ),
  },
  {
    id: "pizza",
    label: msg("Pizza"),
    genre: "funny",
    colors: pal("#e0a050", "#c8302a", "#8a5a20", "#f6d49a"),
    clip: { inset: 12 },
    draw: (p) => (
      <>
        <path d={wavy((d) => 48 + 1.2 * Math.sin((d * Math.PI) / 11) + 0.6 * Math.sin((d * Math.PI) / 5), 200) + hole(43)} fillRule="evenodd" fill={p.main} stroke={p.dark} strokeWidth="0.7" />
        {ring(41, 5, p.accent)}
        {/* Cheese dripping onto the picture. */}
        <path d={wavy((d) => 39.6 - Math.max(0, Math.sin((d * Math.PI) / 25)) * 3, 180) + hole(42)} fillRule="evenodd" fill="#ffd96a" />
        {around(9, (d, i) => {
          const [x, y] = at(41, d + 18);
          return (
            <g key={i}>
              <circle cx={x} cy={y} r="2.6" fill="#a8202a" stroke="#6e1018" strokeWidth="0.4" />
              <circle cx={x - 0.8} cy={y - 0.6} r="0.5" fill="#d85a5a" />
            </g>
          );
        })}
        {around(4, (d, i) => {
          const [x, y] = at(45.5, d + 40);
          return <ellipse key={i} cx={x} cy={y} rx="1.2" ry="2.4" transform={rot(d + 40, x, y)} fill="#3f9a52" />;
        })}
      </>
    ),
  },
];
