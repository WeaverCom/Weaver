/** Limited uses of a foe in the fight, as dots beside its actions; nothing where there's no fight to count for. */
import { createContext, useContext, useState, type ReactNode } from "react";
import type { Combatant } from "../core/campaign";
import { foeUses, LEGENDARY, spendUse, usesLeft, type FoeUse } from "../core/foeUses";
import type { IndexedEntity } from "../core/registry";
import { t } from "@/i18n";
import { cx } from "./kit";
import { rollDie } from "./dice";

interface Counting {
  uses: FoeUse[];
  fighter: Pick<Combatant, "used">;
  onChange: (used: NonNullable<Combatant["used"]>) => void;
}
const Ctx = createContext<Counting | null>(null);

export function FoeUses({ def, fighter, onChange, children }: { def: IndexedEntity<"creature">; fighter: Counting["fighter"]; onChange: Counting["onChange"]; children: ReactNode }) {
  return <Ctx.Provider value={{ uses: foeUses(def), fighter, onChange }}>{children}</Ctx.Provider>;
}

/** The dots of one action; `name` as its stat block has it. */
export function FoeUsePips({ name }: { name: string }) {
  const ctx = useContext(Ctx);
  const use = ctx?.uses.find((u) => u.key === name);
  return ctx && use ? <UseDots use={use} fighter={ctx.fighter} onChange={ctx.onChange} /> : null;
}

export function UseDots({ use, fighter, onChange }: { use: FoeUse; fighter: Pick<Combatant, "used">; onChange: Counting["onChange"] }) {
  const [roll, setRoll] = useState<number | null>(null);
  const left = usesLeft(fighter, use);
  const label = use.key === LEGENDARY ? t("Legendary actions") : use.key;
  return (
    <span className="inline-flex items-center gap-1 align-middle font-sans text-sm font-normal text-ink">
      <span role="group" aria-label={t("{label}: {n} of {max} left", { label, n: left, max: use.max })} className="inline-flex">
        {Array.from({ length: use.max }, (_, i) => (
          <button
            key={i}
            type="button"
            className="grid size-6 place-items-center max-md:size-8"
            aria-label={i < left ? t("Use {name}", { name: label }) : t("Restore {name}", { name: label })}
            onClick={() => {
              setRoll(null);
              onChange(spendUse(fighter, use, i < left ? 1 : -1));
            }}
          >
            <span aria-hidden className={cx("size-3.5 rounded-full border-2", i < left ? "border-gold bg-gold" : "border-line")} />
          </button>
        ))}
      </span>
      {use.recharge && !left ? (
        <button
          type="button"
          className="rounded border border-line px-1.5 text-xs font-semibold text-indigo hover:border-indigo"
          onClick={() => {
            const n = rollDie(6);
            setRoll(n);
            if (n >= use.recharge!) onChange(spendUse(fighter, use, -1));
          }}
        >
          {t("Recharge {n}+", { n: use.recharge })}
        </button>
      ) : null}
      {roll !== null && <output className={cx("rounded px-1 text-xs font-bold", left ? "bg-gold-wash" : "bg-sunken")}>d6: {roll}</output>}
    </span>
  );
}
