/**
 * Hit points, counted in stitches: one for each, or one for every few when there are many. Pressing one sets the hit
 * points to it, as a shortcut for pointers; the number box beside it does the same for everyone.
 */
import { t } from "@/i18n";
import { cx } from "./kit";

/** The most stitches a row of hit points is drawn with. */
const MOST = 60;

export function HpStitches({ current, max, onSet, className }: { current: number; max: number; onSet?: (hp: number) => void; className?: string }) {
  const each = [1, 2, 5, 10, 20, 50].find((n) => max / n <= MOST) ?? Math.ceil(max / MOST);
  const count = Math.ceil(max / each);
  const sewn = Math.ceil(current / each);
  const size = count <= 24 ? "1.15rem" : count <= 40 ? "1rem" : "0.8rem";
  return (
    <div aria-hidden className={cx("flex flex-wrap text-madder", className)}>
      {Array.from({ length: count }, (_, i) => {
        const hp = Math.min(max, (i + 1) * each);
        const on = i < sewn;
        // They come undone from the end, and are sewn from where they were.
        const delay = `${Math.min(12, Math.abs(i - sewn)) * 22}ms`;
        return (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: a stitch is its place in the row
            key={i}
            type="button"
            tabIndex={-1}
            disabled={!onSet}
            title={onSet && t("{n} hit points", { n: hp })}
            // Pressing the last one sewn undoes it.
            onClick={() => onSet?.(hp === current ? hp - each : hp)}
            style={{ width: size, height: size }}
            className="cursor-pointer disabled:cursor-default"
          >
            <svg aria-hidden viewBox="0 0 10 10" className="block size-full overflow-visible">
              <circle cx="5" cy="5" r="0.9" className="fill-line-strong" />
              <path
                d="M2.3 2.3l5.4 5.4M7.7 2.3l-5.4 5.4"
                stroke="currentColor"
                strokeWidth="2.8"
                strokeLinecap="square"
                className="origin-center transition-[scale,rotate,opacity] duration-300"
                style={{ transitionDelay: delay, scale: on ? "1" : "0.1", rotate: on ? "0deg" : "90deg", opacity: on ? 1 : 0 }}
              />
            </svg>
          </button>
        );
      })}
    </div>
  );
}
