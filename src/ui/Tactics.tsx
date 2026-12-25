/**
 * Tactic cards on screen: how a foe fights in three steps, joined by arrows, with the step that counts now lit up
 * during a fight. What's shown comes from the stat block until the GM changes it.
 */
import { Fragment, useState } from "react";
import { ArrowDown, ArrowRight, Pencil, Shuffle, Undo2 } from "lucide-react";
import type { Campaign, Combatant } from "../core/campaign";
import type { ContentRegistry } from "../core/registry";
import { anotherIdea, currentStep, dropTactic, type Foe, type Plan, savedTactic, saveTactic, TACTIC_STEPS, tacticFor, type TacticStep } from "../core/tactics";
import { Button, cx, Field, inputClass } from "./kit";
import { plainMentions } from "../core/mentions";
import { MentionArea, MentionText } from "./mentions";
import { txPart } from "@/i18n/content";
import { t } from "@/i18n";

type Fighter = Foe & Partial<Pick<Combatant, "hp" | "hpMax">>;
const nameOf = (p: { name: string; description: string }) => txPart(p.name, p.description).name;
const stepName = (step: TacticStep, plan: Plan) => (step === "opening" ? t("Round 1") : step === "next" ? t("After that") : t("Below {n}% HP", { n: plan.hurtAt }));

/** The foe acting now: what its card says to do. */
export function TacticLine({ campaign: c, foe, registry, round, onOpen }: { campaign: Campaign; foe: Fighter; registry: ContentRegistry; round: number; onOpen: () => void }) {
  const plan = tacticFor(c, foe, registry, nameOf);
  if (!plan) return null;
  const step = currentStep(plan, foe, round);
  if (!plan[step].trim()) return null;
  return (
    <button
      type="button"
      data-tactic
      onClick={onOpen}
      aria-label={t("Tactics of {name}", { name: foe.name })}
      className="basis-full rounded-md bg-gold-wash/60 px-2.5 py-1.5 text-left text-sm hover:bg-gold-wash max-md:min-w-0 max-md:truncate max-md:py-1"
    >
      <strong>{stepName(step, plan)}:</strong> {plainMentions(plan[step])}
    </button>
  );
}

/** `round`: the fight's, while there is one. */
export function TacticCard({ campaign: c, foe, registry, onSave, round }: { campaign: Campaign; foe: Fighter; registry: ContentRegistry; onSave: (c: Campaign) => void; round?: number }) {
  const [editing, setEditing] = useState<Plan | null>(null);
  const def = foe.creatureRef ? registry.getKind(foe.creatureRef, "creature") : undefined;
  const plan = tacticFor(c, foe, registry, nameOf);
  const saved = savedTactic(c, foe);

  if (editing)
    return (
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(saveTactic(c, foe, editing));
          setEditing(null);
        }}
      >
        {TACTIC_STEPS.map((step) => (
          <Field key={step} label={step === "hurt" ? t("When it's hurt") : stepName(step, editing)}>
            <MentionArea rows={2} maxLength={500} className={inputClass} value={editing[step]} onChange={(e) => setEditing({ ...editing, [step]: e.target.value })} />
          </Field>
        ))}
        <label className="flex flex-wrap items-center gap-2 text-sm">
          {t("Hurt means below this % of its hit points:")}
          <input
            type="number"
            min={1}
            max={100}
            className={cx(inputClass, "w-20")}
            value={editing.hurtAt}
            onChange={(e) => setEditing({ ...editing, hurtAt: Math.min(100, Math.max(1, Math.round(Number(e.target.value) || 1))) })}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" variant="primary">
            {t("Save")}
          </Button>
          <Button type="button" size="sm" onClick={() => setEditing(null)}>
            {t("Cancel")}
          </Button>
        </div>
      </form>
    );

  if (!plan)
    return (
      <div className="flex flex-col items-start gap-2">
        <p className="text-sm text-ink-soft">{t("Without a stat block Weaver has nothing to go by. Write the three steps yourself.")}</p>
        <Button size="sm" onClick={() => setEditing({ opening: "", next: "", hurt: "", hurtAt: 50 })}>
          <Pencil /> {t("Write a card")}
        </Button>
      </div>
    );

  const now = round === undefined ? undefined : currentStep(plan, foe, round);
  return (
    <div className="@container flex flex-col gap-2">
      <ol aria-label={t("Tactics of {name}", { name: foe.name })} className="flex flex-col gap-1 @lg:flex-row @lg:items-stretch">
        {TACTIC_STEPS.map((step, i) => (
          <Fragment key={step}>
            {i > 0 && (
              <li aria-hidden className="grid shrink-0 place-items-center text-ink-soft">
                <ArrowDown className="size-4 @lg:hidden" />
                <ArrowRight className="hidden size-4 @lg:block" />
              </li>
            )}
            <li
              aria-current={now === step ? "step" : undefined}
              className={cx("min-w-0 flex-1 rounded-lg border px-3 py-2", now === step ? "border-gold bg-gold-wash" : step === "hurt" ? "border-madder/40" : "border-line")}
            >
              <span className={cx("block text-xs font-semibold", step === "hurt" ? "text-madder" : "text-ink-soft")}>{stepName(step, plan)}</span>
              <span className="text-sm [overflow-wrap:anywhere]">
                <MentionText text={plan[step] || "–"} />
              </span>
            </li>
          </Fragment>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        {def && (
          <Button
            size="sm"
            onClick={() => {
              onSave(saveTactic(c, foe, anotherIdea(def, registry, plan, nameOf)));
            }}
          >
            <Shuffle /> {t("Another idea")}
          </Button>
        )}
        <Button size="sm" variant="quiet" onClick={() => setEditing(plan)}>
          <Pencil /> {t("Edit")}
        </Button>
        {saved && (
          <Button
            size="sm"
            variant="quiet"
            onClick={() => {
              onSave(dropTactic(c, foe));
            }}
          >
            <Undo2 /> {def ? t("Back to the first suggestion") : t("Remove the card")}
          </Button>
        )}
      </div>
    </div>
  );
}
