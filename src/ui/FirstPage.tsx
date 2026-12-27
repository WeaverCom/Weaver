/** What someone sees before they have made anything: what Weaver holds, each a way in, and where to start. */
import { Fragment, useState, type CSSProperties, type ReactNode } from "react";
import { msg, t } from "@/i18n";
import type { CampaignTarget } from "./CampaignsView";
import { Button } from "./kit";
import { StitchedPage } from "./StitchedPage";

/** A place in the sample campaign, or the Workshop's new ruleset. */
export type Place = Pick<CampaignTarget, "section" | "page"> | "ruleset";

/** What sets Weaver apart, in few words, and where each is seen at work. */
const HOLDS: [string, Place][] = [
  [msg("Heroes"), { section: "party" }],
  [msg("villains who scheme between sessions"), { section: "calendar", page: "living" }],
  [msg("rumours, some of them lies"), { section: "handouts", page: "rumours" }],
  [msg("foes with tactics"), { section: "combat", page: "tactics" }],
  [msg("secrets for one player's eyes"), { section: "world" }],
  [msg("game systems of your own"), "ruleset"],
];

export function FirstPage({ onNew, others, onLook, children }: { onNew: () => void; others: [string, () => void][]; onLook: (place: Place) => void; children?: ReactNode }) {
  /** The one pointed at: the stitches take its colour. */
  const [at, setAt] = useState<number>();
  const dye = (n: number) => `var(--dye-${n + 1})`;
  return (
    <StitchedPage creature="bird" dye={at === undefined ? "var(--indigo)" : dye(at)}>
      <h2 className="mb-3 font-serif text-2xl leading-tight font-bold text-balance text-ink lg:text-[2.5rem] md:text-3xl [@media(max-height:46rem)]:md:text-3xl">
        {t("The whole table, one thread.")}
      </h2>
      <p className="mb-6 font-serif text-lg leading-normal text-ink md:text-xl lg:text-2xl [@media(max-height:46rem)]:md:mb-4 [@media(max-height:46rem)]:md:text-xl">
        {HOLDS.map(([words, place], n) => (
          <Fragment key={words}>
            {/* biome-ignore lint/a11y/useValidAnchor: it goes to another page, and only a link breaks across lines like the words around it */}
            <a
              href="#look"
              style={{ "--to": dye(n) } as CSSProperties}
              className="underline decoration-ink-soft decoration-dotted decoration-1 underline-offset-[5px] hover:decoration-(--to) hover:decoration-solid hover:decoration-2 focus-visible:decoration-(--to) focus-visible:decoration-solid focus-visible:decoration-2"
              onPointerEnter={() => setAt(n)}
              onPointerLeave={() => setAt(undefined)}
              onFocus={() => setAt(n)}
              onBlur={() => setAt(undefined)}
              onClick={(e) => {
                e.preventDefault();
                onLook(place);
              }}
            >
              {t(words)}
            </a>
            {/* A joiner keeps the semicolon on its word's line. */}
            {"⁠; "}
          </Fragment>
        ))}
        {t("no account.").replaceAll(" ", "\u00a0")}
      </p>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 max-md:w-full">
        <Button variant="primary" size="lg" className="h-13 px-7 text-lg max-md:h-13 max-md:w-full" onClick={onNew}>
          {t("New character")}
        </Button>
        <ul aria-label={t("Other ways to start")} className="flex flex-wrap gap-x-6">
          {others.map(([label, go]) => (
            <li key={label}>
              <button type="button" onClick={go} className="py-2 text-left text-lg font-bold text-ink underline-offset-4 hover:underline">
                {label}
              </button>
            </li>
          ))}
        </ul>
      </div>
      {children && <div className="mt-4">{children}</div>}
    </StitchedPage>
  );
}
