import { useState } from "react";
import { nameFromRef } from "../core/registry";
import { chooseOptionalFeature, optionalFeatureSlots, removeOptionalFeature, type Character, type OptionalFeatureSlot } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import { Button, Count, cx, inputClass, OptionList, OptionRow, RulesText } from "./kit";
import { blurb } from "./EntityDetail";
import { t } from "@/i18n";
import { txName } from "@/i18n/content";
import { sourceLabel } from "./Picker";

interface Props {
  character: Character;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
}

/** Invocations, Metamagic, Maneuvers...: one block per option group the character has. */
export function OptionalFeatures({ character: c, registry, onChange }: Props) {
  const slots = optionalFeatureSlots(c, registry);
  if (slots.length === 0) return null;
  return (
    <div className="flex flex-col gap-6">
      {slots.map((slot) => (
        <Slot key={`${slot.grantedBy}:${slot.group}`} slot={slot} character={c} registry={registry} onChange={onChange} />
      ))}
    </div>
  );
}

function Slot({ slot, character: c, registry, onChange }: Props & { slot: OptionalFeatureSlot }) {
  const [filter, setFilter] = useState("");
  const remaining = slot.allowed - slot.chosen.length;
  const over = remaining < 0;
  const options = slot.options
    .map((ref) => registry.get(ref))
    .filter((o) => o && (!filter || o.name.toLowerCase().includes(filter.toLowerCase()) || txName(o).toLowerCase().includes(filter.toLowerCase())))
    .sort((a, b) => a!.name.localeCompare(b!.name));
  /** Level and text prerequisites for both option kinds (optional features and fighting-style feats). */
  const prereq = (o: NonNullable<(typeof options)[number]>) =>
    [o.kind === "optional-feature" && o.minLevel ? t("Level {n}+", { n: o.minLevel }) : "", "prerequisite" in o ? (o.prerequisite ?? "") : ""].filter(Boolean).join(", ");

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-2">
        <strong className="font-serif text-lg">{slot.group}</strong>
        <span className="text-sm text-ink-soft">{t("from {source}", { source: slot.grantedByName })}</span>
        <Count have={slot.chosen.length} of={slot.allowed} />
      </div>
      {over && <p className="text-sm text-madder">{t("You have more than your level allows. Remove {n}.", { n: -remaining })}</p>}
      {slot.chosen.length > 0 && (
        <ul className="divide-y divide-line rounded-md border border-indigo/40 bg-surface">
          {slot.chosen.map((ref, i) => {
            const o = registry.get(ref);
            return (
              <OptionRow
                key={`${ref}-${i}`}
                name={o ? txName(o) : ref}
                meta={t("chosen")}
                action={
                  <Button size="sm" variant="quiet" aria-label={t("Remove {name}", { name: o?.name ?? nameFromRef(ref) })} onClick={() => onChange(removeOptionalFeature(c, slot, ref))}>
                    {t("Remove")}
                  </Button>
                }
              >
                <RulesText>{o?.description}</RulesText>
              </OptionRow>
            );
          })}
        </ul>
      )}
      {remaining > 0 && (
        <>
          <input
            className={cx(inputClass, "max-w-xs")}
            placeholder={t("Search {what}…", { what: slot.group.toLowerCase() })}
            aria-label={t("Search {what}", { what: slot.group })}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <OptionList empty={options.length === 0} pageKey={filter}>
            {options.map((o) => (
              <OptionRow
                key={o!.ref}
                name={txName(o!)}
                blurb={blurb(o!)}
                meta={[prereq(o!), sourceLabel(registry, o!.packId, c.ruleset)].filter(Boolean).join(", ")}
                action={
                  <Button size="sm" variant="primary" onClick={() => onChange(chooseOptionalFeature(c, slot, o!.ref))}>
                    {t("Choose")}
                  </Button>
                }
              >
                <RulesText>{o!.description || t("No description in this pack.")}</RulesText>
              </OptionRow>
            ))}
          </OptionList>
        </>
      )}
    </div>
  );
}
