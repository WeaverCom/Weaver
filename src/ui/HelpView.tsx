/** Help page: plain-language answers for players and GMs, in the interface language (guide/en|pt|es.ts). */
import { useState } from "react";
import { Blocks, useGuide } from "./guide/Blocks";
import { Tabs } from "./kit";
import { PhoneMenu } from "./PhoneMenu";
import { t } from "@/i18n";
import { SidePage } from "./panels";

export function HelpView() {
  const sections = useGuide().help;
  const [open, setOpen] = useState(sections[0]?.id);
  const current = sections.find((s) => s.id === open) ?? sections[0];
  return (
    <SidePage
      page="help"
      title={t("Help")}
      className="*:max-w-[84rem]"
      places={current && { label: t("Help topics"), value: current.id, onPick: setOpen, options: sections.map((s) => [s.id, s.title]) }}
    >
      {/* Phones: the topics behind a button instead of a list above the answer; tablets: a row of them. */}
      {current && <PhoneMenu className="md:hidden" label={t("Help topics")} all={t("All topics")} value={current.id} onPick={setOpen} places={sections.map((s) => ({ id: s.id, label: s.title }))} />}
      {current && (
        <div className="max-md:hidden lg:hidden">
          <Tabs label={t("Help topics")} value={current.id} onChange={setOpen} options={sections.map((s) => [s.id, s.title])} />
        </div>
      )}
      {current && (
        <article className="min-w-0 stitched rounded-xl border border-line bg-surface p-5 shadow-xs max-md:p-4">
          <h3 className="mb-3 font-serif text-2xl font-bold max-md:sr-only">{current.title}</h3>
          <Blocks blocks={current.body} />
        </article>
      )}
    </SidePage>
  );
}
