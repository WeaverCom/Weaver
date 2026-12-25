/** The road (core/travel.ts), GM only: how long the way is, then what each day of it brings. */
import { useEffect, useState } from "react";
import { CloudSun, Footprints, Sparkles, Swords } from "lucide-react";
import { toast } from "sonner";
import { resultsText, resultsToFight } from "../core/bridge";
import type { Campaign } from "../core/campaign";
import type { Journey } from "../core/gmRecords";
import { describeLength } from "../core/mapData";
import type { ContentRegistry } from "../core/registry";
import { allTables } from "../core/tables";
import { arrived, daysFor, foodCarried, placesOn, travelDay, travelMaps, travelOn, wayLength } from "../core/travel";
import { worldDateText } from "../core/worldCalendar";
import { ask } from "./confirm";
import { rollDie } from "./dice";
import { Badge, Button, cx, Field, inputClass, SelectBox } from "./kit";
import { MentionText } from "./mentions";
import { t, tn } from "@/i18n";

const NONE = "__none__";
interface Props {
  campaign: Campaign;
  registry: ContentRegistry;
  onSave: (c: Campaign) => void;
  /** A fight was made of what they met: go to it. */
  onFight: () => void;
}

export function TravelPage(p: Props) {
  return p.campaign.journey ? <OnTheRoad {...p} journey={p.campaign.journey} /> : <PlanJourney {...p} />;
}

/** A picture's height over its width, once it has loaded. */
function useAspect(src: string | undefined): number | undefined {
  const [found, setFound] = useState<{ src: string; aspect: number }>();
  useEffect(() => {
    if (!src) return;
    let current = true;
    const img = new Image();
    img.onload = () => current && img.naturalWidth > 0 && setFound({ src, aspect: img.naturalHeight / img.naturalWidth });
    img.src = src;
    return () => {
      current = false;
    };
  }, [src]);
  return found?.src === src ? found?.aspect : undefined;
}

function PlanJourney({ campaign: c, registry, onSave }: Props) {
  const maps = travelMaps(c.lore.entries);
  const [mapId, setMapId] = useState(maps[0]?.id ?? NONE);
  const [route, setRoute] = useState(NONE);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [perDay, setPerDay] = useState<string>();
  const [days, setDays] = useState("");
  const [chance, setChance] = useState("20");
  const [tableKey, setTableKey] = useState(NONE);
  const map = maps.find((m) => m.id === mapId);
  const aspect = useAspect(map?.image);
  const places = map ? placesOn(map, c.lore.entries) : [];
  const [a, b] = [places.find((x) => x.id === from), places.find((x) => x.id === to)];
  const routes = map?.map?.routes ?? [];
  const along = routes.find((r) => r.id === route);
  const length = map && aspect ? (along ? wayLength(map, { route: along.id }, aspect) : a && b && a !== b ? wayLength(map, { from: a, to: b }, aspect) : undefined) : undefined;
  const pace = Number(perDay ?? map?.map?.perDay ?? 0);
  const worked = length !== undefined && pace > 0 ? daysFor(length, pace) : undefined;
  const n = days ? Math.min(1_000, Math.max(0, Math.round(Number(days) || 0))) : (worked ?? 0);
  const tables = allTables(c, registry);
  const order = (x: string) => ["encounter", "event"].indexOf(x) >>> 0;
  const active = c.party.filter((x) => x.status === "active");
  const start = () => {
    const journey: Journey = {
      from: (map ? a?.name : from.trim()) ?? "",
      to: (map ? b?.name : to.trim()) ?? "",
      ...(map && b?.entryId ? { toId: b.entryId } : {}),
      days: n,
      chance: tableKey === NONE ? 0 : Math.min(100, Math.max(0, Math.round(Number(chance) || 0))),
      ...(tableKey === NONE ? {} : { table: tableKey }),
      log: [],
    };
    onSave({ ...c, journey });
  };
  const place = (label: string, value: string, onChange: (v: string) => void) => (
    <Field label={label} className="min-w-[min(12rem,100%)] flex-1">
      {map ? (
        <SelectBox aria-label={label} placeholder={t("Pick a place…")} value={value} onValueChange={onChange} options={places.map((x) => ({ value: x.id, label: x.name }))} />
      ) : (
        <input className={inputClass} maxLength={200} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  );
  return (
    <div className="flex flex-col gap-4">
      {maps.length > 0 ? (
        <div className="flex flex-wrap gap-4">
          <Field label={t("Map")} className="min-w-[min(12rem,100%)] flex-1">
            <SelectBox
              aria-label={t("Map")}
              value={mapId}
              onValueChange={(v) => {
                setMapId(v);
                setRoute(NONE);
                setFrom("");
                setTo("");
                setPerDay(undefined);
              }}
              options={[...maps.map((m) => ({ value: m.id, label: m.name })), { value: NONE, label: t("Without a map") }]}
            />
          </Field>
          {routes.length > 0 && (
            <Field label={t("Which way")} className="min-w-[min(12rem,100%)] flex-1">
              <SelectBox
                aria-label={t("Which way")}
                value={route}
                onValueChange={setRoute}
                options={[{ value: NONE, label: t("Straight there") }, ...routes.map((r, i) => ({ value: r.id, label: r.label || t("Route {n}", { n: i + 1 }) }))]}
              />
            </Field>
          )}
        </div>
      ) : (
        <p className="text-sm text-ink-soft">{t("Give a map in World its width (map settings), and Weaver works out the days.")}</p>
      )}
      <div className="flex flex-wrap gap-4">
        {place(t("From"), from, setFrom)}
        {place(t("To"), to, setTo)}
      </div>
      <div className="flex flex-wrap items-end gap-4">
        {map && (
          <Field label={t("A day's travel ({unit})", { unit: map.map?.unit ?? "" })}>
            <input type="number" min={0} step="any" className={cx(inputClass, "w-28")} value={perDay ?? map.map?.perDay ?? ""} onChange={(e) => setPerDay(e.target.value)} />
          </Field>
        )}
        <Field label={t("Days on the road")}>
          <input type="number" min={1} max={1000} placeholder={worked ? String(worked) : "–"} className={cx(inputClass, "w-28")} value={days} onChange={(e) => setDays(e.target.value)} />
        </Field>
        {length !== undefined && map?.map && <span className="pb-2 font-serif text-lg font-bold">{describeLength(length, { unit: map.map.unit }).length}</span>}
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <Field label={t("What they may meet")} className="min-w-[min(14rem,100%)]">
          <SelectBox
            aria-label={t("What they may meet")}
            value={tableKey}
            onValueChange={setTableKey}
            options={[{ value: NONE, label: t("Nothing") }, ...[...tables].sort((x, y) => order(x.category) - order(y.category)).map((x) => ({ value: x.key, label: x.name }))]}
          />
        </Field>
        {tableKey !== NONE && (
          <Field label={t("Chance each day (%)")}>
            <input type="number" min={0} max={100} className={cx(inputClass, "w-24")} value={chance} onChange={(e) => setChance(e.target.value)} />
          </Field>
        )}
      </div>
      {n > 0 && active.length > 0 && <Food carried={foodCarried(active, registry)} needed={n * active.length} />}
      {!c.worldCalendar && <p className="text-sm text-ink-soft">{t("Start the world's calendar (In the world) to have dates, weather and schemes move along.")}</p>}
      <div>
        <Button variant="primary" disabled={n < 1} onClick={start}>
          <Footprints /> {t("Set out")}
        </Button>
      </div>
    </div>
  );
}

function Food({ carried, needed }: { carried: number; needed: number }) {
  return (
    <p className={cx("text-sm", carried < needed ? "text-madder" : "text-ink-soft")}>
      {t("Rations: they carry {n}, and need {needed}.", { n: carried, needed })} {carried < needed && t("They'll have to find food on the way.")}
    </p>
  );
}

function OnTheRoad({ campaign: c, registry, onSave, onFight, journey: j }: Props & { journey: Journey }) {
  const there = arrived(j);
  const active = c.party.filter((x) => x.status === "active");
  const left = j.days - j.log.length;
  const title = j.from && j.to ? t("From {from} to {to}", { from: j.from, to: j.to }) : j.to ? t("To {to}", { to: j.to }) : t("On the road");
  const end = async () => {
    if (there || (await ask({ title: t("Stop the journey here?"), body: t("The days that passed stay passed."), action: t("Stop here") }))) onSave({ ...c, journey: undefined });
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h4 className="font-serif text-2xl font-bold [overflow-wrap:anywhere]">{title}</h4>
        <span className="text-ink-soft">{there ? t("They arrived.") : t("Day {n} of {of}", { n: j.log.length, of: j.days })}</span>
      </div>
      <div aria-hidden className="h-2 overflow-hidden rounded-full bg-sunken">
        <div className="h-full rounded-full bg-gold-fill" style={{ width: `${(j.log.length / j.days) * 100}%` }} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!there && (
          <>
            <Button variant="primary" onClick={() => onSave(travelDay(c, registry, rollDie))}>
              <Footprints /> {t("Travel a day")}
            </Button>
            <Button onClick={() => onSave(travelOn(c, registry, rollDie))}>{j.chance ? t("Until something happens") : t("All the way")}</Button>
          </>
        )}
        <Button variant={there ? "primary" : "quiet"} onClick={end}>
          {there ? t("End the journey") : t("Stop here")}
        </Button>
      </div>
      {!there && active.length > 0 && <Food carried={foodCarried(active, registry)} needed={left * active.length} />}
      <ol aria-label={t("Days on the road")} className="divide-y divide-line rounded-lg border border-line empty:hidden">
        {j.log
          .map((d, i) => ({ ...d, n: i + 1 }))
          .reverse()
          .map((d) => {
            const foes = d.met?.some((r) => r.ref && registry.getKind(r.ref, "creature"));
            return (
              <li key={d.n} className="flex flex-col gap-1 px-3 py-2">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                  <strong className="font-serif">{t("Day {n}", { n: d.n })}</strong>
                  {c.worldCalendar && d.date && <span className="text-sm text-ink-soft">{worldDateText(c.worldCalendar, d.date)}</span>}
                  {d.weather && (
                    <span className="flex items-center gap-1 text-sm text-ink-soft">
                      <CloudSun aria-hidden className="size-4" /> {d.weather}
                    </span>
                  )}
                  {there && d.n === j.days && <Badge tone="official">{t("Arrived")}</Badge>}
                </p>
                {d.met && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Sparkles aria-hidden className="size-4 shrink-0 text-gold" />
                    <span className="min-w-0 flex-1 basis-48 font-serif whitespace-pre-line [overflow-wrap:anywhere]">
                      <MentionText text={resultsText(d.met)} />
                    </span>
                    {foes && (
                      <Button
                        size="sm"
                        onClick={() => {
                          const name = t("On the road, day {n}", { n: d.n });
                          onSave(resultsToFight(c, d.met!, name, registry).campaign);
                          toast.success(t("{name} is among your prepared fights.", { name }));
                          onFight();
                        }}
                      >
                        <Swords /> {t("Make it a fight")}
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
      </ol>
      {there && <p className="text-sm text-ink-soft">{tn(j.days, "{n} day passed on the way.", "{n} days passed on the way.")}</p>}
    </div>
  );
}
