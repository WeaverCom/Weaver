/** Settings > Language: the interface language. Rules text from packs keeps the language it was written in. */
import { Check } from "lucide-react";
import { LOCALES, setLocale, t, useLocale, type Locale } from "@/i18n";
import { cx } from "./kit";

/** A table call in each language, shown on its card (always in that language). */
const CALL: Record<Locale, string> = {
  en: "Roll for initiative!",
  pt: "Lancem a iniciativa!",
  es: "¡Tirad iniciativa!",
};

export function LanguageSettings() {
  const locale = useLocale();
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 shadow-xs">
      <div>
        <h3 className="font-serif text-2xl font-bold">{t("Language")}</h3>
        <p className="mt-1 text-ink-soft">{t("The language of menus, buttons and help. Rules text from your packs stays in the language it was written in.")}</p>
      </div>
      <div role="radiogroup" aria-label={t("Language")} className="grid gap-3 sm:grid-cols-3">
        {LOCALES.map((l) => {
          const on = l.id === locale;
          return (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={on}
              lang={l.id}
              onClick={() => setLocale(l.id)}
              className={cx(
                "relative flex flex-col items-start gap-1 rounded-xl border bg-card px-4 py-3 text-left transition-[border-color,transform] hover:-translate-y-0.5 hover:border-indigo/60 motion-reduce:hover:translate-y-0",
                on ? "border-indigo shadow-[0_0_0_1px_var(--indigo)]" : "border-line",
              )}
            >
              {on && (
                <span aria-hidden className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-indigo text-on-indigo shadow-sm">
                  <Check className="size-3.5" strokeWidth={3} />
                </span>
              )}
              <span className="font-serif text-xl font-bold">{l.name}</span>
              <span className="text-sm text-ink-soft italic">{CALL[l.id]}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
