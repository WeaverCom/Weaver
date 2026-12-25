import { useState } from "react";
import type { Character } from "../core/character";
import { knownLanguages, languageSlots, languagesLeft, pickLanguage, startingKinds, unpickLanguage } from "../core/languages";
import type { ContentRegistry, IndexedEntity } from "../core/registry";
import { rulesetDef } from "../core/rulesets";
import { list, t } from "@/i18n";
import { Chip, Count, cx, Tabs } from "./kit";
import { categoryName, languageName } from "./languageName";
import { Picker } from "./Picker";
import { Taken } from "./Spells";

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
  const [tab, setTab] = useState<string>();
  const slots = languageSlots(c, registry, more);
  const chosen = new Set(slots.flatMap((s) => s.picked));
  const given = knownLanguages(c, registry).filter((l) => !chosen.has(l.name));
  // The tab picked, else the first choice with something left.
  const open = slots.find((s) => s.source === tab) ?? slots.find((s) => languagesLeft(s) > 0) ?? slots[0];
  const about = open?.source === "ruleset" ? startingText(c, registry, more) : undefined;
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
      {slots.length > 1 && open && (
        <Tabs
          scroll
          label={t("Languages")}
          value={open.source}
          onChange={setTab}
          options={slots.map((s) => [
            s.source,
            <span key={s.source} className="inline-flex items-center gap-1.5">
              {s.label}
              <span className={cx("rounded-full px-1.5 text-xs font-medium", languagesLeft(s) > 0 ? "bg-gold-wash text-ink" : "text-ink-soft")}>
                {s.picked.length}/{s.count}
              </span>
            </span>,
          ])}
        />
      )}
      {open && (
        <div className="flex flex-col gap-2 lg:min-h-0 lg:flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {slots.length === 1 && <strong className="font-serif text-lg">{open.label}</strong>}
            <Count have={open.picked.length} of={open.count} />
            {open.picked.map((name) => (
              <Taken key={name} name={languageName(registry, name)} onRemove={() => onChange(unpickLanguage(c, open.source, name))} />
            ))}
          </div>
          {about && <p className="text-sm text-ink-soft">{about}</p>}
          {languagesLeft(open) > 0 && open.named.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {open.named.map((name) => (
                <Chip key={name} on={false} onClick={() => onChange(pickLanguage(c, registry, open.source, name, more))}>
                  {name}
                </Chip>
              ))}
            </div>
          )}
          {languagesLeft(open) > 0 && open.options.length > 0 && (
            <Picker
              key={open.source}
              several
              noun={t("language")}
              items={open.options}
              registry={registry}
              meta={categoryOf}
              onChoose={(ref) => {
                const language = registry.getKind(ref, "language");
                if (language) onChange(pickLanguage(c, registry, open.source, language.name, more));
              }}
            />
          )}
          {open.picked.length < open.count && open.options.length + open.named.length === 0 && (
            <p className="text-ink-soft">{t("Your packs have no other languages to choose. You can write one in under Adjustments.")}</p>
          )}
        </div>
      )}
    </div>
  );
}
