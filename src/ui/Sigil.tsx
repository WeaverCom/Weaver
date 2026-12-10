/**
 * A character's sigil: a small heraldic shield, generated from the character so each one gets its
 * own. The field color comes from their first class (so a party's fighters share a color), the
 * division (split, bend, chevron...) and metal from the character itself, and the charge is their
 * initial. Heraldic colors stay the same in every theme, like a real banner would.
 */
import type { Character } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import { cx } from "./kit";

/** Heraldic colors ("tinctures") and the two metals that go on them. */
const COLORS = ["#2f4f9e", "#a6303b", "#2f7a4b", "#6b3f8f", "#2b2d3a", "#a5552a", "#7a2a44", "#1f6f78"];
const METALS = ["#e0ae3a", "#eef0f4"];
const SHIELD = "M4 3 H40 V22 C40 36 31 44 22 49 C13 44 4 36 4 22 Z";

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function Sigil({ character: c, registry, size = "md", className }: { character: Character; registry: ContentRegistry; size?: "sm" | "md" | "lg"; className?: string }) {
  const cls = c.classes[0] ? (registry.get(c.classes[0].classRef)?.name ?? "") : "";
  const own = hash(c.id);
  const field = COLORS[hash(cls || c.id) % COLORS.length];
  const metal = METALS[own % 2];
  const division = (own >> 3) % 6;
  const initial = c.name.trim().charAt(0).toUpperCase() || "?";
  const clip = `sigil-${c.id}`;
  const dims = { sm: "h-7 w-6", md: "h-11 w-10", lg: "h-[4.5rem] w-16" }[size];
  // The player's own portrait, when they've added one, replaces the generated shield.
  if (c.appearance?.portrait)
    return (
      <img
        src={c.appearance.portrait}
        alt=""
        aria-hidden
        className={cx("shrink-0 rounded-lg border border-line object-cover shadow-sm", { sm: "size-7", md: "size-11", lg: "size-[4.5rem]" }[size], className)}
      />
    );
  return (
    <svg viewBox="0 0 44 52" aria-hidden className={cx("shrink-0 drop-shadow-sm", dims, className)}>
      <defs>
        <clipPath id={clip}>
          <path d={SHIELD} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="44" height="52" fill={field} />
        {/* The division: a second area in the metal, faint enough to keep the initial readable. */}
        <g fill={metal} opacity="0.28">
          {division === 1 && <rect x="22" width="22" height="52" />}
          {division === 2 && <path d="M0 0 L44 44 L44 52 L36 52 L0 16 Z" />}
          {division === 3 && <path d="M0 52 L22 26 L44 52 Z" />}
          {division === 4 && <rect width="44" height="13" />}
          {division === 5 && (
            <>
              <rect width="22" height="24" />
              <rect x="22" y="24" width="22" height="28" />
            </>
          )}
        </g>
      </g>
      <path d={SHIELD} fill="none" stroke={metal} strokeWidth="2.2" strokeLinejoin="round" />
      <text
        x="22"
        y="25"
        textAnchor="middle"
        dominantBaseline="middle"
        fontFamily="Alegreya, Georgia, serif"
        fontWeight="700"
        fontSize="23"
        fill={metal}
        stroke={field}
        strokeWidth="2.5"
        paintOrder="stroke"
      >
        {initial}
      </text>
    </svg>
  );
}
