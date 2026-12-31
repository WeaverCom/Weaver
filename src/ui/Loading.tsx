/** Before there's something to show: waiting, as yarn that runs out of its ball, and the page for when Weaver can't start. */
import { RefreshCw } from "lucide-react";
import { t } from "@/i18n";
import { SewnTitle } from "./Creature";
import { THREADS, widthOf, WOUND } from "./HpYarn";
import { Button, cx } from "./kit";
import { StitchedPage } from "./StitchedPage";

/** The yarn of the hit points (HpYarn.tsx), running out and winding back in. `behind`: the colour it lies on. */
export function Yarn({ short, behind = "var(--ground)", className }: { short?: boolean; behind?: string; className?: string }) {
  const turns = short ? 4 : 9;
  const [under, over] = THREADS[turns];
  return (
    <svg aria-hidden viewBox={`0 0 ${widthOf(turns)} 26`} className={cx("block overflow-visible", className)} fill="none" strokeLinecap="round" strokeWidth="3.4">
      <path d={under} pathLength={100} className="yarn-run" stroke={`color-mix(in oklab, currentColor 62%, ${behind})`} />
      <path d={over} pathLength={100} className="yarn-run" stroke="currentColor" />
      <g className="yarn-roll">
        <circle cx="13" cy="13" r="12" fill="currentColor" />
        {WOUND.map((d) => (
          <path key={d} d={d} stroke={behind} strokeWidth="1" opacity="0.75" />
        ))}
      </g>
    </svg>
  );
}

/** While characters and packs are read: the title sews itself, as on the first page. */
export function LoadingPage() {
  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <div role="status" className="late flex w-full max-w-2xl flex-col items-center text-indigo">
        <SewnTitle coarse className="aspect-[99/18] w-full" />
        <Yarn className="mt-8 w-3/5" />
        <p className="mt-6 text-center font-serif text-xl text-ink-soft">{t("Loading your characters and packs…")}</p>
      </div>
    </main>
  );
}

export function CouldNotStart({ error }: { error: string }) {
  return (
    <main className="flex min-h-dvh flex-col max-md:pt-6">
      <StitchedPage creature="lion" dye="var(--madder)">
        <h1 className="mb-4 font-serif text-3xl leading-tight font-bold md:text-[2.5rem]">{t("Weaver could not start")}</h1>
        <p className="font-serif text-lg md:text-xl">{t("Reload the window. If this keeps happening, your browser storage may be full or blocked.")}</p>
        <p role="alert" className="mt-3 text-ink-soft [overflow-wrap:anywhere]">
          {error}
        </p>
        <Button variant="primary" size="lg" className="mt-6 h-13 px-7 text-lg max-md:h-13 max-md:w-full" onClick={() => location.reload()}>
          <RefreshCw /> {t("Reload")}
        </Button>
      </StitchedPage>
    </main>
  );
}
