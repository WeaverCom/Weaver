/** Portrait frames: retro & pop (8-bit, comics, photos, stamps, old TVs, cards). */
import { msg, t } from "@/i18n";
import { type Frame, at, around, ring, hole, rot, pal, rectPath } from "./draw";

/** The cells of a pixel ring: squares on a grid between two distances from the middle. */
const pixels = (inner: number, outer: number, cell: number) => {
  const out: [number, number][] = [];
  for (let y = 0; y < 100; y += cell)
    for (let x = 0; x < 100; x += cell) {
      const d = Math.hypot(x + cell / 2 - 50, y + cell / 2 - 50);
      if (d >= inner && d <= outer) out.push([x, y]);
    }
  return out;
};
const HEART = [
  [1, 0],
  [3, 0],
  [0, 1],
  [1, 1],
  [2, 1],
  [3, 1],
  [4, 1],
  [0, 2],
  [1, 2],
  [2, 2],
  [3, 2],
  [4, 2],
  [1, 3],
  [2, 3],
  [3, 3],
  [2, 4],
];

/** A rectangle whose edges are perforated like a stamp: holes along every side (fillRule="evenodd"). */
const perforated = (w: number, h: number, r: number, step: number) => {
  let d = `M0 0 H${w} V${h} H0 Z`;
  const dot = (x: number, y: number) => ` M${x - r} ${y} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`;
  for (let x = step / 2; x < w; x += step) d += dot(x, 0) + dot(x, h);
  for (let y = step / 2; y < h; y += step) d += dot(0, y) + dot(w, y);
  return d;
};

export const POP: Frame[] = [
  {
    id: "pixel",
    label: msg("8-bit"),
    genre: "pop",
    colors: pal("#3f4aa8", "#e83a4a", "#1d2350", "#9aa3ff"),
    clip: { inset: 12 },
    draw: (p) => (
      <>
        {pixels(38, 49, 4).map(([x, y]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width="4" height="4" fill={(x + y) % 8 ? p.main : p.dark} />
        ))}
        {pixels(38, 41, 4).map(([x, y]) => (
          <rect key={`i${x}-${y}`} x={x} y={y} width="4" height="4" fill={p.light} />
        ))}
        {/* Three hearts of health. */}
        {[0, 1, 2].map((k) => (
          <g key={k} transform={`translate(${33 + k * 12} 92)`}>
            {HEART.map(([x, y]) => (
              <rect key={`${x}${y}`} x={x * 1.8} y={y * 1.8} width="1.8" height="1.8" fill={k < 2 ? p.accent : "#555"} />
            ))}
          </g>
        ))}
      </>
    ),
  },
  {
    id: "comic",
    label: msg("Comic burst"),
    genre: "pop",
    colors: pal("#ffd23f", "#e8402a", "#1d1d22", "#fff4b0"),
    clip: { inset: 16 },
    draw: (p) => {
      const burst = Array.from({ length: 28 }, (_, i) => {
        const [x, y] = at(i % 2 ? 40 : 50 - (i % 4) * 1.5, (i * 360) / 28);
        return `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`;
      }).join(" ");
      return (
        <>
          <path d={`${burst} Z${hole(34)}`} fillRule="evenodd" fill={p.main} stroke={p.dark} strokeWidth="1.6" strokeLinejoin="round" />
          {ring(34, 1.6, p.dark)}
          {/* Halftone dots. */}
          {[0, 1, 2, 3, 4, 5].map((k) => {
            const [x, y] = at(41, 110 + k * 9);
            return <circle key={k} cx={x} cy={y} r="1" fill={p.accent} opacity="0.7" />;
          })}
          <g transform={rot(12, 82, 14)}>
            <path d="M66 6 L98 4 L96 22 L80 21 L74 27 L75 21 L66 22 Z" fill="#fff" stroke={p.dark} strokeWidth="1.2" strokeLinejoin="round" />
            <text
              x="81"
              y="17.5"
              textAnchor="middle"
              fontFamily="Impact, 'Arial Black', sans-serif"
              fontWeight="900"
              fontSize="10"
              fill={p.accent}
              stroke={p.dark}
              strokeWidth="0.5"
              paintOrder="stroke"
            >
              {t("POW!")}
            </text>
          </g>
        </>
      );
    },
  },
  {
    id: "polaroid",
    label: msg("Instant photo"),
    genre: "pop",
    colors: pal("#fbfaf5", "#e8d48a", "#b8b4a8", "#ffffff"),
    box: [88, 104],
    clip: { path: rectPath(8, 8, 72, 72), rect: [8, 8, 72, 72] },
    draw: (p) => (
      <>
        <path d={`${rectPath(1, 1, 86, 102)} ${rectPath(8, 8, 72, 72)}`} fillRule="evenodd" fill={p.main} stroke={p.dark} strokeWidth="0.8" />
        <rect x="8" y="8" width="72" height="72" fill="none" stroke="#000" strokeOpacity="0.15" strokeWidth="1" />
        {/* A scribbled caption and a strip of tape. */}
        <path d="M22 92 q4 -4 8 0 t8 0 t8 0 t8 0 t8 0" fill="none" stroke="#2f4f9e" strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
        <rect x="30" y="-4" width="28" height="9" fill={p.accent} opacity="0.7" transform={rot(-4, 44, 0)} />
      </>
    ),
  },
  {
    id: "stamp",
    label: msg("Postage stamp"),
    genre: "pop",
    colors: pal("#f6efe0", "#a6303b", "#8a7f68", "#ffffff"),
    box: [88, 104],
    clip: { path: rectPath(10, 10, 68, 70), rect: [10, 10, 68, 70] },
    draw: (p) => (
      <>
        <path d={`${perforated(88, 104, 2.4, 7)} ${rectPath(10, 10, 68, 70)}`} fillRule="evenodd" fill={p.main} stroke={p.dark} strokeWidth="0.5" />
        <rect x="10" y="10" width="68" height="70" fill="none" stroke={p.accent} strokeWidth="1.6" />
        <text x="14" y="95" fontFamily="Alegreya, Georgia, serif" fontWeight="900" fontSize="11" fill={p.accent}>
          25¢
        </text>
        <text x="76" y="95" textAnchor="end" fontFamily="Alegreya, Georgia, serif" fontWeight="700" fontSize="5.5" letterSpacing="0.5" fill={p.dark}>
          WEAVER POST
        </text>
        {/* A postmark across the corner. */}
        <g fill="none" stroke="#1d1d22" strokeWidth="1" opacity="0.45">
          <circle cx="72" cy="16" r="11" />
          <circle cx="72" cy="16" r="8" />
          <path d="M40 8 q5 -3 10 0 t10 0 t10 0 M40 13 q5 -3 10 0 t10 0 t10 0 M40 18 q5 -3 10 0 t10 0" />
        </g>
      </>
    ),
  },
  {
    id: "crt",
    label: msg("Old TV"),
    genre: "pop",
    colors: pal("#8a5a34", "#2b2d3a", "#4a2c14", "#c8925e"),
    box: [104, 100],
    clip: { path: "M14 30 Q14 26 18 26 H72 Q76 26 76 30 V82 Q76 86 72 86 H18 Q14 86 14 82 Z", rect: [14, 26, 62, 60] },
    draw: (p, uid) => (
      <>
        <defs>
          <pattern id={`scan-${uid}`} width="2" height="2" patternUnits="userSpaceOnUse">
            <rect width="2" height="0.7" fill="#000" opacity="0.18" />
          </pattern>
        </defs>
        {/* Antennas. */}
        <path d="M52 16 L34 0 M52 16 L72 2" stroke={p.accent} strokeWidth="1.4" strokeLinecap="round" />
        <circle cx="34" cy="0" r="1.6" fill={p.accent} />
        <circle cx="72" cy="2" r="1.6" fill={p.accent} />
        <path
          d="M4 22 Q4 16 10 16 H94 Q100 16 100 22 V90 Q100 96 94 96 H10 Q4 96 4 90 Z M14 30 Q14 26 18 26 H72 Q76 26 76 30 V82 Q76 86 72 86 H18 Q14 86 14 82 Z"
          fillRule="evenodd"
          fill={p.main}
          stroke={p.dark}
          strokeWidth="1.2"
        />
        <rect x="14" y="26" width="62" height="60" rx="4" fill={`url(#scan-${uid})`} />
        <path d="M18 30 Q30 28 40 32" fill="none" stroke="#fff" strokeWidth="2" opacity="0.35" strokeLinecap="round" />
        <rect x="80" y="26" width="16" height="60" rx="2" fill={p.dark} opacity="0.5" />
        <circle cx="88" cy="38" r="4.5" fill={p.light} stroke={p.dark} strokeWidth="0.8" />
        <line x1="88" y1="38" x2="88" y2="34.5" stroke={p.dark} strokeWidth="1" />
        <circle cx="88" cy="54" r="4.5" fill={p.light} stroke={p.dark} strokeWidth="0.8" />
        <line x1="88" y1="54" x2="91" y2="52" stroke={p.dark} strokeWidth="1" />
        {[66, 70, 74, 78].map((y) => (
          <line key={y} x1="83" y1={y} x2="93" y2={y} stroke={p.dark} strokeWidth="0.8" />
        ))}
        <rect x="10" y="96" width="10" height="4" fill={p.dark} />
        <rect x="84" y="96" width="10" height="4" fill={p.dark} />
      </>
    ),
  },
  {
    id: "card",
    label: msg("Playing card"),
    genre: "pop",
    colors: pal("#fbfaf5", "#1d1d22", "#b8b4a8", "#ffffff"),
    box: [80, 112],
    clip: { path: rectPath(13, 17, 54, 78), rect: [13, 17, 54, 78] },
    draw: (p) => {
      const spade = "M0 -5 C3 -1.5 5 0 5 2.2 C5 4.2 2.6 4.8 0.8 3.2 L1.8 6.5 H-1.8 L-0.8 3.2 C-2.6 4.8 -5 4.2 -5 2.2 C-5 0 -3 -1.5 0 -5 Z";
      const corner = (
        <>
          <text x="7.5" y="11" textAnchor="middle" fontFamily="Alegreya, Georgia, serif" fontWeight="900" fontSize="9" fill={p.accent}>
            A
          </text>
          <path d={spade} transform="translate(7.5 17) scale(0.75)" fill={p.accent} />
        </>
      );
      return (
        <>
          <path d={`M5 1 H75 Q79 1 79 5 V107 Q79 111 75 111 H5 Q1 111 1 107 V5 Q1 1 5 1 Z ${rectPath(13, 17, 54, 78)}`} fillRule="evenodd" fill={p.main} stroke={p.dark} strokeWidth="0.8" />
          <rect x="13" y="17" width="54" height="78" fill="none" stroke={p.accent} strokeWidth="1" />
          {corner}
          <g transform={rot(180, 40, 56)}>{corner}</g>
        </>
      );
    },
  },
  {
    id: "detective",
    label: msg("Detective's lens"),
    genre: "pop",
    colors: pal("#b5793a", "#d8e4ec", "#5e3c18", "#f0c48a"),
    box: [100, 120],
    clip: { path: "M7 50 A43 43 0 1 0 93 50 A43 43 0 1 0 7 50 Z", rect: [7, 7, 86, 86] },
    draw: (p) => (
      <>
        {/* A magnifying glass: the picture is in the lens. */}
        <rect x="45" y="94" width="10" height="26" rx="4" fill={p.main} stroke={p.dark} strokeWidth="1" />
        {[100, 106, 112].map((y) => (
          <line key={y} x1="46" y1={y} x2="54" y2={y} stroke={p.dark} strokeWidth="0.8" />
        ))}
        <rect x="43" y="89" width="14" height="7" rx="1.5" fill="#8a8f9c" stroke="#3a3d47" strokeWidth="0.8" />
        <circle cx="50" cy="50" r="45.5" fill="none" stroke="#8a8f9c" strokeWidth="6" />
        <circle cx="50" cy="50" r="48.5" fill="none" stroke="#3a3d47" strokeWidth="1" />
        <circle cx="50" cy="50" r="42.5" fill="none" stroke="#3a3d47" strokeWidth="1" />
        <path d="M24 30 Q30 18 44 14" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.5" />
        <circle cx="50" cy="50" r="42" fill={p.accent} opacity="0.08" />
      </>
    ),
  },
  {
    id: "synthwave",
    label: msg("Synthwave"),
    genre: "pop",
    colors: pal("#ff3fd2", "#ffb84a", "#3a0a5c", "#ff9aef"),
    clip: { inset: 10 },
    draw: (p, uid) => (
      <>
        <defs>
          <linearGradient id={`dusk-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={p.accent} />
            <stop offset="0.5" stopColor={p.main} />
            <stop offset="1" stopColor={p.dark} />
          </linearGradient>
        </defs>
        {ring(45, 9, `url(#dusk-${uid})`)}
        {/* A neon grid running to the horizon along the bottom, and a striped sun on top. */}
        {[0, 1, 2, 3].map((k) => (
          <path
            key={k}
            d={`M${at(45 - 3.5 + k * 2.3, 120).join(" ")} A${45 - 3.5 + k * 2.3} ${45 - 3.5 + k * 2.3} 0 0 1 ${at(45 - 3.5 + k * 2.3, 240).join(" ")}`}
            fill="none"
            stroke="#3ff2ff"
            strokeWidth="0.6"
          />
        ))}
        {around(12, (d, i) => {
          if (d < 125 || d > 235) return null;
          const [a, b] = at(40.5, d);
          const [c, e] = at(49.5, d);
          return <line key={i} x1={a} y1={b} x2={c} y2={e} stroke="#3ff2ff" strokeWidth="0.6" />;
        })}
        <circle cx="50" cy="5" r="8" fill={p.accent} />
        {[4, 7, 9.6].map((y) => (
          <rect key={y} x="41" y={y} width="18" height={y / 6} fill={p.dark} />
        ))}
      </>
    ),
  },
];
