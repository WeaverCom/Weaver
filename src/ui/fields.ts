/** The character story fields, with their labels and hints: one list for every view that shows them. */
import { msg } from "@/i18n";

export const STORY_FIELDS = [
  ["backstory", msg("Backstory"), msg("Where they come from and what shaped them.")],
  ["personality", msg("Personality"), msg("How they act, speak and decide. Ideals, bonds and flaws fit here.")],
  ["goals", msg("Goals"), msg("What they want, now and in the long run.")],
  // Campaign notes moved to the Notebook (core/notebook.ts brings old ones over as a page).
] as const;
