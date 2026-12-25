/**
 * Rules text whose dice can be tapped: "2d6 + 3" and "+5 to hit" roll where they're read, and the result stays
 * beside them. Only inside <Rollable> (Play, the fight, the compendium): elsewhere the text is just text.
 */
import { createContext, useContext, useState, type ReactNode } from "react";
import { rollParts, type RollPart } from "../core/rollText";
import { formatFormula, parseDice, rollFormula } from "../core/dice";
import { t } from "@/i18n";
import { rollDie } from "./dice";

export interface InlineRoll {
  label: string;
  total: number;
  detail: string;
}
interface Rolling {
  /** What the rolls are for ("Goblin 2"), for the record. */
  label: string;
  onRoll?: (r: InlineRoll) => void;
}
const Ctx = createContext<Rolling | null>(null);

export function Rollable({ label = "", onRoll, children }: { label?: string; onRoll?: Rolling["onRoll"]; children: ReactNode }) {
  const outer = useContext(Ctx);
  return <Ctx.Provider value={{ label: label || outer?.label || "", onRoll: onRoll ?? outer?.onRoll }}>{children}</Ctx.Provider>;
}

const sign = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);
const chip = "cursor-pointer rounded px-0.5 font-sans text-[0.92em] font-semibold text-indigo underline decoration-indigo/40 decoration-dotted underline-offset-4 hover:bg-indigo-wash";

interface Shown {
  /** Changes with every roll, so the same number again still shows as new. */
  n: number;
  text: string;
  /** A d20's second die, for advantage or disadvantage. */
  other?: string;
  title: string;
  critical?: boolean;
}

function RollChip({ part }: { part: RollPart }) {
  const ctx = useContext(Ctx);
  const [shown, setShown] = useState<Shown | null>(null);
  const damage = (text: string, critical = false) => {
    const f = parseDice(text);
    if (!f) return;
    const r = rollFormula(f, rollDie, critical);
    const detail = formatFormula(f, critical);
    setShown((s) => ({ n: (s?.n ?? 0) + 1, text: String(r.total), title: `${detail}: ${r.dice.map((d) => d.value).join(" + ")}${r.modifier ? ` ${sign(r.modifier)}` : ""}` }));
    ctx?.onRoll?.({ label: ctx.label || detail, total: r.total, detail });
  };
  const test = (bonus: number) => {
    const [a, b] = [rollDie(20), rollDie(20)];
    setShown((s) => ({
      n: (s?.n ?? 0) + 1,
      text: String(a + bonus),
      other: String(b + bonus),
      title: `d20 ${a} ${sign(bonus)}. ${t("The second number is another roll, for advantage or disadvantage.")}`,
      critical: a === 20,
    }));
    ctx?.onRoll?.({ label: ctx.label || "d20", total: a + bonus, detail: `d20 ${a}` });
  };
  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    fn();
  };
  return (
    <>
      <button type="button" className={chip} aria-label={t("Roll {dice}", { dice: part.text })} onClick={stop(() => (part.dice ? damage(part.dice) : test(part.bonus ?? 0)))}>
        {part.text}
      </button>
      {shown && (
        <output key={shown.n} title={shown.title} className="mx-1 inline-flex animate-in items-baseline gap-1 rounded bg-gold-wash px-1.5 font-sans text-[0.92em] font-bold text-ink zoom-in-75">
          {shown.text}
          {shown.other && <span className="font-normal text-ink-soft">/ {shown.other}</span>}
          {shown.critical && part.damage && (
            <button type="button" className="font-semibold text-indigo underline" onClick={stop(() => damage(part.damage!, true))}>
              {t("Critical")}
            </button>
          )}
        </output>
      )}
    </>
  );
}

/** Text with its rolls to tap, where that's on. */
export function RollText({ text }: { text: string }) {
  const on = useContext(Ctx);
  if (!on) return text;
  return rollParts(text).map((p, i) => (p.dice || p.bonus !== undefined ? <RollChip key={i} part={p} /> : p.text));
}

/** A d20 bonus to tap (a stat block's ability or save); plain text where rolling is off. */
export function BonusRoll({ bonus, text, label }: { bonus: number; text?: string; label?: string }) {
  const on = useContext(Ctx);
  const shown = text ?? sign(bonus);
  if (!on) return shown;
  return (
    <Rollable label={[on.label, label].filter(Boolean).join(": ")}>
      <RollChip part={{ text: shown, bonus }} />
    </Rollable>
  );
}
