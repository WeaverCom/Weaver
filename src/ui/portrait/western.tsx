/** Portrait frames: western. */
import { msg, t } from "@/i18n";
import { type Frame, rectPath, at, around, ring, pal } from "./draw";

export const WESTERN: Frame[] = [
  {
    id: "wanted",
    label: msg("Wanted poster"),
    genre: "western",
    colors: pal("#e6cf9c", "#7a2a1a", "#3a2614", "#f6ead0"),
    box: [88, 112],
    clip: { path: rectPath(14, 24, 60, 56), rect: [14, 24, 60, 56] },
    draw: (p) => (
      <>
        <path
          // The paper, with a hole where the picture shows.
          d={`M3 4 L20 2 L36 4.5 L52 2 L70 4 L85 2.5 L86 30 L84.5 60 L86.5 90 L85 110 L66 108 L48 110.5 L30 108 L12 110 L2.5 109 L4 80 L2 50 L3.5 25 Z ${rectPath(14, 24, 60, 56)}`}
          fillRule="evenodd"
          fill={p.main}
          stroke={p.dark}
          strokeWidth="0.8"
          strokeOpacity="0.5"
        />
        <rect x="14" y="24" width="60" height="56" fill="none" stroke={p.dark} strokeWidth="1.6" />
        <text x="44" y="19" textAnchor="middle" fontFamily="Alegreya, Georgia, serif" fontWeight="900" fontSize="15" letterSpacing="1" fill={p.dark}>
          {t("WANTED")}
        </text>
        <text x="44" y="91" textAnchor="middle" fontFamily="Alegreya, Georgia, serif" fontWeight="700" fontSize="6" fill={p.dark}>
          {t("DEAD OR ALIVE")}
        </text>
        <text x="44" y="103" textAnchor="middle" fontFamily="Alegreya, Georgia, serif" fontWeight="900" fontSize="9" fill={p.accent}>
          $ 5,000
        </text>
        {[8, 80].map((x) => (
          <circle key={x} cx={x} cy="8" r="1.8" fill="#555" stroke="#222" strokeWidth="0.5" />
        ))}
      </>
    ),
  },
  {
    id: "rope",
    label: msg("Rope & anchor"),
    genre: "western",
    colors: pal("#c49a5a", "#2b3a55", "#6e5128", "#ecd4a4"),
    clip: { inset: 10 },
    draw: (p) => (
      <>
        {ring(45, 8, p.main)}
        {ring(45, 8, p.dark, { strokeDasharray: "1.4 2.6", opacity: 0.55 })}
        {ring(45, 3, p.light, { strokeDasharray: "1.4 2.6", strokeDashoffset: 2, opacity: 0.7 })}
        <g transform="translate(50 88)" fill={p.accent} stroke={p.accent}>
          <circle cx="0" cy="-9" r="2.4" fill="none" strokeWidth="1.4" />
          <rect x="-1" y="-7" width="2" height="15" stroke="none" />
          <rect x="-5" y="-4.6" width="10" height="1.8" rx="0.9" stroke="none" />
          <path d="M-8 2 Q-7 9 0 9.5 Q7 9 8 2" fill="none" strokeWidth="2" />
          <path d="M-9.5 3 l1.5 -3 l1.5 3 Z M9.5 3 l-1.5 -3 l-1.5 3 Z" stroke="none" />
        </g>
      </>
    ),
  },
  {
    id: "jolly",
    label: msg("Jolly Roger"),
    genre: "western",
    colors: pal("#1d1d22", "#e8e2d0", "#000000", "#4a4a52"),
    clip: { inset: 10 },
    draw: (p) => (
      <>
        {ring(45, 9, p.main)}
        {ring(49.4, 1, p.accent, { opacity: 0.6 })}
        {around(16, (d, i) => {
          const [x, y] = at(45, d);
          return <circle key={i} cx={x} cy={y} r="0.9" fill={p.accent} opacity="0.7" />;
        })}
        <g transform="translate(50 6)">
          <path d="M-7 3 l14 6 M7 3 l-14 6" stroke={p.accent} strokeWidth="2" strokeLinecap="round" />
          <circle cx="0" cy="0" r="4.6" fill={p.accent} />
          <rect x="-2.6" y="2.5" width="5.2" height="3" rx="0.8" fill={p.accent} />
          <circle cx="-1.7" cy="-0.3" r="1.2" fill={p.main} />
          <circle cx="1.7" cy="-0.3" r="1.2" fill={p.main} />
        </g>
        <g transform="translate(50 94)">
          <path d="M-9 -1 l18 3 M9 -1 l-18 3" stroke={p.accent} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M-4 1 l8 0 l-4 -5 Z" fill="#a6303b" />
        </g>
      </>
    ),
  },
];
