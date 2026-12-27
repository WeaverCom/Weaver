/** Settings > Decoration: what Weaver puts on for looks alone. Each has its own switch. */
import { useId, type ReactNode } from "react";
import { Switch } from "@/components/ui/switch";
import { FESTIVALS, nextFestival, type Festival } from "../core/festivals";
import { Pickable } from "./AppearanceSettings";
import { CrossStitch, FESTIVE } from "./Embroidery";
import { cx } from "./kit";
import { CLOTHS, useFestival, useTheme, type Cloth, type Festive } from "./theme";
import { getLocale, msg, t } from "@/i18n";

const FESTIVAL_NAMES: Record<Festival, string> = {
  christmas: msg("Christmas"),
  newyear: msg("New Year"),
  carnival: msg("Carnival"),
  lunar: msg("Lunar New Year"),
  easter: msg("Easter"),
  midsummer: msg("Midsummer"),
  halloween: msg("Halloween"),
};
const CLOTH_NAMES: Record<Cloth, string> = { linen: msg("Linen"), twill: msg("Twill"), herringbone: msg("Herringbone"), plain: msg("Plain") };

/** One decoration: what it is, and its switch. */
function Row({ title, hint, on, onSwitch, children }: { title: string; hint: string; on: boolean; onSwitch: (on: boolean) => void; children?: ReactNode }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-3 py-4 first:pt-0">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <p id={id} className="font-medium">
            {title}
          </p>
          <p id={`${id}-hint`} className="text-sm text-ink-soft">
            {hint}
          </p>
        </div>
        <Switch aria-labelledby={id} aria-describedby={`${id}-hint`} checked={on} onCheckedChange={onSwitch} />
      </div>
      {children}
    </div>
  );
}

export function DecorationSettings() {
  const { appearance: a, set } = useTheme();
  const showing = useFestival();
  const next = nextFestival(new Date());
  const status =
    a.festive === "auto"
      ? showing
        ? t("Now: {festival}", { festival: t(FESTIVAL_NAMES[showing]) })
        : t("Next: {festival}, {date}", { festival: t(FESTIVAL_NAMES[next.festival]), date: next.from.toLocaleDateString(getLocale(), { day: "numeric", month: "long" }) })
      : a.festive !== "off"
        ? t("{festival}, all year", { festival: t(FESTIVAL_NAMES[a.festive]) })
        : "";
  return (
    <section className="flex flex-col gap-4 stitched rounded-xl border border-line bg-surface p-5 shadow-xs">
      {/* Phones: the section dropdown above already names it. */}
      <div className="max-md:sr-only">
        <h3 className="font-serif text-2xl font-bold">{t("Decoration")}</h3>
        <p className="mt-1 text-ink-soft">{t("Small touches you can turn on and off.")}</p>
      </div>
      <div className="divide-y divide-line">
        <Row
          title={t("Festive decorations")}
          hint={t("Snow, lanterns, bats and more, each at its own time of year.")}
          on={a.festive !== "off"}
          onSwitch={(on) => set({ festive: on ? "auto" : "off" })}
        >
          {a.festive !== "off" && (
            <>
              <div role="radiogroup" aria-label={t("Which festival")} className="flex flex-wrap gap-2">
                {(["auto", ...FESTIVALS] as Exclude<Festive, "off">[]).map((id) => (
                  <label
                    key={id}
                    className={cx(
                      "inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors has-focus-visible:ring-3 has-focus-visible:ring-indigo/40",
                      a.festive === id ? "border-indigo bg-indigo-wash text-indigo" : "border-line bg-card hover:border-indigo/60",
                    )}
                  >
                    <input type="radio" name="festive" checked={a.festive === id} onChange={() => set({ festive: id })} className="sr-only" />
                    {id !== "auto" && <CrossStitch motif={FESTIVE[id]} className="h-6" />}
                    {id === "auto" ? t("By the date") : t(FESTIVAL_NAMES[id])}
                  </label>
                ))}
              </div>
              <p className="text-sm text-ink-soft" aria-live="polite">
                {status}
              </p>
              <label className="flex items-center gap-3 text-sm font-medium">
                <Switch checked={a.festiveMotion === "on"} onCheckedChange={(on) => set({ festiveMotion: on ? "on" : "off" })} /> {t("Let them move")}
              </label>
            </>
          )}
        </Row>
        <Row
          title={t("Embroidery")}
          hint={t("Stitched creatures on the first page and beside your characters.")}
          on={a.embroidery === "on"}
          onSwitch={(on) => set({ embroidery: on ? "on" : "off" })}
        />
        <Row title={t("Stitched edges")} hint={t("A line of stitches inside the edge of each panel.")} on={a.stitches === "on"} onSwitch={(on) => set({ stitches: on ? "on" : "off" })} />
        <fieldset className="pt-4">
          <legend className="float-left font-medium">{t("Cloth")}</legend>
          <p className="clear-both text-sm text-ink-soft">{t("The weave behind the page.")}</p>
          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {CLOTHS.map((cloth) => (
              <Pickable key={cloth} name="cloth" checked={a.cloth === cloth} onPick={() => set({ cloth })} label={t(CLOTH_NAMES[cloth])}>
                <span aria-hidden className={`swatch-${cloth} h-14 rounded-md border border-line`} />
                <span className="px-0.5 text-sm font-medium">{t(CLOTH_NAMES[cloth])}</span>
              </Pickable>
            ))}
          </div>
        </fieldset>
      </div>
    </section>
  );
}
