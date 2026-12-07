import { useState } from "react";
import { ABILITIES, ABILITY_NAMES } from "../core/abilities";
import type { Character } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import { armorClass, wornArmor } from "../core/sheet";
import { ModifierEditor } from "./ModifierEditor";
import { Button, cx, Disclosure, Field, inputClass, RulesText, SelectBox } from "./kit";
import { msg, t } from "@/i18n";

interface Props {
  character: Character;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
}

type Custom = Character["custom"];
const LIST_FIELDS = [
  ["languages", msg("Languages")],
  ["armor", msg("Armor")],
  ["weapons", msg("Weapons")],
  ["tools", msg("Tools")],
] as const;

/** A titled group inside the Adjustments section. */
function Group({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-line pt-4 first:border-t-0 first:pt-0">
      <h4 className="font-medium">{title}</h4>
      <p className="mb-2 text-sm text-ink-soft">{hint}</p>
      {children}
    </div>
  );
}

/** The player's own additions (homebrew, GM grants) + the unarmored AC formula choice. */
export function Customize({ character: c, registry, onChange }: Props) {
  const setCustom = (patch: Partial<Custom>) => onChange({ ...c, custom: { ...c.custom, ...patch }, updatedAt: new Date().toISOString() });
  const ac = armorClass(c, registry);
  const wearingArmor = !!wornArmor(c, registry).armor;

  return (
    <div className="flex flex-col gap-4">
      <Group title={t("Armor Class")} hint={t("Worked out from your armor, shield, Dexterity and features.")}>
        <p>
          <strong className="font-serif text-2xl">{ac.value}</strong> <span className="text-ink-soft">{ac.source}</span>
        </p>
        {!wearingArmor && ac.options.length > 1 && (
          <Field className="mt-2 max-w-sm" label={t("Without armor, use")} hint={t("Some features (like Unarmored Defense) give another way to work out AC.")}>
            <SelectBox
              value={c.equipment.acFormula ?? ""}
              onValueChange={(v) => onChange({ ...c, equipment: { ...c.equipment, acFormula: v || undefined }, updatedAt: new Date().toISOString() })}
              options={[{ value: "", label: t("The highest one") }, ...ac.options.map((o) => ({ value: o.id, label: `${o.label}: ${o.value}` }))]}
            />
          </Field>
        )}
      </Group>

      <Group title={t("Bonuses and penalties")} hint={t("Blessings, curses, house rules: anything that changes a number. They work exactly like bonuses from packs.")}>
        <ModifierEditor modifiers={c.custom.modifiers} onChange={(modifiers) => setCustom({ modifiers })} />
      </Group>

      <Group title={t("Your own features")} hint={t("Homebrew abilities or GM rewards. They appear on the sheet with your other features.")}>
        <CustomFeatures features={c.custom.features} onChange={(features) => setCustom({ features })} />
      </Group>

      <Group title={t("Your own attacks")} hint={t("Natural weapons, improvised attacks or anything that isn't an item.")}>
        <CustomAttacks attacks={c.custom.attacks} onChange={(attacks) => setCustom({ attacks })} />
      </Group>

      <Group title={t("Extra proficiencies")} hint={t("Training from your GM or your backstory. Separate entries with commas.")}>
        <div className="grid gap-3 sm:grid-cols-2">
          {LIST_FIELDS.map(([key, label]) => (
            <ListInput
              key={key}
              label={t(label)}
              values={c.custom.proficiencies[key]}
              onChange={(values) => setCustom({ proficiencies: { ...c.custom.proficiencies, [key]: values } })}
            />
          ))}
        </div>
        <fieldset className="mt-3">
          <legend className="text-sm font-medium">{t("Extra saving throws you're proficient in")}</legend>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {ABILITIES.map((a) => (
              <label key={a} className="flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={c.custom.proficiencies.saves.includes(a)}
                  onChange={(e) =>
                    setCustom({
                      proficiencies: {
                        ...c.custom.proficiencies,
                        saves: e.target.checked ? [...c.custom.proficiencies.saves, a] : c.custom.proficiencies.saves.filter((x) => x !== a),
                      },
                    })
                  }
                />
                {t(ABILITY_NAMES[a])}
              </label>
            ))}
          </div>
        </fieldset>
      </Group>

      <Group title={t("Notes")} hint={t("Anything else. Shown at the end of the sheet.")}>
        <textarea className={inputClass} rows={4} value={c.custom.notes} onChange={(e) => setCustom({ notes: e.target.value })} />
      </Group>
    </div>
  );
}

function CustomAttacks({ attacks, onChange }: { attacks: Custom["attacks"]; onChange: (a: Custom["attacks"]) => void }) {
  const [name, setName] = useState("");
  const [bonus, setBonus] = useState("0");
  const [damage, setDamage] = useState("");
  return (
    <div className="flex flex-col gap-2">
      {attacks.length > 0 && (
        <ul className="divide-y divide-line rounded-md border border-line bg-surface">
          {attacks.map((a, i) => (
            <li key={`${a.name}-${i}`} className="flex items-center gap-3 px-3 py-1.5">
              <strong className="flex-1">{a.name}</strong>
              <span>{a.attackBonus >= 0 ? "+" : ""}{a.attackBonus} to hit</span>
              <span className="text-ink-soft">{a.damage}</span>
              <Button size="sm" variant="quiet" aria-label={t("Remove {name}", { name: a.name })} onClick={() => onChange(attacks.filter((_, j) => j !== i))}>{t("Remove")}</Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <input className={cx(inputClass, "w-44")} placeholder={t("Name, e.g. Bite")} aria-label={t("Attack name")} value={name} onChange={(e) => setName(e.target.value)} />
        <input aria-label={t("Attack bonus")} title={t("To-hit bonus")} type="number" className={cx(inputClass, "w-20")} value={bonus} onChange={(e) => setBonus(e.target.value)} />
        <input className={cx(inputClass, "w-56")} placeholder={t("Damage, e.g. 1d6+2 piercing")} aria-label={t("Damage")} value={damage} onChange={(e) => setDamage(e.target.value)} />
        <Button
          disabled={!name.trim()}
          onClick={() => {
            onChange([...attacks, { name: name.trim(), attackBonus: parseInt(bonus, 10) || 0, damage: damage.trim(), notes: "" }]);
            setName("");
            setDamage("");
          }}
        >
          {t("Add attack")}
        </Button>
      </div>
    </div>
  );
}

function ListInput({ label, values, onChange }: { label: string; values: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(values.join(", "));
  return (
    <Field label={label}>
      <input
        className={inputClass}
        placeholder={t("Separate with commas")}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => onChange([...new Set(text.split(",").map((s) => s.trim()).filter(Boolean))])}
      />
    </Field>
  );
}

function CustomFeatures({ features, onChange }: { features: Custom["features"]; onChange: (f: Custom["features"]) => void }) {
  const [name, setName] = useState("");
  const [source, setSource] = useState("");
  const [description, setDescription] = useState("");
  return (
    <div className="flex flex-col gap-2">
      {features.length > 0 && (
        <ul className="divide-y divide-line rounded-md border border-line bg-surface">
          {features.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-start gap-2 px-3 py-1">
              <Disclosure
                className="flex-1"
                summary={
                  <span>
                    <span className="font-medium">{f.name}</span> <span className="text-sm text-ink-soft">{f.source}</span>
                  </span>
                }
              >
                <RulesText>{f.description}</RulesText>
              </Disclosure>
              <Button size="sm" variant="quiet" aria-label={t("Remove {name}", { name: f.name })} onClick={() => onChange(features.filter((_, j) => j !== i))}>{t("Remove")}</Button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <input className={inputClass} placeholder={t("Name")} aria-label={t("Feature name")} value={name} onChange={(e) => setName(e.target.value)} />
        <input className={inputClass} placeholder={t("Where it comes from, e.g. GM reward")} aria-label={t("Feature source")} value={source} onChange={(e) => setSource(e.target.value)} />
      </div>
      <textarea className={inputClass} rows={2} placeholder={t("What it does")} aria-label={t("Feature description")} value={description} onChange={(e) => setDescription(e.target.value)} />
      <div>
        <Button
          disabled={!name.trim()}
          onClick={() => {
            onChange([...features, { name: name.trim(), description, source: source.trim() || t("Custom") }]);
            setName("");
            setSource("");
            setDescription("");
          }}
        >
          {t("Add feature")}
        </Button>
      </div>
    </div>
  );
}
