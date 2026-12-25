import type { Character } from "../core/character";
import { masteriesLeft, masterySlots, pickMastery, unpickMastery } from "../core/masteries";
import type { ContentRegistry } from "../core/registry";
import { t } from "@/i18n";
import { ChoiceSlots } from "./ChoiceSlots";

interface Props {
  character: Character;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
}

/** The kinds of weapon whose mastery property the character can use. */
export function Masteries({ character: c, registry, onChange }: Props) {
  return (
    <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1">
      <ChoiceSlots
        slots={masterySlots(c, registry)}
        label={t("Weapon mastery")}
        noun={t("weapon")}
        registry={registry}
        left={masteriesLeft}
        meta={(e) => (e.kind === "item" ? e.mastery : undefined)}
        onPick={(source, name) => onChange(pickMastery(c, registry, source, name))}
        onUnpick={(source, name) => onChange(unpickMastery(c, source, name))}
      />
    </div>
  );
}
