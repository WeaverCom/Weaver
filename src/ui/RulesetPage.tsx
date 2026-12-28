/** The first step of a new character: the rules they're made with, each a whole area of colour to press. */
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { matchesRuleset, type RulesetDef, usedFirst } from "../core/rulesets";
import { t } from "@/i18n";
import type { CreatureName } from "./charts";
import { Creature } from "./Creature";
import { PageTitle } from "./Embroidery";
import { FestiveScene } from "./festive/FestiveScene";
import { cx, inputClass } from "./kit";
import { dyed } from "./panels";

/** By place in the list, so that no two beside each other look alike. */
const LOOKS: [string, CreatureName][] = [
  ["var(--dye-4)", "lion"],
  ["var(--dye-6)", "eagle"],
  ["var(--dye-5)", "bird"],
  ["var(--dye-1)", "griffin"],
  ["var(--dye-3)", "dragon"],
  ["var(--dye-2)", "eagle"],
];

/** Up to this many share the window, each a large area; more are rows of small ones, and can be searched. */
const LARGE = 4;

interface Props {
  rulesets: RulesetDef[];
  /** Rulesets the player's characters use, latest first: among many, these come first. */
  used: string[];
  onPick: (id: string) => void;
  onBack: () => void;
}

export function RulesetPage({ rulesets, used, onPick, onBack }: Props) {
  const page = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  /** A second press while the character is being made doesn't make another. */
  const picked = useRef(false);
  const large = rulesets.length <= LARGE;
  // The button that led here is gone: the keyboard goes on from the search, or the first choice. A search on a touch screen would open its keyboard over the list.
  useEffect(() => {
    // From the top, wherever the page before was scrolled to.
    window.scrollTo(0, 0);
    page.current?.closest("main")?.scrollTo(0, 0);
    const search = window.matchMedia("(pointer: fine)").matches && page.current?.querySelector("input");
    (search || page.current?.querySelector<HTMLElement>("li button"))?.focus({ preventScroll: true });
  }, []);
  /** Each with a look of its own, kept while searching. */
  const all = useMemo(() => (large ? rulesets : usedFirst(rulesets, used)).map((r, n) => ({ r, look: LOOKS[n % LOOKS.length] })), [rulesets, used, large]);
  const found = all.filter(({ r }) => matchesRuleset({ name: t(r.name), about: r.about && t(r.about) }, query));
  const pick = (id: string) => {
    if (picked.current) return;
    picked.current = true;
    onPick(id);
  };
  return (
    <div ref={page} className={cx("flex flex-col md:h-full md:min-h-0", large && "max-md:min-h-[calc(100dvh-3.25rem)]")}>
      <header className="flex shrink-0 flex-wrap items-end justify-between gap-x-6 gap-y-3 px-4 pt-3 pb-4 md:px-6">
        <div className="flex flex-col items-start gap-1">
          <button type="button" onClick={onBack} className="flex items-center gap-1 py-1 text-sm text-ink-soft underline-offset-4 hover:text-ink hover:underline">
            <ChevronLeft aria-hidden className="size-4 shrink-0" /> {t("Back")}
          </button>
          <PageTitle>{t("Choose the rules")}</PageTitle>
        </div>
        {!large && (
          <input
            type="search"
            aria-label={t("Search the rules")}
            placeholder={t("Search {n} options…", { n: rulesets.length })}
            className={cx(inputClass, "md:w-80")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
      </header>
      {found.length === 0 && (
        <p role="status" className="px-4 md:px-6">
          {t("Nothing matches “{query}”.", { query })}
        </p>
      )}
      <ul
        aria-label={t("Choose the rules")}
        className={
          large
            ? "grid flex-1 max-md:auto-rows-fr md:min-h-0 md:auto-cols-fr md:grid-flow-col"
            : "grid content-start gap-3 px-4 pb-4 md:min-h-0 md:flex-1 md:grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] md:overflow-y-auto md:px-6 md:pb-5"
        }
      >
        {found.map(({ r, look: [dye, creature] }) => (
          <li key={r.id} className={cx("min-w-0", large && "md:min-h-0")}>
            <button
              type="button"
              {...dyed(dye)}
              onClick={() => pick(r.id)}
              className={cx(
                "panel group/rules relative isolate flex size-full items-center gap-4 px-4 text-left",
                large ? "py-5 -outline-offset-6 md:flex-col md:items-start md:gap-0 md:overflow-y-auto md:px-8 md:py-7" : "min-h-28 py-3 -outline-offset-4",
              )}
            >
              {large && <FestiveScene on="cloth" className="absolute inset-0 -z-10" />}
              <Creature name={creature} className={cx("shrink-0", large ? "size-[min(8rem,34vw)] max-md:order-last md:mb-5 md:h-auto md:min-h-32 md:w-full md:flex-1" : "order-last size-20")} />
              <span className={cx("min-w-0 flex-1", large && "md:w-full md:flex-none")}>
                <span
                  className={cx(
                    "font-serif leading-tight font-bold underline-offset-4 [overflow-wrap:anywhere] group-hover/rules:underline",
                    large ? cx("block text-2xl text-balance", rulesets.length > 3 ? "md:text-2xl xl:text-4xl" : "md:text-3xl xl:text-4xl") : "line-clamp-2 text-xl",
                  )}
                >
                  {t(r.name)}
                </span>
                {/* On a computer every name stands at one height, whatever there is to say below it. */}
                {(r.about || large) && (
                  <span
                    className={cx(
                      "mt-1.5 max-w-[44ch] leading-snug",
                      !large ? "line-clamp-2 text-sm" : rulesets.length > 2 ? "line-clamp-4 md:line-clamp-6 md:min-h-[3lh] lg:line-clamp-3 xl:text-lg" : "line-clamp-4 md:min-h-[2lh] md:text-lg",
                      !r.about && "max-md:hidden",
                    )}
                  >
                    {r.about && t(r.about)}
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
