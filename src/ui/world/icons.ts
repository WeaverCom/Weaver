/** Icons a GM can give an entry type or a map marker, by name (stored in the data), and marker colours. */
import {
  BookOpen,
  Bookmark,
  Building2,
  Castle,
  Crown,
  Flame,
  Gem,
  Home,
  Landmark,
  Map as MapIcon,
  MapPin,
  Mountain,
  ScrollText,
  Shield,
  Ship,
  Skull,
  Swords,
  Target,
  Tent,
  Trees,
  User,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { CSSProperties } from "react";
import type { PinTone } from "../../core/lore";

export const TYPE_ICONS: Record<string, LucideIcon> = {
  user: User,
  users: Users,
  "map-pin": MapPin,
  castle: Castle,
  home: Home,
  landmark: Landmark,
  building: Building2,
  map: MapIcon,
  mountain: Mountain,
  tent: Tent,
  shield: Shield,
  crown: Crown,
  gem: Gem,
  swords: Swords,
  skull: Skull,
  flame: Flame,
  trees: Trees,
  ship: Ship,
  scroll: ScrollText,
  target: Target,
  book: BookOpen,
  bookmark: Bookmark,
};

export const iconOf = (name: string | undefined): LucideIcon => TYPE_ICONS[name ?? ""] ?? Bookmark;

/** Background and text classes per marker colour (palette tokens, so every theme has them). */
export const TONE_CLASS: Record<PinTone, string> = {
  indigo: "bg-indigo text-on-indigo",
  gold: "bg-gold-fill text-on-gold",
  madder: "bg-madder text-surface",
  moss: "bg-moss text-surface",
  ink: "bg-ink text-surface",
};

/** The CSS colour for an entry's colour: a palette tone (follows the theme) or a "#rrggbb" of the GM's. */
export const colorValue = (c: string | undefined): string | undefined =>
  !c ? undefined : c.startsWith("#") ? c : ({ indigo: "var(--indigo)", gold: "var(--gold-fill)", madder: "var(--madder)", moss: "var(--moss)", ink: "var(--ink)" } as Record<string, string>)[c];

/** Text that reads on a colour: the theme's "on" colours for its tones, black or white for the GM's own. */
export function onColorValue(c: string | undefined): string | undefined {
  if (!c) return undefined;
  if (!c.startsWith("#")) return ({ indigo: "var(--on-indigo)", gold: "var(--on-gold)" } as Record<string, string>)[c] ?? "var(--surface)";
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55 ? "#1e2246" : "#ffffff";
}

/**
 * How an entry's button looks with its colour: filled (background, readable text) when the GM asked for
 * it, else a coloured edge. Nothing when it has no colour or is the chosen one (that look wins).
 */
export function entryButtonStyle(e: { color?: string; colorFill?: boolean }, chosen = false): CSSProperties | undefined {
  const c = colorValue(e.color);
  if (!c || chosen) return undefined;
  return e.colorFill ? { background: c, borderColor: c, color: onColorValue(e.color) } : { borderColor: c };
}
