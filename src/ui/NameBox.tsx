import { useEffect, useRef } from "react";
import { cx } from "./kit";

/** A character's or campaign's name, large, to read and to change: it wraps instead of running out of its place. */
export function NameBox({ label, name, onName, className }: { label: string; name: string; onName: (name: string) => void; className?: string }) {
  const box = useRef<HTMLTextAreaElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another name, or another size, may need more lines or fewer
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      // Not "0": Chrome then may give the old number of lines after the box got wider.
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    const size = new ResizeObserver(fit);
    if (el.parentElement) size.observe(el.parentElement);
    void document.fonts?.ready.then(fit);
    return () => size.disconnect();
  }, [name, className]);
  return (
    <textarea
      ref={box}
      rows={1}
      aria-label={label}
      value={name}
      onChange={(e) => onName(e.target.value.replace(/\n/g, " "))}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className={cx(
        "-ml-0.5 block w-full min-w-0 flex-1 resize-none overflow-hidden bg-transparent px-0.5 font-serif font-bold text-current outline-none hover:underline hover:decoration-dotted hover:decoration-1 hover:underline-offset-4 focus:underline focus:decoration-1 focus:underline-offset-4",
        className,
        // After the size, which would bring its own line height.
        "leading-[1.08]",
      )}
    />
  );
}
