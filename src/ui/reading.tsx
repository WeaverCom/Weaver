/**
 * How Weaver shows what is there to be read, the same on every page (docs/READING.md): tables that still read on a
 * phone, and the parts not everyone needs, folded under their title.
 */
import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useBeside } from "@/hooks/use-media";
import { cn } from "@/lib/utils";

/** Longer than this, a cell is a sentence and needs a line of its own on a phone. */
const SENTENCE = 24;

/**
 * A table of words. On phones, when more than one column holds sentences, its rows stand one under the other; or, when
 * it compares things, each of them whole before the next. Tables of numbers stay tables, and scroll by themselves.
 */
export function TextTable({ head, rows, cell = (text) => text }: { head: string[]; rows: string[][]; cell?: (text: string, key: string) => ReactNode }) {
  const beside = useBeside();
  const wordy = head.filter((_, k) => rows.some((r) => (r[k] ?? "").length > SENTENCE)).length;
  if (!beside && wordy > 1) {
    const compares = head.length > 2;
    const parts = compares
      ? head.slice(1).map((name, k) => ({ name, lines: rows.map((r) => ({ about: r[0], text: r[k + 1] ?? "" })) }))
      : rows.map(([name, text]) => ({ name, lines: [{ about: "", text: text ?? "" }] }));
    return (
      <dl className="flex flex-col divide-y divide-line border-t border-line">
        {parts.map(({ name, lines }, i) => (
          <div key={i} className="py-3">
            <dt className={cn("font-semibold", compares && "text-lg")}>{cell(name, `${i}`)}</dt>
            {lines.map(({ about, text }, k) => (
              <dd key={k} className={compares ? "mt-2" : "mt-1"}>
                {about && <span className="block text-sm text-ink-soft">{cell(about, `${i}a${k}`)}</span>}
                {cell(text, `${i}t${k}`)}
              </dd>
            ))}
          </div>
        ))}
      </dl>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="min-w-[50%] border-collapse font-sans text-[0.95rem]">
        <thead>
          <tr>
            {head.map((h, k) => (
              <th key={k} className="border-b border-ink/30 py-1.5 pr-4 text-left text-sm font-semibold last:pr-0">
                {cell(h, `h${k}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line align-top">
              {head.map((_, k) => (
                <td key={k} className={cn("py-1.5 pr-4 last:pr-0", k === 0 && head.length > 2 && "font-medium")}>
                  {cell(r[k] ?? "", `${i}c${k}`)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Something not everyone needs: its title in a full-width row, and the rest when it's opened. Several make a list. */
export function Fold({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <details className="group border-t border-line last:border-b [details+&]:-mt-3">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 py-2 font-semibold marker:content-none hover:underline hover:underline-offset-4 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">{title}</span>
        <ChevronDown aria-hidden className="size-5 shrink-0 text-ink-soft transition-transform group-open:rotate-180" />
      </summary>
      <div className="pb-4">{children}</div>
    </details>
  );
}
