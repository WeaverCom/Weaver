import type { Character } from "../core/character";
import { knownLanguages, languageSlots, languagesLeft, pickLanguage, startingKinds, unpickLanguage } from "../core/languages";
import type { ContentRegistry, IndexedEntity } from "../core/registry";
import { rulesetDef } from "../core/rulesets";
import { list, t } from "@/i18n";
import { ChoiceSlots } from "./ChoiceSlots";
import { categoryName, languageName } from "./languageName";

interface Props {
  character: Character;
  registry: ContentRegistry;
  /** Kinds of language its campaign adds to the starting ones. */
  more?: readonly string[];
  onChange: (c: Character) => void;
}

/** Beside the name, unless the line under it already says it (no speakers or text to show there). */
const categoryOf = (e: IndexedEntity) => (e.kind === "language" && (e.speakers || e.description) ? categoryName(e.category) : undefined);

/** Why the starting list holds what it does, and where the rest come from. */
function startingText(c: Character, registry: ContentRegistry, more: readonly string[]): string | undefined {
  const kinds = startingKinds(c.ruleset, registry);
  if (!kinds) return undefined;
  const added = more.filter((k) => !kinds.own.includes(k));
  const own = t("{ruleset}: {kinds} languages.", { kinds: list(kinds.own.map(categoryName)), ruleset: t(rulesetDef(c.ruleset).name) });
  if (added.length) return `${own} ${t("Your campaign also allows: {kinds}.", { kinds: list(added.map(categoryName)) })}`;
  return kinds.others.length ? `${own} ${t("Others come from features and places, or if your GM allows them.")}` : own;
}

/** The languages a character knows and where each comes from, and the choices its rules, species, background, class and feats give. */
export function Languages({ character: c, registry, more = [], onChange }: Props) {
  const slots = languageSlots(c, registry, more);
  const chosen = new Set(slots.flatMap((s) => s.picked));
  const given = knownLanguages(c, registry).filter((l) => !chosen.has(l.name));
  return (
    <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1">
      {given.length > 0 && (
        <ul aria-label={t("Languages you know")} className="flex flex-wrap gap-1.5">
          {given.map((l) => (
            <li key={l.name} className="rounded-full border border-line bg-surface px-3 py-0.5 text-sm">
              {languageName(registry, l.name)} <span className="text-ink-soft">· {l.sources.join(", ")}</span>
            </li>
          ))}
        </ul>
      )}
      <ChoiceSlots
        slots={slots}
        label={t("Languages")}
        noun={t("language")}
        registry={registry}
        left={languagesLeft}
        nameOf={(name) => languageName(registry, name)}
        meta={categoryOf}
        about={(s) => (s.source === "ruleset" ? startingText(c, registry, more) : undefined)}
        empty={t("Your packs have no other languages to choose. You can write one in under Adjustments.")}
        onPick={(source, name) => onChange(pickLanguage(c, registry, source, name, more))}
        onUnpick={(source, name) => onChange(unpickLanguage(c, source, name))}
      />
    </div>
  );
}
