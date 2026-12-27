/**
 * What gives a campaign and a fighter a face: their dye, their creature, their hit points in stitches, and the panel of
 * whoever's turn it is in a fight.
 */
import type { CSSProperties, ReactNode } from "react";
import { Hourglass } from "lucide-react";
import type { Campaign, Combatant } from "../core/campaign";
import type { Character } from "../core/character";
import { accentProps } from "../core/layout";
import type { ContentRegistry } from "../core/registry";
import { t } from "@/i18n";
import type { CreatureName } from "./charts";
import { useWide } from "@/hooks/use-media";
import { Creature, creatureOf } from "./Creature";
import { PageTitle } from "./Embroidery";
import { FestiveScene } from "./festive/FestiveScene";
import { Button, cx, ON_PANEL } from "./kit";
import { dyeOf, dyeFor } from "./Sigil";

/** Attributes that make an element (a `panel`, or anything `sewn`) take someone's colour. */
export interface Look {
  "data-accent"?: string;
  style?: CSSProperties;
}
const dyed = (dye: string, ink = "var(--on-dye)"): Look => ({ style: { "--banner": dye, "--on-banner": ink } as CSSProperties });

export const characterLook = (c: Character, registry: ContentRegistry): Look => (c.accent ? (accentProps(c.accent) as Look) : dyed(dyeOf(c, registry)));
export const campaignLook = (c: Pick<Campaign, "id">): Look => dyed(dyeFor(c.id));

/** Party members keep their own colour and creature; foes are black, and those of a kind share a creature. */
export function fighterLook(x: Combatant, member: Character | undefined, registry: ContentRegistry): { look: Look; creature: CreatureName } {
  if (member) return { look: characterLook(member, registry), creature: creatureOf(member) };
  return { look: dyed("var(--foe)", "var(--on-foe)"), creature: creatureOf({ id: x.creatureRef ?? x.name.replace(/\s+\d+$/, "") }) };
}

/** The size of a name or title on a band. */
export const BAND_TITLE = "text-[1.75rem] md:text-[2.1rem]";

/** The colour and creature of each page that isn't someone's. */
const PAGES = {
  characters: { look: dyed("var(--dye-2)"), creature: "griffin" },
  campaigns: { look: dyed("var(--dye-1)"), creature: "dragon" },
  compendium: { look: dyed("var(--dye-5)"), creature: "lion" },
  packs: { look: dyed("var(--dye-4)"), creature: "bird" },
  workshop: { look: dyed("var(--dye-3)"), creature: "eagle" },
  settings: { look: dyed("var(--dye-6)"), creature: "griffin" },
  help: { look: dyed("var(--dye-2)"), creature: "dragon" },
} satisfies Record<string, { look: Look; creature: CreatureName }>;
export type PageName = keyof typeof PAGES;
export const pageLook = (page: PageName) => PAGES[page];

/**
 * The top of a page. Where the window has no room for a panel at the side, it is a band in the page's colour with its
 * creature, like a character's or a campaign's. `children`: the page's buttons, told whether they stand on the band.
 */
export function PageHeader({ page, title, children }: { page: PageName; title: string; children?: (band: boolean) => ReactNode }) {
  const band = !useWide();
  const { look, creature } = PAGES[page];
  if (!band)
    return (
      <header className="selvedge flex flex-wrap items-center justify-between gap-3">
        <PageTitle>{title}</PageTitle>
        {children?.(false)}
      </header>
    );
  return (
    <header {...look} className="panel relative isolate -mx-4 -mt-4 flex shrink-0 items-center gap-3 px-4 py-3 md:-mx-6 md:-mt-6 md:px-6">
      <FestiveScene on="cloth" className="absolute inset-0 -z-10" />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-3">
        <PageTitle className={BAND_TITLE}>{title}</PageTitle>
        {children?.(true)}
      </div>
      <Creature name={creature} className="size-24 shrink-0" />
    </header>
  );
}

/** The most stitches a line of hit points is drawn with. */
const MOST = 20;

/** Hit points in one line of stitches (each `--stitch` wide), to see at a glance; the numbers stand beside it. */
export function HpLine({ current, max, className, onPanel }: { current: number; max: number; className?: string /** In the ink of the panel it stands on. */; onPanel?: boolean }) {
  const count = Math.max(1, Math.min(MOST, max));
  const sewn = max > 0 ? Math.min(count, Math.ceil((current / max) * count)) : 0;
  return (
    <svg aria-hidden viewBox={`0 0 ${count * 10} 10`} style={{ width: `calc(${count} * var(--stitch))` }} className={cx(!onPanel && "sewn", "block h-(--stitch) shrink-0 overflow-visible", className)}>
      {Array.from({ length: count }, (_, i) => (
        <g key={i} transform={`translate(${i * 10} 0)`}>
          <circle cx="5" cy="5" r="0.9" className={onPanel ? "fill-current opacity-60" : "fill-line-strong"} />
          <path d="M2.3 2.3l5.4 5.4M7.7 2.3l-5.4 5.4" stroke="currentColor" strokeWidth="2.8" strokeLinecap="square" className="transition-opacity duration-300" opacity={i < sewn ? 1 : 0} />
        </g>
      ))}
    </svg>
  );
}

/** A solid button on a panel, in the panel's colours turned around. */
export const SOLID_ON_PANEL = "border-transparent bg-(--on-banner) text-(--banner) hover:border-transparent hover:bg-(--on-banner) hover:text-(--banner) hover:opacity-90";

/** Whose turn it is: a whole area in their colour beside the list, or a band above it where there's no room. */
export function TurnPanel({
  name,
  look,
  creature,
  about,
  hp,
  waiting,
  round,
  wide,
  onNext,
  onEnd,
}: {
  name: string;
  look: Look;
  creature: CreatureName;
  about?: ReactNode;
  hp?: { current: number; max?: number };
  /** Its player still has to answer for its hit points. */
  waiting?: boolean;
  round: number;
  wide: boolean;
  onNext: () => void;
  onEnd: () => void;
}) {
  const next = (
    <Button size={wide ? "lg" : "md"} className={cx("font-bold", SOLID_ON_PANEL, wide && "h-13 px-7 text-lg")} onClick={onNext}>
      {t("Next turn")}
    </Button>
  );
  const end = (
    <Button size={wide ? "md" : "sm"} className={ON_PANEL} onClick={onEnd}>
      {t("End the fight")}
    </Button>
  );
  const pending = waiting && <Hourglass role="img" aria-label={t("waiting for the player")} className="size-5" />;
  if (!wide)
    return (
      <section {...look} aria-label={t("Whose turn it is")} className="panel relative isolate flex items-center gap-3 px-4 py-3 md:px-6">
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 font-serif text-2xl leading-tight font-bold [overflow-wrap:anywhere]">{name}</p>
          <p className="flex flex-wrap items-center gap-x-2 text-sm">
            {t("Round {n}", { n: round })}
            {hp && <span>{t("{hp} of {max} hit points", { hp: hp.current, max: hp.max ?? hp.current })}</span>}
            {pending}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {next}
            {end}
          </div>
        </div>
        <Creature key={name} name={creature} className="size-24 shrink-0" />
      </section>
    );
  return (
    <section {...look} aria-label={t("Whose turn it is")} className="panel relative isolate flex h-full flex-col overflow-y-auto px-7 pt-5 pb-7 [scrollbar-width:none]">
      <FestiveScene on="cloth" className="absolute inset-0 -z-10" />
      <div className="flex items-center justify-between gap-3">
        <p className="font-serif text-2xl font-bold">{t("Round {n}", { n: round })}</p>
        {end}
      </div>
      {/* Another fighter: their creature is sewn anew. */}
      <Creature key={name} name={creature} className="mt-4 min-h-32 w-full flex-1" />
      <p className="mt-6 font-serif text-[2.6rem] leading-[1.05] font-bold [overflow-wrap:anywhere] xl:text-5xl">{name}</p>
      {about && <p className="mt-1.5 text-lg">{about}</p>}
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        {hp ? (
          <p className="flex items-baseline gap-2">
            <span className="font-serif text-7xl leading-none font-bold xl:text-[5.5rem]">{hp.current}</span>
            <span className="text-lg">{t("of {max}", { max: hp.max ?? hp.current })}</span>
            {pending}
          </p>
        ) : (
          <span />
        )}
        {next}
      </div>
    </section>
  );
}

/** Who is in a campaign: with its creature beside the overview (`wide`), or as rows in the page, under the campaign's band. */
export function PartyPanel({
  campaign: c,
  people,
  wide,
  registry,
  onOpen,
  children,
}: {
  campaign: Campaign;
  people: { character: Character; hp?: { current: number; max: number } }[];
  wide: boolean;
  registry: ContentRegistry;
  onOpen: (id: string) => void;
  children?: ReactNode;
}) {
  const label = c.role === "dm" ? t("Party") : t("Your characters");
  const row = "group/person flex w-full items-baseline justify-between gap-3 text-left";
  const name = "min-w-0 font-serif leading-tight font-bold underline-offset-4 [overflow-wrap:anywhere] group-hover/person:underline";
  if (!wide)
    return people.length > 0 || children ? (
      <section aria-label={label} className="flex flex-col">
        <ul className="flex flex-col divide-y divide-line">
          {people.map(({ character: x, hp }) => (
            <li key={x.id} {...characterLook(x, registry)}>
              <button type="button" onClick={() => onOpen(x.id)} className={cx(row, "min-h-12 items-center py-2")}>
                <span className={cx(name, "text-xl")}>{x.name}</span>
                {hp && (
                  <span className="flex shrink-0 flex-col items-end gap-1 [--stitch:0.4rem]" title={t("Hit points")}>
                    <span>
                      <b>{hp.current}</b> / {hp.max}
                    </span>
                    <HpLine {...hp} />
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
        {children}
      </section>
    ) : null;
  return (
    <section {...campaignLook(c)} aria-label={label} className="panel relative isolate flex h-full flex-col overflow-y-auto px-7 pt-6 pb-7 [scrollbar-width:none]">
      <FestiveScene on="cloth" className="absolute inset-0 -z-10" />
      <Creature name={creatureOf(c)} className="min-h-40 w-full flex-1" />
      <div className="mt-6 min-w-0">
        <ul className="flex flex-col">
          {people.map(({ character: x, hp }) => (
            <li key={x.id}>
              <button type="button" onClick={() => onOpen(x.id)} className={cx(row, "py-1")}>
                <span className={cx(name, "text-2xl xl:text-[1.75rem]")}>{x.name}</span>
                {hp && (
                  <span className="shrink-0" title={t("Hit points")}>
                    {hp.current} / {hp.max}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
        {children}
      </div>
    </section>
  );
}
