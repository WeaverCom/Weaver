/** The Workshop's test bench: sample characters made with this pack at a few levels, and what breaks (core/testBench.ts). */
import { useState } from "react";
import { Check, FlaskConical } from "lucide-react";
import type { Pack } from "../core/schema";
import { benchPack, type BenchRun } from "../core/testBench";
import { Button, cx, Paged } from "./kit";
import { t, tn } from "@/i18n";

export function TestBench({ pack, others }: { pack: Pack; others: Pack[] }) {
  const [run, setRun] = useState<{ pack: Pack; runs: BenchRun[] } | "busy" | null>(null);
  const done = run && run !== "busy" ? run : undefined;
  const broken = done?.runs.filter((r) => r.levels.some((l) => l.problems.length)) ?? [];
  const start = () => {
    setRun("busy");
    // Lets the button say it's working before the work takes the page.
    setTimeout(() => setRun({ pack, runs: benchPack(pack, others) }), 30);
  };
  return (
    <section className="flex flex-col gap-3 rounded-md border border-line bg-surface p-4" aria-label={t("Test bench")}>
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-serif text-xl font-bold">{t("Test bench")}</h3>
        <p className="min-w-[min(16rem,100%)] flex-1 text-sm text-ink-soft">{t("Makes sample characters with this pack, from the first level to the last, and shows what breaks.")}</p>
        <Button onClick={start} disabled={run === "busy"}>
          <FlaskConical /> {run === "busy" ? t("Trying…") : done ? t("Try again") : t("Try the pack")}
        </Button>
      </div>
      {done && (
        <div role="status" className="flex flex-col gap-2">
          <p className={cx("font-medium", broken.length ? "text-madder" : "text-moss")}>
            {!done.runs.length
              ? t("Nothing here to make a character with: the bench tries classes, subclasses, species and backgrounds.")
              : broken.length
                ? tn(broken.length, "{n} of {all} has problems.", "{n} of {all} have problems.", { all: done.runs.length })
                : tn(done.runs.length, "{n} character made, no problems.", "{n} characters made, no problems.")}
          </p>
          {done.pack !== pack && <p className="text-sm text-ink-soft">{t("The pack changed since: try again.")}</p>}
          <Paged items={[...broken, ...done.runs.filter((r) => !broken.includes(r))]} size={8}>
            {(shown) => (
              <ul className="divide-y divide-line rounded-md border border-line">
                {shown.map((r) => (
                  <li key={r.name} className="flex flex-col gap-1 px-3 py-2">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="min-w-[min(12rem,100%)] flex-1 font-medium">{r.name}</span>
                      {r.levels.map((l) => (
                        <span
                          key={l.level}
                          className={cx("inline-flex items-center gap-1 text-sm", l.problems.length ? "font-medium text-madder" : "text-ink-soft")}
                          title={l.hp ? t("{hp} HP, AC {ac}", { hp: l.hp, ac: l.ac ?? "–" }) : undefined}
                        >
                          {t("Level {n}", { n: l.level })} {l.problems.length ? l.problems.length : <Check role="img" aria-label={t("fine")} className="size-3.5 text-moss" />}
                        </span>
                      ))}
                    </div>
                    {r.levels.some((l) => l.problems.length) && (
                      <ul className="list-disc pl-5 text-sm">
                        {[...new Map(r.levels.flatMap((l) => l.problems.map((p) => [p, l.level] as const)).reverse())].reverse().map(([p, level]) => (
                          <li key={p}>
                            {p} <span className="text-ink-soft">({t("from level {n}", { n: level })})</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Paged>
        </div>
      )}
    </section>
  );
}
