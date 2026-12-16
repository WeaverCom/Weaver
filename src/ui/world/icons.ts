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
