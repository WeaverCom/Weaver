/**
 * What the GM asks of the party (core/asks.ts), from both sides: the player's cards in Play, each answered with a
 * tap, and the GM's dialog and answers.
 */
import { useEffect, useMemo, useState } from "react";
import { Check, Dices, HeartPulse, Hourglass, Megaphone, Moon, Sparkles, Swords, X, Zap, type LucideIcon } from "lucide-react";
import { ABILITIES, ABILITY_NAMES } from "../core/abilities";
import { accept, answerOf, answerRoll, ask, asksFor, canAsk, dropAsk, openRolls, turnDown } from "../core/asks";
import type { Ask, Campaign } from "../core/campaign";
import type { Character } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import type { Ability } from "../core/schema";
import { deriveSheet } from "../core/sheet";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { t } from "@/i18n";
import { txName } from "@/i18n/content";
import { Button, Chip, cx, fmtMod, Field, inputClass, SelectBox } from "./kit";
import type { TrayCheck } from "./DiceTray";
import { setLiveSync } from "./campaignSync";
import { rollDie } from "./dice";
import { TypedRoll } from "./typedRoll";

/** "Dexterity save", "Perception", "Initiative": what a roll asked for is. */
export function rollName(what: string): string {
  const [kind, of = ""] = what.split(":");
  if (kind === "initiative") return t("Initiative");
  if (kind === "skill") return t("{skill} check", { skill: t(of) });
  const ability = t(ABILITY_NAMES[of as Ability] ?? of);
  return kind === "save" ? t("{ability} saving throw", { ability }) : t("{ability} check", { ability });
}

const conditionName = (reg: ContentRegistry, name: string) => {
  const def = reg.all("condition").find((x) => x.name.toLowerCase() === name.toLowerCase());
  return def ? txName(def) : name;
};

function askText(a: Ask, reg: ContentRegistry): string {
  const n = a.amount ?? 0;
  if (a.kind === "roll") return rollName(a.what);
  if (a.kind === "damage") return t("{n} damage", { n });
  if (a.kind === "heal") return t("{n} hit points back", { n });
  if (a.kind === "xp") return t("{n} XP", { n });
  if (a.kind === "rest") return a.what === "long" ? t("Long rest") : t("Short rest");
  return conditionName(reg, a.what);
}
const ICONS: Record<Ask["kind"], LucideIcon> = { roll: Dices, damage: Swords, heal: HeartPulse, condition: Zap, xp: Sparkles, rest: Moon };

/**
 * Without a GM, in the fight: what this device's own characters have to take or roll, answered on the spot instead of
 * on each sheet.
 */
export function OwnAsks({ campaign: c, mine, registry, onChange }: { campaign: Campaign; mine: Character[]; registry: ContentRegistry; onChange: (c: Character) => void }) {
  const waiting = mine.flatMap((ch) => {
    const asks = asksFor(c, ch).filter((a) => a.kind !== "rest");
    return asks.length ? [{ ch, asks }] : [];
  });
  return waiting.map(({ ch, asks }) => (
    <section key={ch.id} aria-label={ch.name} className="flex flex-col gap-1.5">
      <h4 className="font-serif text-lg font-bold">{ch.name}</h4>
      <AskCards
        label={t("What happens to {name}", { name: ch.name })}
        asks={asks}
        checks={deriveSheet(ch, registry).abilities.map((a) => ({ value: `save:${a.ability}`, label: "", name: rollName(`save:${a.ability}`), bonus: a.save }))}
        registry={registry}
        onRoll={(a, check, d20) => onChange(answerRoll(ch, a, (d20 ?? rollDie(20)) + (check?.bonus ?? 0)))}
        onTake={(a, amount) => onChange(accept(ch, a, registry, amount))}
        onDrop={(a) => onChange(turnDown(ch, a))}
      />
    </section>
  ));
}

/** Play: what the GM asks for, waiting for a tap. */
export function AskCards({
  asks,
  checks,
  registry,
  onRoll,
  onTake,
  onDrop,
  label = t("From your GM"),
}: {
  label?: string;
  asks: Ask[];
  checks: TrayCheck[];
  registry: ContentRegistry;
  /** `d20`: the number on the player's own die; without it Weaver rolls. */
  onRoll: (a: Ask, check: TrayCheck | undefined, d20?: number) => void;
  onTake: (a: Ask, amount?: number) => void;
  onDrop: (a: Ask) => void;
}) {
  if (!asks.length) return null;
  return (
    <ul aria-label={label} className="flex flex-col gap-2">
      {asks.map((a) => {
        const Icon = ICONS[a.kind];
        const check = checks.find((x) => x.value === a.what);
        const n = a.amount ?? 0;
        return (
          <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-gold bg-gold-wash/50 px-3 py-2">
            <Icon aria-hidden className="size-5 shrink-0 text-gold" />
            <strong className="min-w-0 flex-1 basis-24 font-serif text-lg leading-tight">{askText(a, registry)}</strong>
            <span className="flex flex-wrap items-center gap-1.5">
              {a.kind === "roll" ? (
                <>
                  <Button size="sm" variant="primary" onClick={() => onRoll(a, check)}>
                    <Dices /> {check ? t("Roll {bonus}", { bonus: fmtMod(check.bonus) }) : t("Roll")}
                  </Button>
                  <TypedRoll label={t("Your d20")} max={20} onUse={(d) => onRoll(a, check, d)} short />
                </>
              ) : (
                <>
                  <Button size="sm" variant="primary" onClick={() => onTake(a)}>
                    <Check /> {t("Take")}
                  </Button>
                  {a.kind === "damage" && n > 1 && (
                    <Button size="sm" onClick={() => onTake(a, Math.floor(n / 2))}>
                      {t("Half ({n})", { n: Math.floor(n / 2) })}
                    </Button>
                  )}
                </>
              )}
              <Button size="sm" variant="quiet" className="px-2" aria-label={t("Dismiss")} title={t("Dismiss")} onClick={() => onDrop(a)}>
                <X />
              </Button>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** GM: one dialog for everything asked of the party: a roll, a rest, XP. */
export function AskParty({
  campaign: c,
  own,
  registry,
  onSave,
  className,
}: {
  campaign: Campaign;
  own: ReadonlySet<string>;
  registry: ContentRegistry;
  onSave: (c: Campaign) => void;
  className?: string;
}) {
  const reach = c.party.filter((p) => p.status === "active" && canAsk(c, p, own));
  const [open, setOpen] = useState(false);
  const [what, setWhat] = useState("skill:Perception");
  const [number, setNumber] = useState("");
  const [left, setLeft] = useState<string[]>([]);
  const skills = useMemo(
    () =>
      registry
        .all("rule")
        .filter((r) => r.category === "skill")
        .map((r) => r.name)
        .sort((a, b) => t(a).localeCompare(t(b))),
    [registry],
  );
  if (!reach.length) return null;
  const to = reach.filter((p) => !left.includes(p.id)).map((p) => p.id);
  const kind = what === "xp" ? "xp" : what.startsWith("rest:") ? "rest" : "roll";
  const n = Math.max(0, parseInt(number, 10) || 0);
  const send = () => {
    onSave(
      ask(c, { to, kind, what: kind === "rest" ? what.slice(5) : kind === "roll" ? what : "", ...(kind === "xp" ? { amount: n } : {}), ...(kind === "roll" && n ? { dc: Math.min(100, n) } : {}) }),
    );
    setOpen(false);
    setNumber("");
  };
  return (
    <>
      <Button className={className} onClick={() => setOpen(true)}>
        <Megaphone /> {t("Ask the party")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle className="font-serif text-2xl font-bold">{t("Ask the party")}</DialogTitle>
          <DialogDescription className="text-sm text-ink-soft">{t("It shows up in each player's Play tab.")}</DialogDescription>
          <div className="grid grid-cols-[1fr_6rem] gap-3">
            <Field label={t("What")}>
              <SelectBox
                aria-label={t("What")}
                value={what}
                onValueChange={setWhat}
                groups={[
                  { label: t("Skills"), options: skills.map((s) => ({ value: `skill:${s}`, label: t(s) })) },
                  { label: t("Saving throws"), options: ABILITIES.map((a) => ({ value: `save:${a}`, label: rollName(`save:${a}`) })) },
                  { label: t("Ability checks"), options: [{ value: "initiative", label: t("Initiative") }, ...ABILITIES.map((a) => ({ value: `check:${a}`, label: rollName(`check:${a}`) }))] },
                  {
                    label: t("Give"),
                    options: [
                      { value: "rest:short", label: t("Short rest") },
                      { value: "rest:long", label: t("Long rest") },
                      { value: "xp", label: t("Experience points") },
                    ],
                  },
                ]}
              />
            </Field>
            {kind !== "rest" && (
              <Field label={kind === "xp" ? t("XP each") : t("DC")}>
                <input type="number" min={0} className={inputClass} placeholder={kind === "xp" ? "0" : "–"} value={number} onChange={(e) => setNumber(e.target.value)} />
              </Field>
            )}
          </div>
          <div role="group" aria-label={t("Who")} className="flex flex-wrap gap-1.5">
            {reach.map((p) => (
              <Chip key={p.id} on={to.includes(p.id)} onClick={() => setLeft(to.includes(p.id) ? [...left, p.id] : left.filter((x) => x !== p.id))}>
                {p.name}
              </Chip>
            ))}
          </div>
          <Button variant="primary" className="self-end" disabled={!to.length || (kind === "xp" && !n)} onClick={send}>
            {t("Send")}
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** GM: what the party rolled, one line per roll asked for. */
export function AskResults({ campaign: c, onSave }: { campaign: Campaign; onSave: (c: Campaign) => void }) {
  const rolls = openRolls(c);
  const member = (id: string): Character | undefined => c.party.find((p) => p.id === id);
  const waiting = !!c.link && rolls.some((a) => a.to.some((id) => member(id) && answerOf(a, member(id)!) === undefined));
  // Answers come in while someone still has to roll.
  useEffect(() => {
    if (!waiting) return;
    setLiveSync(true);
    return () => setLiveSync(false);
  }, [waiting]);
  if (!rolls.length) return null;
  return (
    <ul aria-label={t("What they rolled")} className="flex flex-col gap-1.5">
      {rolls.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-sunken/60 px-3 py-1.5 text-sm">
          <strong className="font-serif text-base">
            {rollName(a.what)}
            {a.dc ? `, ${t("DC {dc}", { dc: a.dc })}` : ""}
          </strong>
          {a.to.map((id) => {
            const p = member(id);
            const total = p && answerOf(a, p);
            if (!p) return null;
            const met = a.dc && total !== undefined ? total >= a.dc : undefined;
            return (
              <span key={id} className="inline-flex items-center gap-1">
                {p.name}
                {total === undefined ? (
                  <Hourglass role="img" aria-label={t("waiting")} className="size-3.5 text-ink-soft" />
                ) : (
                  <strong className={cx("text-base", met === true && "text-moss", met === false && "text-madder")}>
                    {total}
                    {met !== undefined && <span className="sr-only">, {met ? t("Success") : t("Failure")}</span>}
                  </strong>
                )}
              </span>
            );
          })}
          <button
            type="button"
            aria-label={t("Clear")}
            title={t("Clear")}
            className="ml-auto grid size-6 place-items-center rounded text-ink-soft hover:text-ink"
            onClick={() => onSave(dropAsk(c, a.id))}
          >
            <X className="size-3.5" />
          </button>
        </li>
      ))}
    </ul>
  );
}
