import { type EntryType, type StarterKind, starterTypes } from "../../core/lore";
import { t } from "@/i18n";

/** The suggested starting kinds, in the GM's language, with sorts of some (Places: Regions, Cities...). Only a starting point: all editable. */
export const suggestedKinds = (): StarterKind[] => [
  {
    name: t("People"),
    icon: "user",
    fields: [t("Who they are"), t("Where to find them"), t("What they want"), t("Secrets")],
    sorts: [
      { name: t("NPCs"), icon: "user", fields: [t("Who they are"), t("Where to find them"), t("What they want"), t("How they talk"), t("Secrets")] },
      { name: t("Bosses"), icon: "crown", fields: [t("Who they are"), t("What they want"), t("Lair"), t("Tactics"), t("Weaknesses"), t("Secrets")] },
      { name: t("Allies"), icon: "users", fields: [t("Who they are"), t("How they help"), t("What they ask in return"), t("Secrets")] },
      { name: t("Creatures"), icon: "skull", fields: [t("What it is"), t("Where it lairs"), t("Secrets")] },
    ],
  },
  {
    name: t("Places"),
    icon: "castle",
    fields: [t("Description"), t("Who's there"), t("Secrets")],
    sorts: [
      { name: t("Regions"), icon: "mountain", fields: [t("Description"), t("Who rules it"), t("Secrets")] },
      { name: t("Cities"), icon: "landmark", fields: [t("Description"), t("Who rules it"), t("Secrets")] },
      { name: t("Districts"), icon: "building", fields: [t("Description"), t("Who's there"), t("Secrets")] },
      { name: t("Locations"), icon: "home", fields: [t("Description"), t("Who's there"), t("Secrets")] },
      { name: t("Dungeons"), icon: "skull", fields: [t("Description"), t("Dangers"), t("Treasure"), t("Secrets")] },
    ],
  },
  {
    name: t("Maps"),
    icon: "map",
    fields: [t("Notes")],
    sorts: [
      { name: t("World maps"), icon: "map", fields: [t("Notes")] },
      { name: t("Battle maps"), icon: "swords", fields: [t("Terrain"), t("Notes")] },
    ],
  },
  { name: t("Quests"), icon: "target", fields: [t("Goal"), t("Who gave it"), t("Reward"), t("Where it leads"), t("Secrets")] },
  { name: t("Factions"), icon: "shield", fields: [t("Goals"), t("Leaders"), t("Allies and enemies"), t("Secrets")] },
  {
    name: t("Items"),
    icon: "gem",
    fields: [t("Description"), t("What it does")],
    sorts: [{ name: t("Magic items"), icon: "flame", fields: [t("Description"), t("What it does"), t("Who made it")] }],
  },
  { name: t("History and lore"), icon: "book", fields: [t("What happened"), t("Who knows"), t("Secrets")] },
  { name: t("Notes"), icon: "scroll", fields: [t("Text")] },
];
export const suggestedTypes = (): EntryType[] => starterTypes(suggestedKinds());
