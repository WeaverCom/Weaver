import { languageEntry } from "../core/languages";
import type { ContentRegistry } from "../core/registry";
import type { LanguageGrant } from "../core/schema";
import { list, msg, t } from "@/i18n";
import { txName } from "@/i18n/content";

/** A language's name in the interface language, when a pack describes it. */
export function languageName(registry: ContentRegistry, name: string): string {
  const e = languageEntry(registry, name);
  return e ? txName(e) : name;
}

/** Names of the usual groups of languages; a pack's own groups show as written. */
const CATEGORIES: Record<string, string> = { standard: msg("Standard"), rare: msg("Rare"), exotic: msg("Exotic"), secret: msg("Secret"), regional: msg("Regional") };
export const categoryName = (category: string) => (CATEGORIES[category] ? t(CATEGORIES[category]) : category);

/** "Common, Elvish and 1 of your choice", for what a species, background or feat gives. */
export function describeLanguages(g: LanguageGrant | undefined, registry: ContentRegistry): string | undefined {
  if (!g) return undefined;
  const names = g.fixed.map((n) => languageName(registry, n));
  if (g.choose)
    names.push(
      g.choose.from.length
        ? t("{n} of {list}", {
            n: g.choose.count,
            list: list(
              g.choose.from.map((n) => languageName(registry, n)),
              "disjunction",
            ),
          })
        : t("{n} of your choice", { n: g.choose.count }),
    );
  return list(names) || undefined;
}
