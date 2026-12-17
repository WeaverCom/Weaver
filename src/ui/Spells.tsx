import { useState } from "react";
import type { Character } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import { Button, Count, cx, fmtMod, inputClass, OptionList, OptionRow, RulesText, SelectBox, spellLevelName } from "./kit";
import { blurb } from "./EntityDetail";
import {
  addSpell,
  castingSources,
  chooseSpell,
  grantedSpells,
  spellChoiceOptions,
  spellChoiceSlots,
  unchooseSpell,
  type SpellChoiceSlot,
  chosenSpells,
  effectiveSpells,
  redundantSpells,
  removeSpell,
  spellOptions,
  spellProblems,
  spellSlots,
  type CastingSource,
} from "../core/spellcasting";
import { t } from "@/i18n";
import { txName } from "@/i18n/content";
import { sourceLabel } from "./Picker";

interface Props {
  character: Character;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
}

const fmt = fmtMod;

/** A chosen spell shown as a removable pill. */
function Taken({ name, title, onRemove }: { name: string; title?: string; onRemove: () => void }) {
  return (
    <span title={title} className="inline-flex items-center gap-1 rounded-full border border-indigo bg-indigo-wash py-0.5 pr-1 pl-3 text-sm">
      {name}
      <button type="button" aria-label={t("Remove {name}", { name })} onClick={onRemove} className="rounded-full px-1.5 leading-none text-ink-soft hover:bg-madder-wash hover:text-madder">
        ×
      </button>
    </span>
  );
}

/** Casting time, range and so on, under the spell name in lists. */
function SpellText({ sp }: { sp: { castingTime?: string; range?: string; components: string[]; material?: string; duration?: string; description: string; higherLevel?: string } }) {
  return (
    <>
      <p className="mb-1 text-sm text-ink-soft">{[sp.castingTime, sp.range, sp.components.join(", ") + (sp.material ? ` (${sp.material})` : ""), sp.duration].filter(Boolean).join(" · ")}</p>
      <RulesText>{sp.description}</RulesText>
      {sp.higherLevel && (
        <RulesText className="mt-1">
          <strong>{t("At higher levels.")}</strong> {sp.higherLevel}
        </RulesText>
      )}
    </>
  );
}

export function Spells({ character: c, registry, onChange }: Props) {
  const sources = castingSources(c, registry);
  const granted = grantedSpells(c, registry);
  const choices = spellChoiceSlots(c, registry);
  if (sources.length === 0 && granted.length === 0 && choices.length === 0)
    return <p className="text-ink-soft">{t("No spellcasting yet. It comes from a spellcasting class or subclass, some species, and some feats.")}</p>;
  const { slots, pact } = spellSlots(c, registry);
  const problems = spellProblems(c, registry);
  return (
    <div className="flex flex-col gap-5">
      {(slots.length > 0 || pact) && (
        <div>
          <p className="mb-1 text-sm text-ink-soft">{t("Spell slots: casting a spell of 1st level or higher uses one. They come back after a long rest.")}</p>
          <div className="inline-flex flex-wrap overflow-hidden rounded-md border border-line bg-surface">
            {slots.map((n, i) => (
              <div key={i} className="flex flex-col items-center border-r border-line px-3 py-1.5 last:border-r-0">
                <span className="text-xs text-ink-soft">{spellLevelName(i + 1)}</span>
                <span className="font-serif text-xl font-bold">{n}</span>
              </div>
            ))}
            {pact && (
              <div className="flex flex-col items-center px-3 py-1.5" title={t("Pact Magic slots come back on a short rest")}>
                <span className="text-xs text-ink-soft">{t("Pact ({level})", { level: spellLevelName(pact.level) })}</span>
                <span className="font-serif text-xl font-bold">{pact.count}</span>
              </div>
            )}
          </div>
        </div>
      )}
      {problems.length > 0 && (
        <ul className="rounded-md border border-gold/60 bg-gold-wash px-3 py-2 text-sm">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {granted.length > 0 && (
        <div>
          <strong>{t("Always available")}</strong>
          <p className="mb-1.5 text-sm text-ink-soft">{t("Granted by your class, subclass, species or feats. They don't count against your limits.")}</p>
          <div className="flex flex-wrap gap-1.5">
            {granted.map((g) => {
              const def = registry.getKind(g.ref, "spell");
              return (
                <span
                  key={g.ref}
                  className="rounded-full border border-line bg-surface px-3 py-0.5 text-sm"
                  title={t("{kind}, from {source}", { kind: g.kind === "innate" ? t("Innate") : g.kind === "known" ? t("Known") : t("Always prepared"), source: g.source })}
                >
                  {def ? txName(def) : g.ref} <span className="text-ink-soft">· {g.source}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}
      {sources.map((s) => (
        <SourceView key={s.ref} source={s} character={c} registry={registry} onChange={onChange} />
      ))}
      {choices.map((slot) => (
        <ChoiceView key={slot.id} slot={slot} character={c} registry={registry} onChange={onChange} />
      ))}
    </div>
  );
}

/** Extra spell picks such as Mystic Arcanum: one list per slot, fixed spell level. */
function ChoiceView({ slot, character: c, registry, onChange }: Props & { slot: SpellChoiceSlot }) {
  const [filter, setFilter] = useState("");
  const remaining = slot.count - slot.chosen.length;
  const options =
    remaining > 0
      ? spellChoiceOptions(c, slot, registry).filter((sp) => !filter || sp.name.toLowerCase().includes(filter.toLowerCase()) || txName(sp).toLowerCase().includes(filter.toLowerCase()))
      : [];
  return (
    <div className="flex flex-col gap-2 rounded-md border border-line bg-surface/50 p-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <strong className="font-serif text-lg">{slot.source}</strong>
        <span className="text-sm text-ink-soft">{t("a level {n} {list} spell", { n: slot.spellLevel, list: registry.get(slot.listRef)?.name ?? "" })}</span>
        <Count have={slot.chosen.length} of={slot.count} />
      </div>
      {slot.chosen.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {slot.chosen.map((ref) => (
            <Taken key={ref} name={registry.get(ref)?.name ?? ref} onRemove={() => onChange(unchooseSpell(c, slot, ref))} />
          ))}
        </div>
      )}
      {remaining > 0 && (
        <>
          <input className={cx(inputClass, "max-w-xs")} placeholder={t("Search spells…")} aria-label={t("Search spells")} value={filter} onChange={(e) => setFilter(e.target.value)} />
          <OptionList empty={options.length === 0} pageKey={filter}>
            {options.map((sp) => (
              <OptionRow
                key={sp.ref}
                name={txName(sp)}
                blurb={blurb(sp)}
                meta={`${t(sp.school)} · ${sourceLabel(registry, sp.packId, c.ruleset)}`}
                action={
                  <Button size="sm" variant="primary" onClick={() => onChange(chooseSpell(c, slot, sp.ref, registry))}>
                    {t("Add")}
                  </Button>
                }
              >
                <SpellText sp={sp} />
              </OptionRow>
            ))}
          </OptionList>
        </>
      )}
    </div>
  );
}

function SourceView({ source: s, character: c, registry, onChange }: Props & { source: CastingSource }) {
  const listName = registry.get(s.spellListRef)?.name ?? s.spellListRef;
  return (
    <div className="flex flex-col gap-4 rounded-md border border-line bg-surface/50 p-3">
      <div>
        <strong className="font-serif text-lg">{s.name}</strong>
        <dl className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <div title={t("The ability your spells use")}>
            <dt className="inline text-ink-soft">{t("Ability")} </dt>
            <dd className="inline font-medium">{s.ability.toUpperCase()}</dd>
          </div>
          <div title={t("What targets roll against to resist your spells")}>
            <dt className="inline text-ink-soft">{t("Save DC")} </dt>
            <dd className="inline font-medium">{s.saveDc}</dd>
          </div>
          <div title={t("Added to your d20 when a spell makes an attack roll")}>
            <dt className="inline text-ink-soft">{t("Spell attack")} </dt>
            <dd className="inline font-medium">{fmt(s.attackBonus)}</dd>
          </div>
          <div>
            <dt className="inline text-ink-soft">{t("Spell list")} </dt>
            <dd className="inline font-medium">{t("{list}, up to level {n}", { list: listName, n: s.maxSpellLevel })}</dd>
          </div>
        </dl>
      </div>
      {s.cantrips > 0 && <SpellPicker kind="cantrip" source={s} character={c} registry={registry} onChange={onChange} />}
      {s.prepared > 0 && <SpellPicker kind="prepared" source={s} character={c} registry={registry} onChange={onChange} />}
    </div>
  );
}

function SpellPicker({ kind, source: s, character: c, registry, onChange }: Props & { kind: "cantrip" | "prepared"; source: CastingSource }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [level, setLevel] = useState<number | "all">("all");
  const chosen = chosenSpells(c, s, kind);
  const dupes = new Map(
    redundantSpells(c, registry)
      .filter((r) => r.source === s.ref)
      .map((r) => [r.ref, r.by]),
  );
  const limit = kind === "cantrip" ? s.cantrips : s.prepared;
  const remaining = limit - effectiveSpells(c, s, kind, registry).length;
  const options = open
    ? spellOptions(c, s, kind, registry).filter(
        (sp) => (level === "all" || sp.level === level) && (!filter || sp.name.toLowerCase().includes(filter.toLowerCase()) || txName(sp).toLowerCase().includes(filter.toLowerCase())),
      )
    : [];

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <strong>{kind === "cantrip" ? t("Cantrips") : t("Prepared spells")}</strong>
        <Count have={chosen.length - chosen.filter((x) => dupes.has(x.ref)).length} of={limit} />
        {remaining > 0 && (
          <Button size="sm" variant={open ? "primary" : "secondary"} onClick={() => setOpen(!open)}>
            {open ? t("Close the list") : kind === "cantrip" ? t("Add cantrips") : t("Add spells")}
          </Button>
        )}
      </div>
      <p className="text-sm text-ink-soft">
        {kind === "cantrip"
          ? t("Cantrips are simple spells you can cast as often as you like, without using a slot.")
          : t("Prepared spells are the ones you can cast using your slots. You can usually change them after a long rest.")}
      </p>
      {chosen.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {chosen.map((sp) => {
            const def = registry.getKind(sp.ref, "spell");
            const by = dupes.get(sp.ref);
            return (
              <Taken
                key={sp.ref}
                name={by ? `${def?.name ?? sp.ref} (${t("already from {source}: replace it", { source: by })})` : (def?.name ?? sp.ref)}
                title={def ? `${spellLevelName(def.level)} ${t(def.school)}` : sp.ref}
                onRemove={() => onChange(removeSpell(c, s, sp.ref))}
              />
            );
          })}
        </div>
      )}
      {open && remaining > 0 && (
        <>
          <div className="flex flex-wrap gap-2">
            <input className={cx(inputClass, "max-w-xs")} placeholder={t("Search spells…")} aria-label={t("Search spells")} value={filter} onChange={(e) => setFilter(e.target.value)} />
            {kind === "prepared" && (
              <SelectBox
                className="w-auto"
                aria-label={t("Spell level")}
                value={String(level)}
                onValueChange={(v) => setLevel(v === "all" ? "all" : Number(v))}
                options={[{ value: "all", label: t("All levels") }, ...Array.from({ length: s.maxSpellLevel }, (_, i) => ({ value: String(i + 1), label: t("Level {n}", { n: i + 1 }) }))]}
              />
            )}
          </div>
          <OptionList empty={options.length === 0} pageKey={filter}>
            {options.map((sp) => (
              <OptionRow
                key={sp.ref}
                name={txName(sp)}
                blurb={blurb(sp)}
                meta={[spellLevelName(sp.level), t(sp.school), sp.concentration && t("concentration"), sp.ritual && t("ritual"), sourceLabel(registry, sp.packId, c.ruleset)]
                  .filter(Boolean)
                  .join(" · ")}
                action={
                  <Button size="sm" variant="primary" onClick={() => onChange(addSpell(c, s, kind, sp.ref, registry))}>
                    {t("Add")}
                  </Button>
                }
              >
                <SpellText sp={sp} />
              </OptionRow>
            ))}
          </OptionList>
        </>
      )}
    </div>
  );
}
