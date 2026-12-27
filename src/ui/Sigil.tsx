/**
 * A character's sigil: their initial on a small shield, dyed in one of the look's colours. The colour comes from their
 * first class (so a party's fighters share one), and is also the colour of the character's own page.
 */
import type { Character } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import { cx } from "./kit";
import { Portrait } from "./Portrait";

/** How many dyes each look has (--dye-1, --dye-2... in index.css). */
const DYES = 6;
const SHIELD = "M4 3 H40 V22 C40 36 31 44 22 49 C13 44 4 36 4 22 Z";

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** One of the look's dyes, always the same one for the same words. */
export const dyeFor = (key: string) => `var(--dye-${(hash(key) % DYES) + 1})`;

/** The CSS colour a character is dyed in. */
export function dyeOf(c: Character, registry: ContentRegistry): string {
  const cls = c.classes[0] ? (registry.get(c.classes[0].classRef)?.name ?? "") : "";
  return dyeFor(cls || c.id);
}

export function Sigil({ character: c, registry, size = "md", className }: { character: Character; registry: ContentRegistry; size?: "sm" | "md" | "lg"; className?: string }) {
  const dims = { sm: "h-7 w-6", md: "h-11 w-10", lg: "h-[4.5rem] w-16" }[size];
  // The player's own portrait, when they've added one, replaces the generated shield, in the frame they chose.
  if (c.appearance?.portrait) return <Portrait look={c.appearance} size={size} className={className} />;
  return (
    <svg viewBox="0 0 44 52" aria-hidden className={cx("shrink-0", dims, className)}>
      {/* The edge keeps it apart from a background of the same colour. */}
      <path d={SHIELD} fill={dyeOf(c, registry)} stroke="var(--on-dye)" strokeWidth="2" strokeLinejoin="round" />
      <text x="22" y="25.5" textAnchor="middle" dominantBaseline="middle" fontFamily="var(--display)" fontWeight="700" fontSize="25" fill="var(--on-dye)">
        {c.name.trim().charAt(0).toUpperCase() || "?"}
      </text>
    </svg>
  );
}
