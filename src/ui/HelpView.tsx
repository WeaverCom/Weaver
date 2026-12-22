/** Help page: plain-language answers for players and GMs, in the interface language (guide/en|pt|es.ts). */
import { useState } from "react";
import { Blocks, useGuide } from "./guide/Blocks";
import { cx, SelectBox } from "./kit";
import { t } from "@/i18n";

export function HelpView() {
  const sections = useGuide().help;
  const [open, setOpen] = useState(sections[0]?.id);
  const current = sections.find((s) => s.id === open) ?? sections[0];
  return (
    <div className="flex flex-col gap-5 md:h-full md:min-h-0">
      <header className="selvedge">
        <h2 className="font-serif text-3xl leading-tight font-bold tracking-tight md:text-4xl">{t("Help")}</h2>
        <p className="max-w-[68ch] text-ink-soft max-md:hidden">{t("Short answers to the usual questions. Pick a topic.")}</p>
      </header>
      {/* Below the title, only this part scrolls; the page itself stays put. */}
      <div className="relative flex flex-col gap-5 md:-mx-1 md:min-h-0 md:flex-1 md:overflow-y-auto md:px-1 md:pb-4">
        <div className="grid gap-5 lg:grid-cols-[15rem_1fr]">
          {/* Phones: the topics in a dropdown instead of a list above the answer. */}
          {current && <SelectBox className="md:hidden" aria-label={t("Help topics")} value={current.id} onValueChange={setOpen} options={sections.map((s) => ({ value: s.id, label: s.title }))} />}
          <nav aria-label={t("Help topics")} className="flex flex-wrap gap-1 max-md:hidden lg:flex-col">
            {sections.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-current={s.id === current?.id ? "true" : undefined}
                onClick={() => setOpen(s.id)}
                // Same as the Build steps: the topic you're on is washed in indigo, with a gold thread at its edge.
                className={cx(
                  "rounded-lg border-l-[3px] px-3 py-2 text-left font-medium transition-colors",
                  s.id === current?.id ? "border-gold-fill bg-indigo-wash text-indigo" : "border-transparent hover:bg-sunken/70",
                )}
              >
                {s.title}
              </button>
            ))}
          </nav>
          {current && (
            <article className="min-w-0 stitched rounded-xl border border-line bg-surface p-5 shadow-xs max-md:p-4">
              <h3 className="mb-3 font-serif text-2xl font-bold max-md:sr-only">{current.title}</h3>
              <Blocks blocks={current.body} />
            </article>
          )}
        </div>
      </div>
    </div>
  );
}
