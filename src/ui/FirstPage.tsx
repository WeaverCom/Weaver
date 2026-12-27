/** What someone sees before they have made anything: a creature standing on "Weaver", and where to start. */
import type { ReactNode } from "react";
import { t } from "@/i18n";
import { useMedia } from "@/hooks/use-media";
import { Creature, SewnTitle } from "./Creature";
import { Button } from "./kit";

export function FirstPage({ onNew, others, children }: { onNew: () => void; others: [string, () => void][]; children?: ReactNode }) {
  const wide = useMedia("(min-width: 48rem)");
  const start = (
    <div className="flex flex-col items-start">
      <h2 className="mb-7 max-w-[13ch] [@media(max-height:46rem)]:mb-4 font-serif text-3xl leading-tight font-bold max-md:sr-only lg:text-[2.1rem]">{t("Make a character, one choice at a time.")}</h2>
      <Button variant="primary" size="lg" className="h-13 px-7 text-lg max-md:w-full" onClick={onNew}>
        {t("New character")}
      </Button>
      <ul aria-label={t("Other ways to start")} className="mt-3 flex flex-col">
        {others.map(([label, go]) => (
          <li key={label}>
            <button type="button" onClick={go} className="py-2 text-left text-lg font-bold underline-offset-4 hover:underline">
              {label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
  if (!wide)
    return (
      <div className="flex flex-col px-4 pb-6 text-ink">
        <Creature name="bird" className="aspect-[3/2] w-full text-indigo" />
        <SewnTitle coarse className="-mt-1 mb-7 aspect-[99/18] w-full text-indigo" />
        {start}
        {children && <div className="mt-4">{children}</div>}
      </div>
    );
  return (
    // The title is as wide as the window, unless that would leave too little height for the rest.
    <div className="mx-auto flex min-h-full w-full max-w-[185vh] flex-col px-6 pb-7">
      <div className="flex flex-1 gap-6">
        <div className="shrink-0 pt-8 pb-2 lg:pt-12 [@media(max-height:46rem)]:pt-3">
          {start}
          {children}
        </div>
        {/* Its feet stand on the small letters, lower than the top of the W. */}
        <div className="relative -mb-[4.6%] min-w-0 flex-1">
          <Creature name="bird" foot className="absolute inset-0 size-full text-indigo" />
        </div>
      </div>
      <SewnTitle className="aspect-[165/31] w-full text-indigo" />
    </div>
  );
}
