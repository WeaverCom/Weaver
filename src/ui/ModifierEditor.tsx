import { useState } from "react";
import { ABILITIES, ABILITY_NAMES } from "../core/abilities";
import { describeModifier } from "../core/modifiers";
import { SKILL_NAMES, type Modifier, type ModifierTarget } from "../core/schema";
import { Button, cx, inputClass, SelectBox } from "./kit";
import { msg, t } from "@/i18n";

const TARGETS: [ModifierTarget, string][] = [
  ["ac", msg("Armor Class")],
  ["initiative", msg("Initiative")],
  ["speed", msg("Speed")],
  ["save", msg("Saving throws")],
  ["skill", msg("Skill checks")],
  ["attack", msg("Attack rolls")],
  ["damage", msg("Damage")],
  ["spell-dc", msg("Spell save DC")],
  ["spell-attack", msg("Spell attacks")],
  ["hp", msg("Max HP")],
  ["score", msg("Ability score")],
  ["critical", msg("Critical hits")],
];

interface Props {
  modifiers: Modifier[];
  onChange: (m: Modifier[]) => void;
  /** Hint shown above the add form. */
  hint?: string;
}

/** Edit a list of modifiers in the same format packs use (so homebrew and pack data behave the same). */
export function ModifierEditor({ modifiers, onChange, hint }: Props) {
  const [target, setTarget] = useState<ModifierTarget>("ac");
  const [value, setValue] = useState("1");
  const [useProficiency, setUseProficiency] = useState(false);
  const [attack, setAttack] = useState<"" | "melee" | "ranged">("");
  const [armor, setArmor] = useState<"" | "worn" | "none" | "not-heavy">("");
  const [ability, setAbility] = useState("");
  const [skill, setSkill] = useState("");
  const [atLeast, setAtLeast] = useState(false);
  const [byLevel, setByLevel] = useState(false);
  const [note, setNote] = useState("");

  const proficiencyFits = target !== "score" && target !== "critical" && target !== "hp";
  const critFrom = Math.max(2, Math.min(19, parseInt(value, 10) || 19));

  function add() {
    const m: Modifier = {
      target,
      value: target === "critical" ? 20 - critFrom : target === "hp" && byLevel ? "level" : proficiencyFits && useProficiency ? "proficiency" : Math.max(-30, Math.min(30, parseInt(value, 10) || 0)),
      ...(target === "score" ? { ability: (ability || "str") as Modifier["ability"], ...(atLeast ? { op: "minimum" as const } : {}) } : {}),
      ...(attack || armor ? { when: { ...(attack ? { attack } : {}), ...(armor ? { armor } : {}) } } : {}),
      ...(target === "save" && ability ? { ability: ability as Modifier["ability"] } : {}),
      ...(target === "skill" && skill ? { skill } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    onChange([...modifiers, m]);
    setNote("");
  }

  return (
    <div className="flex flex-col gap-2">
      {modifiers.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {modifiers.map((m, i) => (
            <li key={i} className="inline-flex items-center gap-1 rounded-full border border-indigo bg-indigo-wash py-0.5 pr-1 pl-3 text-sm">
              {describeModifier(m)}
              {m.note ? <span className="text-ink-soft">, {m.note}</span> : ""}
              <button
                type="button"
                className="rounded-full px-1.5 leading-none text-ink-soft hover:bg-madder-wash hover:text-madder"
                aria-label={t("Remove {name}", { name: describeModifier(m) })}
                onClick={() => onChange(modifiers.filter((_, j) => j !== i))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {hint && <p className="text-sm text-ink-soft">{hint}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <SelectBox
          className="w-auto"
          aria-label={t("Modifier applies to")}
          value={target}
          onValueChange={(v) => {
            setTarget(v as ModifierTarget);
            if (v === "critical") setValue("19");
          }}
          options={TARGETS.map(([target, label]) => ({ value: target, label: t(label) }))}
        />
        {target === "score" && (
          <>
            <SelectBox
              className="w-auto"
              aria-label={t("Which ability")}
              value={ability || "str"}
              onValueChange={setAbility}
              options={ABILITIES.map((a) => ({ value: a, label: t(ABILITY_NAMES[a]) }))}
            />
            <SelectBox
              className="w-auto"
              aria-label={t("How it changes")}
              value={atLeast ? "minimum" : "add"}
              onValueChange={(v) => setAtLeast(v === "minimum")}
              options={[
                { value: "add", label: t("Add") },
                { value: "minimum", label: t("At least") },
              ]}
            />
          </>
        )}
        {target === "critical" && <span className="text-sm">{t("From a roll of")}</span>}
        {(!useProficiency || !proficiencyFits) && !(target === "hp" && byLevel) && (
          <input aria-label={t("Modifier value")} type="number" className={cx(inputClass, "w-20")} value={value} onChange={(e) => setValue(e.target.value)} />
        )}
        {proficiencyFits && (
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" className="size-4" checked={useProficiency} onChange={(e) => setUseProficiency(e.target.checked)} />
            {t("Use proficiency bonus")}
          </label>
        )}
        {target === "hp" && (
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" className="size-4" checked={byLevel} onChange={(e) => setByLevel(e.target.checked)} />
            {t("1 for each level")}
          </label>
        )}
        {target === "save" && (
          <SelectBox
            className="w-auto"
            aria-label={t("Which save")}
            value={ability}
            onValueChange={setAbility}
            options={[{ value: "", label: t("All saves") }, ...ABILITIES.map((a) => ({ value: a, label: t(ABILITY_NAMES[a]) }))]}
          />
        )}
        {target === "skill" && (
          <SelectBox
            className="w-auto"
            aria-label={t("Which skill")}
            value={skill}
            onValueChange={setSkill}
            options={[{ value: "", label: t("All skills") }, ...SKILL_NAMES.map((s) => ({ value: s, label: t(s) }))]}
          />
        )}
        {(target === "attack" || target === "damage") && (
          <SelectBox
            className="w-auto"
            aria-label={t("Only for")}
            value={attack}
            onValueChange={(v) => setAttack(v as typeof attack)}
            options={[
              { value: "", label: t("Any attack") },
              { value: "melee", label: t("Melee only") },
              { value: "ranged", label: t("Ranged only") },
            ]}
          />
        )}
        {(target === "ac" || target === "speed") && (
          <SelectBox
            className="w-auto"
            aria-label={t("Only when")}
            value={armor}
            onValueChange={(v) => setArmor(v as typeof armor)}
            options={[
              { value: "", label: t("Always") },
              { value: "worn", label: t("Wearing armor") },
              { value: "none", label: t("Not wearing armor") },
              { value: "not-heavy", label: t("Not wearing heavy armor") },
            ]}
          />
        )}
        <input className={cx(inputClass, "w-48")} aria-label={t("Note")} placeholder={t("Where it comes from")} value={note} onChange={(e) => setNote(e.target.value)} />
        <Button size="sm" onClick={add}>
          {t("Add modifier")}
        </Button>
      </div>
    </div>
  );
}
