/**
 * Hit points as yarn: a ball, and two threads that cross each other as they run out of it. The more hit points, the
 * longer they run; hurt, they wind back in, and their colour goes from green to gold to red. The numbers stand beside it.
 */
import { useState } from "react";
import { t } from "@/i18n";
import { cx } from "./kit";

const [H, START, STEP] = [26, 25, 25.8];
export const widthOf = (turns: number) => START + turns * STEP + 3;

/** One of the two threads, from the ball to the end; `side`: which way it leaves. */
function thread(side: 1 | -1, turns: number) {
  let d = `M${START} ${H / 2}`;
  for (let i = 0; i < turns; i++) {
    const x = START + i * STEP;
    // A curve through the middle at both ends of every turn.
    const y = H / 2 + side * (i % 2 ? -1 : 1) * 11.5;
    d += ` C${(x + STEP * 0.36).toFixed(1)} ${y} ${(x + STEP * 0.64).toFixed(1)} ${y} ${(x + STEP).toFixed(1)} ${H / 2}`;
  }
  return d;
}
export const THREADS = { 9: [thread(1, 9), thread(-1, 9)], 4: [thread(1, 4), thread(-1, 4)] };
/** The turns of yarn seen on the ball. */
export const WOUND = ["M4 9c5-6 13-7 18-3", "M2.6 13c6-6 15-7 21-3", "M3.6 18c6-6 13-8 20-5", "M7 22c4-6 10-9 16-7", "M6 6c-1 6 2 13 8 17", "M11 3c-3 6 0 15 7 19", "M16 3c-2 5 1 12 6 15"];

/** Well, hurt (half or less) or in danger (a quarter or less). */
export const hpTone = (current: number, max: number) => (current * 4 <= max ? "text-madder" : current * 2 <= max ? "text-[var(--hurt)]" : "text-moss");

export function HpYarn({
  current,
  max,
  onSet,
  onPanel,
  short,
  className,
}: {
  current: number;
  max: number;
  /** Lets the thread be pulled out or wound in, to set the hit points. */
  onSet?: (hp: number) => void;
  /** On an area of colour: a strip of cloth goes under it, so that its own colours can be told apart. */
  onPanel?: boolean;
  /** Fewer turns, for narrow places. */
  short?: boolean;
  className?: string;
}) {
  /** Where the thread is being pulled to; the hit points change once it's let go. */
  const [pull, setPull] = useState<number>();
  const hp = pull ?? current;
  const turns = short ? 4 : 9;
  const [W, threads] = [widthOf(turns), THREADS[turns]];
  const share = max > 0 ? Math.max(0, Math.min(1, hp / max)) : 0;
  const settle = () => {
    if (pull !== undefined && pull !== current) onSet?.(pull);
    setPull(undefined);
  };
  const run = { strokeDasharray: `${share * 100} 200`, opacity: share ? 1 : 0 };
  const moving = pull === undefined && "transition-[stroke-dasharray] duration-500 ease-out";
  return (
    <span data-hp={hp} className={cx("relative block", hpTone(hp, max), onPanel && "rounded-md bg-surface px-2 py-1", className)}>
      <svg aria-hidden viewBox={`0 0 ${W} ${H}`} className="block w-full overflow-visible" fill="none" strokeLinecap="round">
        {threads.map((d) => (
          <path key={d} d={d} className="stroke-line-strong" strokeWidth="0.9" opacity="0.7" />
        ))}
        <path d={threads[0]} pathLength={100} style={run} className={cx(moving)} stroke="color-mix(in oklab, currentColor 62%, var(--surface))" strokeWidth="3.4" />
        <path d={threads[1]} pathLength={100} style={run} className={cx(moving)} stroke="currentColor" strokeWidth="3.4" />
        <g className="origin-[13px_13px] transition-transform duration-500 ease-out" style={{ transform: `rotate(${Math.round(share * 540)}deg)` }}>
          <circle cx="13" cy="13" r="12" fill="currentColor" />
          {WOUND.map((d) => (
            <path key={d} d={d} stroke="var(--surface)" strokeWidth="1" opacity="0.75" />
          ))}
        </g>
      </svg>
      {onSet && (
        <>
          <input
            type="range"
            min={0}
            max={max}
            value={hp}
            aria-label={t("Hit points")}
            title={t("Pull the thread to change the hit points")}
            onChange={(e) => setPull(Number(e.target.value))}
            onPointerUp={settle}
            onKeyUp={settle}
            onBlur={settle}
            // The finger was scrolling the page.
            onPointerCancel={() => setPull(undefined)}
            // The ball stays out of it: the thread starts beside it.
            style={{ left: `${(START / W) * 100}%` }}
            className="peer absolute inset-y-0 right-0 m-0 cursor-ew-resize touch-pan-y opacity-0"
          />
          <span aria-hidden className="pointer-events-none absolute -inset-1 hidden outline-2 outline-ring peer-focus-visible:block" />
          {pull !== undefined && (
            <span aria-hidden className="absolute -top-7 -translate-x-1/2 rounded-md bg-ink px-2 text-sm font-bold text-surface" style={{ left: `${((START + share * (W - START)) / W) * 100}%` }}>
              {pull}
            </span>
          )}
        </>
      )}
    </span>
  );
}
