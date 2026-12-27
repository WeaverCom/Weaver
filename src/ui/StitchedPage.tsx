/** A page of its own with little on it: a creature standing on "Weaver", and beside it what there is to do. */
import type { CSSProperties, ReactNode } from "react";
import { useMedia } from "@/hooks/use-media";
import type { CreatureName } from "./charts";
import { Creature, SewnTitle } from "./Creature";
import { cx } from "./kit";

/** `dye`: the thread, as a CSS colour; unset, the colour of the text around it. */
export function StitchedPage({ creature, dye, children }: { creature: CreatureName; dye?: string; children: ReactNode }) {
  const wide = useMedia("(min-width: 48rem)");
  const thread = { style: { color: dye } as CSSProperties, className: "transition-colors duration-200" };
  if (!wide)
    return (
      <div className="flex w-full flex-col px-4 pb-6">
        <div {...thread}>
          <Creature name={creature} dye={dye} className="aspect-[3/2] w-full" />
          <SewnTitle coarse dye={dye} className="-mt-1 mb-6 aspect-[99/18] w-full" />
        </div>
        {children}
      </div>
    );
  return (
    // The title is as wide as the window, unless that would leave too little height for the rest.
    <div className="mx-auto flex min-h-full w-full max-w-[185vh] flex-1 flex-col px-6 pb-7">
      <div className="flex flex-1 gap-6">
        <div className="flex w-[min(48%,37rem)] shrink-0 flex-col items-start pt-8 pb-2 lg:pt-11 [@media(max-height:46rem)]:pt-3">{children}</div>
        {/* Its feet stand on the small letters, lower than the top of the W. */}
        <div {...thread} className={cx(thread.className, "relative -mb-[4.6%] min-w-0 flex-1")}>
          <Creature name={creature} foot dye={dye} className="absolute inset-0 size-full" />
        </div>
      </div>
      <div {...thread}>
        <SewnTitle dye={dye} className="aspect-[165/31] w-full" />
      </div>
    </div>
  );
}
