import { useState } from "react";
import { nameFromRef } from "../core/registry";
import type { Character } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import { Count, cx, fmtMod, SelectBox, spellLevelName, Tabs } from "./kit";
import type { IndexedEntity } from "../core/registry";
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
import { Picker } from "./Picker";

interface Props {
  character: Character;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
}

/** Something chosen (a spell, a language) shown as a removable pill. */
export function Taken({ name, title, onRemove }: { name: string; title?: string; onRemove: () => void }) {
  return (
    <span title={title} className="inline-flex items-center gap-1 rounded-full border border-indigo bg-indigo-wash py-0.5 pr-1 pl-3 text-sm">
      {name}
      <button type="button" aria-label={t("Remove {name}", { name })} onClick={onRemove} className="rounded-full px-1.5 leading-none text-ink-soft hover:bg-madder-wash hover:text-madder">
        ×
      </button>
    </span>
  );
}

/** Spells by level, then name, in the lists to pick from. */
const byLevel = (a: IndexedEntity, b: IndexedEntity) => (a.kind === "spell" && b.kind === "spell" ? a.level - b.level : 0) || a.name.localeCompare(b.name);
const levelOf = (e: IndexedEntity) => (e.kind === "spell" ? spellLevelName(e.level) : undefined);

/** Beside the Spells step's title: each class's ability, save DC and attack, and the slots. */
export function SpellNumbers({ character: c, registry }: Omit<Props, "onChange">) {
  const sources = castingSources(c, registry);
  const { slots, pact } = spellSlots(c, registry);
  if (sources.length === 0 && slots.length === 0 && !pact) return null;
  return (
    <span className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
      {sources.map((s) => (
        <span
          key={s.ref}
          className="flex flex-wrap items-baseline gap-x-3"
          title={t("{list}, up to level {n}", { list: registry.get(s.spellListRef)?.name ?? nameFromRef(s.spellListRef), n: s.maxSpellLevel })}
        >
          <strong className="font-serif text-base">{s.name}</strong>
          <span title={t("The ability your spells use")}>{s.ability.toUpperCase()}</span>
          <span title={t("What targets roll against to resist your spells")}>
            <span className="text-ink-soft">{t("Save DC")}</span> <strong>{s.saveDc}</strong>
          </span>
          <span title={t("Added to your d20 when a spell makes an attack roll")}>
            <span className="text-ink-soft">{t("Spell attack")}</span> <strong>{fmtMod(s.attackBonus)}</strong>
          </span>
        </span>
      ))}
      {(slots.length > 0 || pact) && (
        <span
          className="inline-flex overflow-hidden rounded-md border border-line bg-surface"
          title={t("Spell slots: casting a spell of 1st level or higher uses one. They come back after a long rest.")}
        >
          {slots.map((n, i) => (
            <span key={i} className="flex items-baseline gap-1 border-r border-line px-2 py-0.5 last:border-r-0">
              <span className="text-xs text-ink-soft">{spellLevelName(i + 1)}</span>
              <strong>{n}</strong>
            </span>
          ))}
          {pact && (
            <span className="flex items-baseline gap-1 px-2 py-0.5" title={t("Pact Magic slots come back on a short rest")}>
              <span className="text-xs text-ink-soft">{t("Pact ({level})", { level: spellLevelName(pact.level) })}</span>
              <strong>{pact.count}</strong>
            </span>
          )}
        </span>
      )}
    </span>
  );
}

export function Spells({ character: c, registry, onChange }: Props) {
  const [tab, setTab] = useState<string>();
  const sources = castingSources(c, registry);
  const granted = grantedSpells(c, registry);
  const choices = spellChoiceSlots(c, registry);
  if (sources.length === 0 && granted.length === 0 && choices.length === 0)
    return <p className="text-ink-soft">{t("No spellcasting yet. It comes from a spellcasting class or subclass, some species, and some feats.")}</p>;
  const problems = spellProblems(c, registry);
  // Every list to pick from (each class's cantrips and prepared spells, then extra picks such as Mystic Arcanum),
  // one at a time in tabs, so the open one fills the step like the species and background lists.
  // With more than one list, the tabs name each one and count its picks; the list itself doesn't repeat that.
  const tabbed = sources.reduce((n, s) => n + (s.cantrips > 0 ? 1 : 0) + (s.prepared > 0 ? 1 : 0), 0) + choices.length > 1;
  const named = (s: CastingSource, label: string) => (sources.length > 1 ? `${s.name}: ${label}` : label);
  const lists = [
    ...sources.flatMap((s) =>
      (["cantrip", "prepared"] as const)
        .filter((kind) => (kind === "cantrip" ? s.cantrips : s.prepared) > 0)
        .map((kind) => {
          const have = effectiveSpells(c, s, kind, registry).length;
          const of = kind === "cantrip" ? s.cantrips : s.prepared;
          return {
            id: `${s.ref}:${kind}`,
            label: named(s, kind === "cantrip" ? t("Cantrips") : t("Prepared spells")),
            have,
            of,
            node: <SpellPicker key={`${s.ref}:${kind}`} heading={!tabbed} kind={kind} source={s} character={c} registry={registry} onChange={onChange} />,
          };
        }),
    ),
    ...choices.map((slot) => ({
      id: slot.id,
      label: slot.source,
      have: slot.chosen.length,
      of: slot.count,
      node: <ChoiceView key={slot.id} heading={!tabbed} slot={slot} character={c} registry={registry} onChange={onChange} />,
    })),
  ];
  // The tab picked, else the first list with picks left (so a full list hands over to the next one).
  const open = lists.find((l) => l.id === tab) ?? lists.find((l) => l.have < l.of) ?? lists[0];
  return (
    <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1">
      {lists.length > 1 && (
        <Tabs
          scroll
          label={t("Spells")}
          value={open.id}
          onChange={setTab}
          options={lists.map((l) => [
            l.id,
            <span key={l.id} className="inline-flex items-center gap-1.5">
              {l.label}
              <span className={cx("rounded-full px-1.5 text-xs font-medium", l.have < l.of ? "bg-gold-wash text-ink" : "text-ink-soft")}>
                {l.have}/{l.of}
              </span>
            </span>,
          ])}
        />
      )}
      {problems.length > 0 && (
        <ul className="rounded-md border border-gold/60 bg-gold-wash px-3 py-2 text-sm">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {/* Spells from elsewhere, when there is nothing to pick: in the lists, they show beside the picks. */}
      {lists.length === 0 && granted.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" title={t("Granted by your class, subclass, species or feats. They don't count against your limits.")}>
          <span className="mr-1 text-sm font-medium">{t("Always available")}</span>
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
      )}
      {open?.node}
    </div>
  );
}

/** Extra spell picks such as Mystic Arcanum: one list per slot, fixed spell level. */
function ChoiceView({ slot, heading = true, character: c, registry, onChange }: Props & { slot: SpellChoiceSlot; heading?: boolean }) {
  const remaining = slot.count - slot.chosen.length;
  return (
    <div className="flex flex-col gap-2 lg:min-h-0 lg:flex-1">
      <div className="flex flex-wrap items-baseline gap-2">
        {heading && <strong className="font-serif text-lg">{slot.source}</strong>}
        <span className="text-sm text-ink-soft">{t("a level {n} {list} spell", { n: slot.spellLevel, list: registry.get(slot.listRef)?.name ?? "" })}</span>
        {heading && <Count have={slot.chosen.length} of={slot.count} />}
      </div>
      {slot.chosen.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {slot.chosen.map((ref) => (
            <Taken key={ref} name={registry.get(ref)?.name ?? nameFromRef(ref)} onRemove={() => onChange(unchooseSpell(c, slot, ref))} />
          ))}
        </div>
      )}
      {remaining > 0 && (
        <Picker several noun={t("spell")} items={spellChoiceOptions(c, slot, registry)} registry={registry} order={byLevel} onChoose={(ref) => onChange(chooseSpell(c, slot, ref, registry))} />
      )}
    </div>
  );
}

/** One kind of spell to pick (cantrips, prepared spells): what's taken, then the same list as species and backgrounds. */
function SpellPicker({ kind, heading = true, source: s, character: c, registry, onChange }: Props & { kind: "cantrip" | "prepared"; source: CastingSource; heading?: boolean }) {
  const [level, setLevel] = useState<number | "all">("all");
  const chosen = chosenSpells(c, s, kind);
  const dupes = new Map(
    redundantSpells(c, registry)
      .filter((r) => r.source === s.ref)
      .map((r) => [r.ref, r.by]),
  );
  const limit = kind === "cantrip" ? s.cantrips : s.prepared;
  const remaining = limit - effectiveSpells(c, s, kind, registry).length;
  const given = grantedSpells(c, registry).filter((g) => {
    const level = registry.getKind(g.ref, "spell")?.level;
    return level !== undefined && (kind === "cantrip" ? level === 0 : level > 0);
  });
  const options = remaining > 0 ? spellOptions(c, s, kind, registry).filter((sp) => level === "all" || sp.level === level) : [];

  return (
    <div className="flex flex-col gap-2 lg:min-h-0 lg:flex-1">
      <div className={cx("flex flex-wrap items-center gap-2", !heading && "sr-only")}>
        <strong
          title={
            kind === "cantrip"
              ? t("Cantrips are simple spells you can cast as often as you like, without using a slot.")
              : t("Prepared spells are the ones you can cast using your slots. You can usually change them after a long rest.")
          }
        >
          {kind === "cantrip" ? t("Cantrips") : t("Prepared spells")}
        </strong>
        <Count have={chosen.length - chosen.filter((x) => dupes.has(x.ref)).length} of={limit} />
      </div>
      {(chosen.length > 0 || given.length > 0) && (
        <div className="flex flex-wrap gap-1.5">
          {/* Spells of this kind from elsewhere (species, subclass, feats): always there, not counted. */}
          {given.map((g) => {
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
          {chosen.map((sp) => {
            const def = registry.getKind(sp.ref, "spell");
            const by = dupes.get(sp.ref);
            return (
              <Taken
                key={sp.ref}
                name={by ? `${def?.name ?? nameFromRef(sp.ref)} (${t("already from {source}: replace it", { source: by })})` : (def?.name ?? nameFromRef(sp.ref))}
                title={def ? `${spellLevelName(def.level)} ${t(def.school)}` : sp.ref}
                onRemove={() => onChange(removeSpell(c, s, sp.ref))}
              />
            );
          })}
        </div>
      )}
      {remaining > 0 && (
        <Picker
          several
          noun={kind === "cantrip" ? t("cantrip") : t("spell")}
          items={options}
          registry={registry}
          order={byLevel}
          meta={kind === "prepared" ? levelOf : undefined}
          onChoose={(ref) => onChange(addSpell(c, s, kind, ref, registry))}
          filters={
            kind === "prepared" && s.maxSpellLevel > 1 ? (
              <SelectBox
                className="w-auto"
                aria-label={t("Spell level")}
                value={String(level)}
                onValueChange={(v) => setLevel(v === "all" ? "all" : Number(v))}
                options={[{ value: "all", label: t("All levels") }, ...Array.from({ length: s.maxSpellLevel }, (_, i) => ({ value: String(i + 1), label: t("Level {n}", { n: i + 1 }) }))]}
              />
            ) : undefined
          }
        />
      )}
    </div>
  );
}
