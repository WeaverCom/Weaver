import { useState } from "react";
import { ABILITY_NAMES } from "../core/abilities";
import type { Character } from "../core/character";
import { chooseFeat, featIncreaseProblems, featOptions, featSlots, removeFeat, setFeatIncrease, type FeatSlot } from "../core/feats";
import type { ContentRegistry } from "../core/registry";
import { Button, Chip, Count, cx, inputClass, OptionList, OptionRow, RulesText } from "./kit";
import { blurb } from "./EntityDetail";
import { t, tn } from "@/i18n";
import { txName } from "@/i18n/content";
import { sourceLabel } from "./Picker";

interface Props {
  character: Character;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
}

export function Feats({ character: c, registry, onChange }: Props) {
  const slots = featSlots(c, registry);
  const bg = c.backgroundRef ? registry.getKind(c.backgroundRef, "background") : undefined;
  const bgFeat = bg?.featRef ? registry.get(bg.featRef.includes(":") ? bg.featRef : `${bg.packId}:${bg.featRef}`) : undefined;
  return (
    <div className="flex flex-col gap-4">
      {bgFeat && (
        <div className="rounded-md border border-line bg-surface p-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-sm text-ink-soft">{t("{name} background", { name: bg!.name })}</span>
            <strong className="font-serif text-lg">
              {txName(bgFeat)}
              {bg!.featNote ? ` (${bg!.featNote})` : ""}
            </strong>
          </div>
          {bgFeat.description && (
            <details className="mt-1">
              <summary className="text-sm font-medium text-indigo">{t("What it does")}</summary>
              <RulesText className="mt-1">{bgFeat.description}</RulesText>
            </details>
          )}
        </div>
      )}
      {slots.length === 0 && <p className="text-ink-soft">{t("No feat choices yet. Most classes get one at levels 4, 8, 12 and 16 (Ability Score Improvement), and an Epic Boon at 19.")}</p>}
      {slots.map((slot) => (
        <FeatSlotView key={slot.id} slot={slot} character={c} registry={registry} onChange={onChange} />
      ))}
    </div>
  );
}

function FeatSlotView({ slot, character: c, registry, onChange }: Props & { slot: FeatSlot }) {
  const [filter, setFilter] = useState("");
  const [showBlocked, setShowBlocked] = useState(false);
  const kind = slot.type === "epic-boon" ? t("Epic Boon") : t("Ability Score Improvement");
  const title = slot.type === "origin" ? t("{source}: Origin feat", { source: slot.className }) : t("{class} level {n}: {kind}", { class: slot.className, n: slot.level, kind });

  if (slot.chosen) {
    const feat = registry.getKind(slot.chosen.ref, "feat");
    const inc = feat?.abilityIncrease;
    const problems = featIncreaseProblems(c, slot, registry);
    return (
      <div className="rounded-md border border-line bg-surface p-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-sm text-ink-soft">{title}</span>
          <strong className="font-serif text-lg">{feat ? txName(feat) : slot.chosen.ref}</strong>
          <Button size="sm" variant="quiet" className="ml-auto" onClick={() => onChange(removeFeat(c, slot))}>
            {t("Choose a different feat")}
          </Button>
        </div>
        {inc && (
          <div className="mt-2">
            <p className="text-sm text-ink-soft">
              {inc.maxPerAbility > 1
                ? tn(
                    inc.points,
                    "This feat raises your abilities: spend {n} point, up to +{max} on one ability. No score can go above {cap}. Click to cycle.",
                    "This feat raises your abilities: spend {n} points, up to +{max} on one ability. No score can go above {cap}. Click to cycle.",
                    { max: inc.maxPerAbility, cap: inc.cap },
                  )
                : tn(
                    inc.points,
                    "This feat raises your abilities: spend {n} point. No score can go above {cap}. Click to cycle.",
                    "This feat raises your abilities: spend {n} points. No score can go above {cap}. Click to cycle.",
                    { cap: inc.cap },
                  )}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {inc.from.map((a) => {
                const v = slot.chosen!.increases[a] ?? 0;
                return (
                  <Chip key={a} on={v > 0} aria-label={`${t(ABILITY_NAMES[a])} +${v}`} onClick={() => onChange(setFeatIncrease(c, slot, a, (v + 1) % (inc.maxPerAbility + 1)))}>
                    {t(ABILITY_NAMES[a])} +{v}
                  </Chip>
                );
              })}
            </div>
          </div>
        )}
        {problems.length > 0 && (
          <ul className="mt-2 rounded-md border border-gold/60 bg-gold-wash px-3 py-1.5 text-sm">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        {feat?.description && (
          <details className="mt-2">
            <summary className="text-sm font-medium text-indigo">{t("What it does")}</summary>
            <RulesText className="mt-1">{feat.description}</RulesText>
          </details>
        )}
      </div>
    );
  }

  const all = featOptions(c, slot, registry);
  const options = all.filter(
    (o) => (showBlocked || o.blockers.length === 0) && (!filter || o.feat.name.toLowerCase().includes(filter.toLowerCase()) || txName(o.feat).toLowerCase().includes(filter.toLowerCase())),
  );
  const blocked = all.filter((o) => o.blockers.length > 0).length;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-2">
        <strong>{title}</strong>
        <Count have={0} of={1} />
      </div>
      <p className="text-sm text-ink-soft">
        {slot.type === "origin"
          ? t("Pick an Origin feat. Skilled is a good choice if you want more skills.")
          : slot.type === "epic-boon"
            ? t("Pick an Epic Boon: a powerful feat for level 19.")
            : t("Pick a feat. The Ability Score Improvement feat simply raises your scores; others trade that for a new talent.")}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <input className={cx(inputClass, "max-w-xs")} placeholder={t("Search feats…")} aria-label={t("Search feats")} value={filter} onChange={(e) => setFilter(e.target.value)} />
        {blocked > 0 && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4" checked={showBlocked} onChange={(e) => setShowBlocked(e.target.checked)} />
            {tn(blocked, "Also show {n} feat you don't qualify for", "Also show {n} feats you don't qualify for")}
          </label>
        )}
      </div>
      <OptionList empty={options.length === 0} pageKey={filter}>
        {options.map(({ feat, blockers }) => (
          <OptionRow
            key={feat.ref}
            muted={blockers.length > 0}
            name={txName(feat)}
            blurb={blurb(feat)}
            meta={[feat.category, blockers.length ? `needs ${blockers.join(", ")}` : feat.prerequisite, sourceLabel(registry, feat.packId, c.ruleset)].filter(Boolean).join(" · ")}
            action={
              <Button size="sm" variant="primary" disabled={blockers.length > 0} onClick={() => onChange(chooseFeat(c, slot, feat.ref, registry))}>
                {t("Choose")}
              </Button>
            }
          >
            <RulesText>{feat.description || t("No description in this pack.")}</RulesText>
          </OptionRow>
        ))}
      </OptionList>
    </div>
  );
}
