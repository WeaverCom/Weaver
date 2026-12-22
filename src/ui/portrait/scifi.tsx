/** Portrait frames: scifi. */
import { msg, t } from "@/i18n";
import { type Frame, at, around, ring, rot, wobble, pal, HEX, HEX_IN } from "./draw";

export const SCIFI: Frame[] = [
  {
    id: "hud",
    label: msg("Targeting HUD"),
    genre: "scifi",
    colors: pal("#2fd3e0", "#ff5a6a", "#0e5d66", "#c8fbff"),
    clip: { inset: 9 },
    draw: (p) => (
      <>
        {around(4, (d, i) => {
          const [a, b] = at(46, d + 8);
          const [c, e] = at(46, d + 82);
          return <path key={i} d={`M${a} ${b} A46 46 0 0 1 ${c} ${e}`} fill="none" stroke={p.main} strokeWidth="3" strokeLinecap="round" />;
        })}
        {ring(41.5, 3, p.main, { strokeDasharray: "0.5 2.2", opacity: 0.75 })}
        {ring(49.5, 0.6, p.light, { opacity: 0.6 })}
        {around(4, (d, i) => {
          const [x, y] = at(46, d);
          return <path key={i} d={`M${x} ${y + 1} l-2.5 -5 h5 Z`} transform={rot(d + 180, x, y)} fill={p.accent} />;
        })}
        {/* Corner brackets. */}
        <path d="M3 14 V3 H14 M86 3 H97 V14 M97 86 V97 H86 M14 97 H3 V86" fill="none" stroke={p.light} strokeWidth="1.6" />
        <rect x="36" y="93.5" width="28" height="5.5" rx="1" fill={p.dark} />
        <text x="50" y="97.6" textAnchor="middle" fontFamily="monospace" fontSize="4" fontWeight="700" fill={p.light}>
          LOCK ◉ 99%
        </text>
      </>
    ),
  },
  {
    id: "hex",
    label: msg("Circuit hexagon"),
    genre: "scifi",
    colors: pal("#4a5dd8", "#39e07a", "#1e2766", "#b9c4ff"),
    clip: { path: HEX_IN, rect: [15, 10, 70, 80] },
    draw: (p) => (
      <>
        <path d={HEX} fill="none" stroke={p.main} strokeWidth="6" strokeLinejoin="round" />
        <path d={HEX_IN} fill="none" stroke={p.light} strokeWidth="1" strokeLinejoin="round" />
        {/* Traces leaving each corner. */}
        {[
          [50, 3, 50, -4],
          [91, 26.5, 98, 22],
          [91, 73.5, 98, 78],
          [50, 97, 50, 104],
          [9, 73.5, 2, 78],
          [9, 26.5, 2, 22],
        ].map(([x1, y1, x2, y2]) => (
          <g key={`${x1}-${y1}`}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={p.main} strokeWidth="1.2" />
            <circle cx={x2} cy={y2} r="1.6" fill={p.accent} />
          </g>
        ))}
        {[
          [70, 15],
          [30, 85],
        ].map(([x, y]) => (
          <rect key={x} x={x - 1.4} y={y - 1.4} width="2.8" height="2.8" fill={p.accent} transform={rot(30, x, y)} />
        ))}
        <circle cx="50" cy="3" r="2.4" fill={p.dark} stroke={p.accent} strokeWidth="0.8" />
      </>
    ),
  },
  {
    id: "neon",
    label: msg("Neon"),
    genre: "scifi",
    colors: pal("#ff3fd2", "#3ff2ff", "#7a1466", "#ffd0f4"),
    clip: { inset: 10 },
    draw: (p, uid) => (
      <>
        <defs>
          <filter id={`glow-${uid}`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="1.6" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {ring(45, 7, "#14101f")}
        <g filter={`url(#glow-${uid})`}>
          {ring(46, 2, p.main)}
          {ring(42, 1.4, p.accent)}
          {/* A glitch: two pieces knocked out of line. */}
          <path d={`M${at(46, 200).join(" ")} A46 46 0 0 1 ${at(46, 222).join(" ")}`} transform="translate(2.2 0.8)" fill="none" stroke={p.accent} strokeWidth="2" />
          <path d={`M${at(42, 40).join(" ")} A42 42 0 0 1 ${at(42, 58).join(" ")}`} transform="translate(-1.8 -1)" fill="none" stroke={p.main} strokeWidth="1.4" />
        </g>
        {around(3, (d, i) => {
          const [x, y] = at(44, d + 100);
          return <rect key={i} x={x - 2} y={y - 0.5} width="4" height="1" fill={p.light} transform={rot(d + 100, x, y)} />;
        })}
      </>
    ),
  },
  {
    id: "cyber",
    label: msg("Cyberpunk"),
    genre: "scifi",
    colors: pal("#f5d300", "#ff2a6d", "#6b5c00", "#fff38a"),
    clip: { path: "M18 10 H90 V74 L82 90 H10 V26 Z", rect: [10, 10, 80, 80] },
    draw: (p) => (
      <>
        <path d="M14 3 H97 V76 L86 97 H3 V24 Z M18 10 H90 V74 L82 90 H10 V26 Z" fillRule="evenodd" fill="#111218" />
        <path d="M14 3 H97 V76 L86 97 H3 V24 Z" fill="none" stroke={p.main} strokeWidth="1.6" />
        <path d="M18 10 H90 V74 L82 90 H10 V26 Z" fill="none" stroke={p.accent} strokeWidth="1" />
        {/* Hazard stripes along the top, a readout down the side. */}
        {[0, 1, 2, 3, 4, 5, 6, 7].map((k) => (
          <path key={k} d={`M${40 + k * 6} 3.5 l4 0 l-3 6 l-4 0 Z`} fill={k % 2 ? "#111218" : p.main} />
        ))}
        <text x="6" y="60" fontFamily="monospace" fontSize="4" fontWeight="700" fill={p.main} transform={rot(-90, 6, 60)}>
          {"SYS//ONLINE"}
        </text>
        {[0, 1, 2].map((k) => (
          <rect key={k} x={92} y={30 + k * 6} width="3" height="4" fill={k === 2 ? p.accent : p.main} />
        ))}
        <rect x="24" y="92" width="30" height="3" fill={p.accent} />
      </>
    ),
  },
  {
    id: "helmet",
    label: msg("Space helmet"),
    genre: "scifi",
    colors: pal("#e8ecf2", "#ff7a1a", "#8a93a3", "#ffffff"),
    clip: { inset: 13 },
    draw: (p) => (
      <>
        {ring(43, 13, p.main)}
        {ring(49.4, 1.2, p.dark)}
        {ring(36.6, 2, p.dark)}
        {/* The visor's shine, over the picture. */}
        <path d={`M${at(33, 290).join(" ")} A33 33 0 0 1 ${at(33, 345).join(" ")}`} fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity="0.55" />
        <path d={`M${at(31, 355).join(" ")} A31 31 0 0 1 ${at(31, 5).join(" ")}`} fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity="0.45" />
        {/* Ear pieces with lights, and an antenna. */}
        {[-1, 1].map((s) => (
          <g key={s}>
            <rect x={s < 0 ? 0 : 92} y="40" width="8" height="20" rx="3" fill={p.dark} />
            <circle cx={s < 0 ? 4 : 96} cy="45" r="1.6" fill={p.accent} />
          </g>
        ))}
        <line x1="76" y1="14" x2="86" y2="-2" stroke={p.dark} strokeWidth="1.4" />
        <circle cx="86" cy="-2" r="2.4" fill={p.accent} />
        <rect x="38" y="91" width="24" height="7" rx="2" fill={p.dark} />
        <text x="50" y="96.4" textAnchor="middle" fontFamily="monospace" fontSize="4.2" fontWeight="700" fill={p.light}>
          O₂ 98%
        </text>
      </>
    ),
  },
  {
    id: "radar",
    label: msg("Radar"),
    genre: "scifi",
    colors: pal("#39e07a", "#ff5a6a", "#0c3d20", "#b8ffd2"),
    clip: { inset: 10 },
    draw: (p, uid) => (
      <>
        <defs>
          <linearGradient id={`sweep-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor={p.main} stopOpacity="0" />
            <stop offset="1" stopColor={p.main} stopOpacity="0.45" />
          </linearGradient>
        </defs>
        {ring(45, 9, "#0b1a10")}
        {ring(45, 3, p.main, { strokeDasharray: "0.4 2.2" })}
        {ring(49.5, 1, p.main)}
        {ring(40.2, 1, p.main)}
        {/* The sweep and a few blips, over the picture. */}
        <path d={`M50 50 L${at(40, 20).join(" ")} A40 40 0 0 1 ${at(40, 70).join(" ")} Z`} fill={`url(#sweep-${uid})`} />
        <line x1="50" y1="50" x2={at(40, 70)[0]} y2={at(40, 70)[1]} stroke={p.main} strokeWidth="1" opacity="0.8" />
        {[
          [62, 30],
          [74, 44],
          [30, 70],
        ].map(([x, y], i) => (
          <circle key={x} cx={x} cy={y} r={i === 2 ? 1.6 : 1.2} fill={i === 2 ? p.accent : p.light} />
        ))}
        {[0, 90, 180, 270].map((d) => {
          const [x, y] = at(45, d);
          return <rect key={d} x={x - 1} y={y - 3} width="2" height="6" fill={p.light} transform={rot(d, x, y)} />;
        })}
      </>
    ),
  },
  // Homages to well-loved shows, made only of generic genre tropes: no names, logos, insignia or a show's
  // own look (see portrait.test.ts, which keeps third-party names out of the frames).
  {
    id: "redalert",
    label: msg("Red alert"),
    genre: "scifi",
    colors: pal("#d6283a", "#f2c84b", "#5c0c14", "#ff9aa6"),
    clip: { inset: 11 },
    draw: (p, uid) => (
      <>
        <defs>
          <filter id={`alert-${uid}`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="1.4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {ring(44.5, 10, "#1a1c24")}
        <g filter={`url(#alert-${uid})`}>
          {around(12, (d, i) => {
            const [a, b] = at(44.5, d + 3);
            const [c, e] = at(44.5, d + 24);
            return <path key={i} d={`M${a} ${b} A44.5 44.5 0 0 1 ${c} ${e}`} fill="none" stroke={i % 2 ? p.main : p.light} strokeWidth="5" />;
          })}
        </g>
        {ring(49.4, 0.8, p.main)}
        {ring(39.6, 0.8, p.main)}
        <rect x="31" y="90" width="38" height="8" rx="4" fill={p.dark} stroke={p.main} strokeWidth="0.8" />
        <text x="50" y="95.8" textAnchor="middle" fontFamily="monospace" fontSize="4.6" fontWeight="700" letterSpacing="0.8" fill={p.light}>
          {t("RED ALERT")}
        </text>
        {/* Rank pips on the collar. */}
        {[0, 1, 2].map((k) => (
          <circle key={k} cx={80 + k * 5} cy="16" r="1.8" fill={p.accent} stroke={p.dark} strokeWidth="0.5" />
        ))}
      </>
    ),
  },
  {
    id: "transporter",
    label: msg("Transporter beam"),
    genre: "scifi",
    colors: pal("#9aa8c8", "#ffe28a", "#3c465e", "#e3e9f6"),
    clip: { inset: 11 },
    draw: (p) => (
      <>
        {ring(44.5, 10, p.main)}
        {/* Transporter pads around the rim. */}
        {around(8, (d, i) => {
          const [x, y] = at(44.5, d);
          return <circle key={i} cx={x} cy={y} r="3.6" fill={p.dark} stroke={p.light} strokeWidth="0.8" />;
        })}
        {/* The shimmer: columns of sparkles over the picture. */}
        {Array.from({ length: 34 }, (_, i) => {
          const x = 22 + Math.abs(wobble(i)) * 56;
          const y = 14 + Math.abs(wobble(i + 50)) * 72;
          const r = 0.5 + Math.abs(wobble(i + 9)) * 1.1;
          return <circle key={i} cx={x} cy={y} r={r} fill={p.accent} opacity={0.5 + Math.abs(wobble(i + 3)) * 0.5} />;
        })}
        {[30, 44, 58, 70].map((x, i) => (
          <rect key={x} x={x} y="12" width="1.4" height="76" fill={p.accent} opacity={0.12 + i * 0.04} />
        ))}
      </>
    ),
  },
  {
    id: "warpcore",
    label: msg("Warp core"),
    genre: "scifi",
    colors: pal("#3fa9ff", "#c6f3ff", "#0c2e5c", "#a8dcff"),
    clip: { inset: 12 },
    draw: (p, uid) => (
      <>
        <defs>
          <radialGradient id={`core-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0.76" stopColor={p.light} stopOpacity="0" />
            <stop offset="0.86" stopColor={p.main} stopOpacity="0.9" />
            <stop offset="1" stopColor={p.dark} />
          </radialGradient>
        </defs>
        <circle cx="50" cy="50" r="50" fill={`url(#core-${uid})`} />
        {around(24, (d, i) => {
          const [a, b] = at(39, d);
          const [c, e] = at(49, d);
          return <line key={i} x1={a} y1={b} x2={c} y2={e} stroke={i % 2 ? p.accent : p.dark} strokeWidth={i % 2 ? 1.4 : 0.8} opacity="0.85" />;
        })}
        {ring(38.5, 1.4, p.accent)}
        {ring(49.4, 1, "#1a1c24")}
      </>
    ),
  },
  {
    id: "laser",
    label: msg("Laser duel"),
    genre: "scifi",
    colors: pal("#2b2d3a", "#4fc3ff", "#111218", "#8a8f9c"),
    clip: { inset: 10 },
    draw: (p, uid) => (
      <>
        <defs>
          <filter id={`beam-${uid}`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="1.8" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {ring(45, 7, p.main)}
        {ring(45, 1.2, p.light, { strokeDasharray: "8 3 1 3" })}
        {/* Two energy blades crossed behind the bottom. */}
        {[
          [p.accent, -1],
          ["#ff3b3b", 1],
        ].map(([color, s]) => {
          const k = Number(s);
          return (
            <g key={k}>
              <line x1={50 + k * 40} y1="96" x2={50 - k * 18} y2="58" stroke={String(color)} strokeWidth="3" strokeLinecap="round" filter={`url(#beam-${uid})`} />
              <line x1={50 + k * 40} y1="96" x2={50 - k * 18} y2="58" stroke="#fff" strokeWidth="1.2" strokeLinecap="round" />
              <rect x={50 + k * 40 - 2.2} y="94" width="4.4" height="9" rx="1" fill={p.light} stroke={p.dark} strokeWidth="0.6" transform={rot(k * -29, 50 + k * 40, 98)} />
            </g>
          );
        })}
      </>
    ),
  },
  {
    id: "rain",
    label: msg("Digital rain"),
    genre: "scifi",
    colors: pal("#2bff88", "#d8ffe8", "#0a3d22", "#8affc0"),
    clip: { inset: 11 },
    draw: (p) => {
      const glyphs = "01ア7イ3ウ5エオ9カ2キ8ク4";
      return (
        <>
          {ring(44.5, 10, "#030a05")}
          {around(30, (d, i) => {
            const [x, y] = at(44.5, d);
            return (
              <text
                key={i}
                x={x}
                y={y + 1.4}
                textAnchor="middle"
                fontFamily="monospace"
                fontSize="4"
                fontWeight="700"
                fill={i % 7 === 0 ? p.accent : p.main}
                opacity={0.45 + Math.abs(wobble(i)) * 0.55}
                transform={rot(d, x, y)}
              >
                {glyphs[i % glyphs.length]}
              </text>
            );
          })}
          {ring(49.5, 0.6, p.main, { opacity: 0.6 })}
          {ring(39.5, 0.6, p.main, { opacity: 0.6 })}
        </>
      );
    },
  },
  {
    id: "sandworm",
    label: msg("Sandworm"),
    genre: "scifi",
    colors: pal("#c8955a", "#f4ecd8", "#5e3c18", "#e8c89a"),
    clip: { inset: 17 },
    draw: (p) => (
      <>
        {/* A desert maw: rings of hide, then rows of teeth pointing in. */}
        {ring(46, 8, p.main)}
        {ring(46, 8, p.dark, { strokeDasharray: "1 3", opacity: 0.35 })}
        {ring(40, 4, p.dark)}
        {around(30, (d, i) => {
          const [a, b] = at(41, d - 4);
          const [c, e] = at(33, d);
          const [f, g] = at(41, d + 4);
          return <path key={i} d={`M${a} ${b} L${c} ${e} L${f} ${g} Z`} fill={p.accent} stroke="#a89878" strokeWidth="0.3" />;
        })}
        {around(30, (d, i) => {
          const [a, b] = at(44, d + 2);
          const [c, e] = at(38.5, d + 6);
          const [f, g] = at(44, d + 10);
          return <path key={`b${i}`} d={`M${a} ${b} L${c} ${e} L${f} ${g} Z`} fill="#d8ccb0" opacity="0.8" />;
        })}
      </>
    ),
  },
  {
    id: "vortex",
    label: msg("Time vortex"),
    genre: "scifi",
    colors: pal("#2f4f9e", "#ffb84a", "#101c46", "#8fb0ff"),
    clip: { inset: 11 },
    draw: (p) => (
      <>
        {ring(44.5, 11, p.dark)}
        {/* Spiral arms swirling round, and clock numerals caught in them. */}
        {around(6, (d, i) => (
          <path
            key={i}
            d={`M${at(40, d).join(" ")} Q${at(52, d + 30).join(" ")} ${at(46, d + 60).join(" ")}`}
            fill="none"
            stroke={i % 2 ? p.main : p.light}
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.9"
          />
        ))}
        {["XII", "III", "VI", "IX"].map((n, i) => {
          const [x, y] = at(44.5, i * 90 + 15);
          return (
            <text key={n} x={x} y={y + 1.5} textAnchor="middle" fontFamily="Alegreya, Georgia, serif" fontWeight="700" fontSize="4.4" fill={p.accent} transform={rot(i * 90 + 15, x, y)}>
              {n}
            </text>
          );
        })}
        {ring(49.5, 0.8, p.accent)}
      </>
    ),
  },
];
