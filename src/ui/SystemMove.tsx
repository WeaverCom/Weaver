/**
 * Making one of a game system's bigger rolls, step by step: what it's for, the way to go about it, the dice, and
 * then what the result lets the player choose. Rolls that only throw dice stay plain buttons (SystemView.tsx).
 */
import { useState } from "react";
import { Check, Dices, Flame, Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import type { Character } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import { holds, rollSpecs, settleRoll, throwRoll, type RollSpec, type SystemEntry, type Thrown, type TrackNote } from "../core/system";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { rollReport } from "./DiceTray";
import { rollDie } from "./dice";
import { Button, cx, fmtMod } from "./kit";
import { t } from "@/i18n";

/** What a roll did to the character: "Health −1, Momentum +2". */
export const changesText = (changed: TrackNote[]) => changed.map((x) => (x.text ? `${x.name}: ${x.text}` : `${x.name} ${x.by > 0 ? "+" : "−"}${Math.abs(x.by)}`)).join(", ");

/** Is there more to a roll than a click: ways to choose from, a number to add, something to decide afterwards? */
export const needsMove = (r: RollSpec): boolean => r.mode === "versus" || r.ways.length > 0 || r.adds || r.outcomes.some((o) => o.options?.length || o.next?.length || o.ends);

/** The colour of a result: everything beaten, some of it, nothing. */
const toneOf = (r: Thrown["report"], count?: number) => (count === undefined ? "text-ink" : r.value >= count ? "text-moss" : r.value > 0 ? "text-gold" : "text-madder");

export function MoveDialog({
  c,
  sys,
  registry,
  onChange,
  start,
  goal,
  onClose,
}: {
  c: Character;
  sys: SystemEntry;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
  /** The roll to begin with; its result may lead to others. */
  start: string;
  /** The goal it's made on. */
  goal?: string;
  onClose: () => void;
}) {
  const [id, setId] = useState(start);
  const [add, setAdd] = useState(0);
  const [thrown, setThrown] = useState<Thrown | null>(null);
  const [burn, setBurn] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const spec = rollSpecs(c, sys, registry, goal).find((r) => r.id === id);
  if (!spec) return null;
  const on = goal ? c.sys.goals.find((g) => g.id === goal) : undefined;

  const go = (way?: number) => {
    try {
      const made = throwRoll(c, sys, registry, id, rollDie, { way, add, goal });
      if (!made) return;
      const said = made.report.outcome;
      // Nothing was rolled and there's nothing to decide: it's done.
      if (spec.mode === "action" && !said?.options?.length && !said?.next?.length) return finish(made);
      setBurn(false);
      setPicked([]);
      setThrown(made);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  const take = (made: Thrown, choice: { burn?: boolean; options?: number[] }) => {
    const done = settleRoll(made, sys, registry, choice);
    onChange(done.character);
    const moved = changesText(done.changed);
    if (spec.mode === "action") toast(moved ? t("{name}: {result}", { name: spec.name, result: moved }) : spec.name);
    // It was all read here: the tray keeps it, without opening over the page.
    else rollReport(spec.name, moved ? { ...done.report, text: `${done.report.text}. ${moved}` } : done.report, faces(spec), true);
  };
  const finish = (made: Thrown) => {
    take(made, {});
    onClose();
  };
  /** Takes the result as it stands, then closes or goes on to the roll it leads to. */
  const settle = (next?: string) => {
    if (thrown) take(thrown, { burn, options: picked });
    if (!next) return onClose();
    setThrown(null);
    setAdd(0);
    setBurn(false);
    setPicked([]);
    setId(next);
  };

  const report = thrown ? (burn && thrown.burned ? thrown.burned : thrown.report) : undefined;
  const result = report?.outcome;
  const most = result?.choose ?? 1;
  const chosen = picked.flatMap((i) => result?.options?.[i] ?? []);
  const settled = thrown ? settleRoll(thrown, sys, registry, { burn, options: picked }) : undefined;
  // What it leads to depends on how it left them: at 0 health, there's more to roll.
  const open = settled ? new Set(rollSpecs(settled.character, sys, registry, goal).flatMap((r) => (r.hidden ? [] : [r.id]))) : new Set<string>();
  const next = [...new Set([...(result?.next ?? []), ...chosen.flatMap((o) => o.next ?? [])])].flatMap((x) => sys.rolls.find((r) => r.id === x && open.has(r.id)) ?? []);
  const preview = settled ? changesText(settled.changed) : "";
  const options = (result?.options ?? []).flatMap((o, i) => (thrown && holds(o.when, thrown.vars) ? [{ ...o, i }] : []));

  return (
    <Dialog open onOpenChange={(o) => !o && settle()}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-4 overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl leading-tight font-bold">{spec.name}</DialogTitle>
          <DialogDescription className={cx("text-ink-soft", !spec.description && !on && "sr-only")}>{[on?.name, spec.description].filter(Boolean).join(". ") || spec.name}</DialogDescription>
        </DialogHeader>

        {!thrown && (
          <>
            {spec.ways.length > 0 ? (
              <ul className="flex flex-col gap-2" aria-label={t("How?")}>
                {spec.ways.map((w) => (
                  <li key={w.index}>
                    <button
                      type="button"
                      disabled={!spec.affordable}
                      onClick={() => go(w.index)}
                      className="flex w-full items-center gap-3 rounded-lg border border-line px-3 py-2 text-left hover:border-indigo/60 hover:bg-indigo-wash/50 disabled:opacity-50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{w.name}</span>
                        {w.description && <span className="block text-sm text-ink-soft">{w.description}</span>}
                      </span>
                      {spec.mode === "under" && <strong className="font-serif text-xl">{(spec.target ?? 0) + w.bonus + add}</strong>}
                      {spec.mode !== "action" && spec.mode !== "under" && <strong className="font-serif text-xl">{fmtMod(spec.bonus + w.bonus + add)}</strong>}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <Button variant="primary" disabled={!spec.affordable} onClick={() => go()} className="self-start">
                {spec.mode !== "action" && <Dices />} {spec.mode === "action" ? t("Do it") : t("Roll")}
                {spec.mode === "versus" && <span>{spec.dice.trim() ? fmtMod(spec.bonus + add) : spec.bonus}</span>}
              </Button>
            )}
            {spec.adds && (
              <p className="flex items-center gap-2 text-sm text-ink-soft">
                {t("Something helps?")}
                <Button size="sm" aria-label={t("Add one less")} disabled={add <= -5} onClick={() => setAdd(add - 1)}>
                  <Minus />
                </Button>
                <strong className="w-7 text-center text-ink">{fmtMod(add)}</strong>
                <Button size="sm" aria-label={t("Add one more")} disabled={add >= 5} onClick={() => setAdd(add + 1)}>
                  <Plus />
                </Button>
              </p>
            )}
          </>
        )}

        {thrown && report && (
          <>
            {spec.mode === "versus" && <Versus thrown={thrown} burn={burn} />}
            {spec.mode !== "versus" && spec.mode !== "action" && <p className="font-serif text-5xl font-bold">{report.total}</p>}
            <div aria-live="polite">
              {result && <h3 className={cx("font-serif text-2xl leading-tight font-bold", toneOf(report, spec.versus?.count))}>{result.label}</h3>}
              {result?.description && <p className="mt-1 whitespace-pre-line">{result.description}</p>}
              {report.match && <p className="mt-1 text-sm text-indigo">{t("The dice to beat match: something unexpected happens too.")}</p>}
            </div>
            {thrown.burned && spec.burn && (
              <Button className="self-start" aria-pressed={burn} onClick={() => (setBurn(!burn), setPicked([]))}>
                <Flame className="text-madder" />
                {burn ? t("Keep my {name}", { name: spec.burn.name }) : t("Spend all {name}: {result}", { name: spec.burn.name, result: thrown.burned.outcome?.label ?? t("Success") })}
              </Button>
            )}
            {options.length > 0 && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1.5 text-sm font-medium">{most === 1 ? t("Choose one") : t("Choose up to {n}", { n: most })}</legend>
                {options.map(({ i, ...o }) => {
                  const is = picked.includes(i);
                  return (
                    <button
                      key={o.label}
                      type="button"
                      aria-pressed={is}
                      onClick={() => setPicked(is ? picked.filter((x) => x !== i) : [...picked, i].slice(-most))}
                      className={cx(
                        "flex items-center gap-3 rounded-lg border px-3 py-2 text-left",
                        is ? "border-indigo bg-indigo-wash" : "border-line hover:border-indigo/60 hover:bg-indigo-wash/50",
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{o.label}</span>
                        {o.description && <span className="block text-sm text-ink-soft">{o.description}</span>}
                      </span>
                      {is && <Check aria-hidden className="size-4 shrink-0 text-indigo" />}
                    </button>
                  );
                })}
              </fieldset>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {next.map((r) => (
                <Button key={r.id} variant="primary" onClick={() => settle(r.id)}>
                  {r.name}
                </Button>
              ))}
              <Button variant={next.length || (options.length > 0 && !picked.length) ? "secondary" : "primary"} onClick={() => settle()}>
                {t("Done")}
              </Button>
              {preview && <span className="text-sm text-ink-soft">{preview}</span>}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export const faces = (r: RollSpec): number => r.pool?.die ?? r.best?.die ?? 6;

const dieClass = "grid size-10 place-items-center rounded-md border-2 font-serif text-2xl sm:size-12 font-bold";

/** Your score on the left, the dice to beat on the right: the beaten ones are crossed through. */
function Versus({ thrown: { spec, report }, burn }: { thrown: Thrown; burn: boolean }) {
  const spent = burn ? spec.burn?.value : undefined;
  const own = report.dice.reduce((a, b) => a + b, 0);
  // What the die really added: nothing when it was spoiled, less when the score has a limit.
  const spoiled = report.dice.length > 0 && spec.versus?.void === own;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-3 sm:gap-x-5">
      <div className="flex items-center gap-2">
        {report.dice.map((d, i) => (
          <span key={i} className={cx(dieClass, "border-indigo bg-indigo text-on-indigo", spoiled && "opacity-40 line-through")}>
            {d}
          </span>
        ))}
        {report.dice.length > 0 && <span className="font-serif text-xl">{fmtMod(spec.bonus)} =</span>}
        <strong className="font-serif text-5xl leading-none">{report.total}</strong>
      </div>
      <span className="text-sm text-ink-soft">{t("against")}</span>
      <div className="flex gap-2">
        {(report.against ?? []).map((d, i) => {
          const beaten = report.total > d || (spent !== undefined && d < spent);
          return (
            <span key={i} className={cx(dieClass, beaten ? "border-moss bg-moss-wash text-moss line-through" : "border-madder bg-surface text-madder")}>
              {d}
              <span className="sr-only"> ({beaten ? t("beaten") : t("not beaten")})</span>
            </span>
          );
        })}
      </div>
      {spoiled && <p className="basis-full text-sm text-madder">{t("Your {name} is against you: your die counts for nothing.", { name: spec.burn?.name ?? "" })}</p>}
    </div>
  );
}
