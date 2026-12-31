/** Help page: plain-language answers for players and GMs, in the interface language (guide/en|pt|es.ts). */
import { useState } from "react";
import { CalendarDays, CircleQuestionMark, Compass, Dices, Globe, Hammer, LifeBuoy, Link, type LucideIcon, MonitorSmartphone, Shield, Spool, Swords } from "lucide-react";
import { Blocks, useGuide } from "./guide/Blocks";
import { useBeside } from "@/hooks/use-media";
import { t } from "@/i18n";
import { cx } from "./kit";
import { SidePage } from "./panels";

/** The topics by what they're about (playing together; the world and its rules; Weaver itself), and their pictures. */
const TOPICS: Record<string, LucideIcon>[] = [
  { start: Compass, campaigns: Swords, connect: Link, calendar: CalendarDays },
  { world: Globe, solo: Dices, vow: Spool, rules: Hammer },
  { devices: MonitorSmartphone, problems: LifeBuoy, privacy: Shield },
];

export function HelpView() {
  const sections = useGuide().help;
  const beside = useBeside();
  const [open, setOpen] = useState(sections[0]?.id);
  const current = sections.find((s) => s.id === open) ?? sections[0];
  // A topic without a picture yet still shows, at the end.
  const groupOf = (id: string) => {
    const g = TOPICS.findIndex((topics) => id in topics);
    return g < 0 ? TOPICS.length - 1 : g;
  };
  const groups = TOPICS.map((topics, g) => sections.filter((s) => groupOf(s.id) === g).map((s) => ({ id: s.id, label: s.title, icon: topics[s.id] ?? CircleQuestionMark }))).filter(
    (g) => g.length > 0,
  );
  return (
    <SidePage page="help" title={t("Help")} className="*:max-w-[84rem]" places={current && { label: t("Help topics"), all: t("All topics"), value: current.id, onPick: setOpen, groups }}>
      {/* On phones the text has the whole width, without a box around it. */}
      {current && (
        <article key={current.id} className={cx("min-w-0", beside && "stitched rounded-xl border border-line bg-surface p-5 shadow-xs")}>
          <h3 className="mb-3 font-serif text-2xl font-bold max-md:sr-only">{current.title}</h3>
          <Blocks blocks={current.body} />
        </article>
      )}
    </SidePage>
  );
}
