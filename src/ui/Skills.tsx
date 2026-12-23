import { X } from "lucide-react";
import { useState } from "react";
import { Button, Chip, Count, cx, fmtMod } from "./kit";
import type { Character } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import { expertiseAllowed, removeStalePicks, stalePicks, passivePerception, skillProblems, skillRows, skillSlots, toggleExpertise, toggleSkillPick } from "../core/skills";
import { t } from "@/i18n";

interface Props {
  character: Character;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
}

const fmt = fmtMod;

export function Skills({ character: c, registry, onChange }: Props) {
  const [editOther, setEditOther] = useState(false);
  const slots = skillSlots(c, registry);
  const rows = skillRows(c, registry);
  const problems = skillProblems(c, registry);
  const otherPicks = new Set(c.skills.picks.filter((p) => p.source === "other").map((p) => p.skill));
  const expAllowed = expertiseAllowed(c, registry);
  const expUsed = rows.filter((r) => r.expertise).length;
  // Most characters never get Expertise: no column of boxes they can't tick.
  const showExpertise = expAllowed > 0 || expUsed > 0;
  /** What each skill covers, from the packs' skill entries. */
  const about = new Map(
    registry
      .all("rule")
      .filter((r) => r.category === "skill")
      .map((r) => [r.name.toLowerCase(), r.description]),
  );
  const aboutOf = (skill: string) => about.get(skill.toLowerCase());

  return (
    <div className="flex flex-col gap-4">
      {slots.map((slot) => {
        const full = slot.picked.length >= slot.count;
        return (
          <div key={slot.source} className="rounded-md border border-line bg-surface p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <strong>{slot.label}</strong>
              <Count have={slot.picked.length} of={slot.count} />
            </div>
            {/* The places to fill, then what can fill them: a tap drops a skill into the next empty place. */}
            <div className="mb-2.5 flex flex-wrap gap-1.5">
              {Array.from({ length: slot.count }, (_, i) => {
                const skill = slot.picked[i];
                return skill ? (
                  <button
                    key={skill}
                    type="button"
                    onClick={() => onChange(toggleSkillPick(c, skill, slot.source))}
                    aria-label={t("Remove {skill}", { skill: t(skill) })}
                    title={aboutOf(skill)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-indigo bg-indigo pr-2 pl-3 text-sm font-medium text-on-indigo shadow-xs hover:brightness-110"
                  >
                    {t(skill)} <X aria-hidden className="size-3.5 opacity-80" />
                  </button>
                ) : (
                  <span key={`empty-${i}`} aria-hidden className="inline-flex h-8 min-w-24 rounded-full border-2 border-dashed border-gold/70 bg-gold-wash/40" />
                );
              })}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {slot.from
                .filter((skill) => !slot.picked.includes(skill))
                .map((skill) => {
                  const already = rows.find((r) => r.skill === skill)?.proficient;
                  return (
                    <Chip
                      key={skill}
                      on={false}
                      disabled={full || !!already}
                      title={already ? t("You're already trained in this from somewhere else") : aboutOf(skill)}
                      onClick={() => onChange(toggleSkillPick(c, skill, slot.source))}
                    >
                      {t(skill)}
                      {already && <span className="text-xs">({t("trained")})</span>}
                    </Chip>
                  );
                })}
            </div>
          </div>
        );
      })}

      {problems.length > 0 && (
        <div className="rounded-md border border-gold/60 bg-gold-wash px-3 py-2 text-sm">
          <ul className="flex flex-col gap-1">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          {stalePicks(c, registry).length > 0 && (
            <Button size="sm" className="mt-2" onClick={() => onChange(removeStalePicks(c, registry))}>
              {t("Remove picks that no longer apply")}
            </Button>
          )}
        </div>
      )}

      {/* Fits a phone without scrolling sideways: there, the trained mark (the row's tint and bold name shows it),
          the sources and the descriptions step aside. */}
      <div className="overflow-x-auto rounded-md border border-line bg-surface">
        <table className="w-full text-left">
          <thead className="border-b border-line text-sm text-ink-soft">
            <tr>
              <th className="px-3 py-1.5 font-medium max-sm:pr-1">{t("Skill")}</th>
              <th className="px-2 py-1.5 font-medium max-sm:px-1 max-sm:text-[min(0.75rem,3vw)]">{t("Bonus")}</th>
              <th className={cx("px-2 py-1.5 font-medium max-sm:px-1 max-sm:text-[min(0.75rem,3vw)]", !editOther && "max-sm:hidden")} title={t("Adds your proficiency bonus")}>
                {t("Trained")}
              </th>
              {showExpertise && (
                <th className="px-2 py-1.5 font-medium max-sm:px-1 max-sm:text-[min(0.75rem,3vw)]" title={t("Adds your proficiency bonus twice")}>
                  {t("Expertise")}
                </th>
              )}
              <th className="px-3 py-1.5 font-medium max-sm:hidden">{t("Trained by")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.skill} className={cx(r.proficient && "bg-indigo-wash/40")}>
                <th scope="row" className="px-3 py-1 font-normal max-sm:pr-1">
                  <span className={cx(r.proficient && "font-bold")}>{t(r.skill)}</span> <span className="text-xs text-ink-soft">{t(r.ability.toUpperCase())}</span>
                  {aboutOf(r.skill) && <span className="block max-w-[38ch] text-xs leading-snug text-ink-soft max-sm:hidden">{aboutOf(r.skill)}</span>}
                </th>
                <td className={cx("px-2 py-1 max-sm:px-1", r.proficient && "font-bold")}>{fmt(r.modifier)}</td>
                <td className={cx("px-2 py-1 max-sm:px-1", !editOther && "max-sm:hidden")}>
                  {editOther ? (
                    <input
                      type="checkbox"
                      className="size-4"
                      aria-label={t("Extra proficiency in {skill}", { skill: t(r.skill) })}
                      checked={otherPicks.has(r.skill)}
                      disabled={r.proficient && !otherPicks.has(r.skill)}
                      onChange={() => onChange(toggleSkillPick(c, r.skill, "other"))}
                    />
                  ) : r.proficient ? (
                    <span className="text-indigo">{t("Yes")}</span>
                  ) : (
                    ""
                  )}
                </td>
                {showExpertise && (
                  <td className="px-2 py-1 max-sm:px-1">
                    <input
                      type="checkbox"
                      className="size-4 [--check:var(--gold)]"
                      aria-label={t("Expertise in {skill}", { skill: t(r.skill) })}
                      checked={r.expertise}
                      disabled={!r.proficient || (!r.expertise && expUsed >= expAllowed)}
                      onChange={() => onChange(toggleExpertise(c, r.skill))}
                    />
                  </td>
                )}
                <td className="px-3 py-1 text-sm text-ink-soft max-sm:hidden">{r.sources.join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span>
          {t("Passive Perception")} <strong>{passivePerception(c, registry)}</strong>
          <span className="text-ink-soft"> {t("(10 + your Perception bonus: what you notice without rolling)")}</span>
        </span>
        {expAllowed > 0 && <Count have={expUsed} of={expAllowed} noun={t("Expertise used")} />}
        <Button size="sm" variant={editOther ? "primary" : "secondary"} onClick={() => setEditOther(!editOther)}>
          {editOther ? t("Done") : t("Add other proficiencies")}
        </Button>
        {editOther && <span className="text-ink-soft">{t("Tick skills you're trained in from multiclassing, feats or your GM.")}</span>}
      </div>
    </div>
  );
}
