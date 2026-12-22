/** Portrait frames: classic. */
import { msg } from "@/i18n";
import { type Frame, at, around, ring, pal, SHIELD, GOLD } from "./draw";

export const CLASSIC: Frame[] = [
  {
    id: "",
    label: msg("Thread"),
    genre: "classic",
    colors: GOLD,
    clip: { inset: 6 },
    draw: (p) => (
      <>
        {ring(46, 4, p.main)}
        {ring(41.5, 1.2, p.main, { strokeDasharray: "3 2.5", opacity: 0.85 })}
      </>
    ),
  },
  {
    id: "shield",
    label: msg("Shield"),
    genre: "classic",
    colors: GOLD,
    box: [88, 104],
    clip: { path: SHIELD, rect: [8, 6, 72, 92] },
    draw: (p) => (
      <>
        <path d={SHIELD} fill="none" stroke={p.main} strokeWidth="5" strokeLinejoin="round" />
        <path d={SHIELD} fill="none" stroke={p.dark} strokeWidth="1" strokeLinejoin="round" transform="translate(44 52) scale(0.9) translate(-44 -52)" opacity="0.7" />
      </>
    ),
  },
  {
    id: "gilded",
    label: msg("Gilded"),
    genre: "classic",
    colors: GOLD,
    clip: { inset: 9 },
    draw: (p) => (
      <>
        {ring(45, 9, p.main)}
        {ring(49.3, 1.2, p.dark)}
        {ring(40.6, 1.2, p.dark)}
        {around(16, (d, i) => {
          const [x, y] = at(45, d);
          return <circle key={i} cx={x} cy={y} r="2" fill={p.light} stroke={p.dark} strokeWidth="0.6" />;
        })}
      </>
    ),
  },
  {
    id: "woven",
    label: msg("Woven"),
    genre: "classic",
    colors: pal("#2f3d8f", "#e0ae3a"),
    clip: { inset: 10 },
    draw: (p) => (
      <>
        {ring(44.5, 10, p.main)}
        {ring(47, 3, p.accent, { strokeDasharray: "2.4 3.4" })}
        {ring(42, 3, p.accent, { strokeDasharray: "2.4 3.4", strokeDashoffset: 2.9 })}
        {ring(49.5, 1, p.accent)}
        {ring(39.5, 1, p.accent)}
      </>
    ),
  },
  {
    id: "iron",
    label: msg("Iron"),
    genre: "classic",
    colors: pal("#3a3d47", "#b8bcc6", "#1d1f26", "#8a8f9c"),
    clip: { inset: 10 },
    draw: (p) => (
      <>
        {ring(44.5, 10, p.main)}
        {ring(39.6, 1, p.light, { opacity: 0.8 })}
        {ring(49.4, 1.2, p.dark)}
        {around(10, (d, i) => {
          const [x, y] = at(44.5, d);
          return (
            <g key={i}>
              <circle cx={x} cy={y} r="2.6" fill={p.accent} stroke={p.dark} strokeWidth="0.6" />
              <circle cx={x - 0.7} cy={y - 0.7} r="0.8" fill="#fff" opacity="0.8" />
            </g>
          );
        })}
      </>
    ),
  },
];
