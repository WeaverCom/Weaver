/**
 * A foe's turn, rolled for whoever runs it (core/foeTurn.ts): whom it goes for, where it walks, what it hits. It's a
 * proposal: another target or another roll is a tap away, and nothing happens until it's accepted.
 */
import { useEffect, useState } from "react";
import { Dices, Footprints } from "lucide-react";
import { ABILITY_NAMES } from "../core/abilities";
import { battleScale } from "../core/battle";
import type { Campaign, Combatant } from "../core/campaign";
import { type FoeTurn as Turn, foeTurn, type Ground, type Standing } from "../core/foeTurn";
import type { ContentRegistry } from "../core/registry";
import { tacticFor } from "../core/tactics";
import { rollDie } from "./dice";
import { Button, cx, SelectBox } from "./kit";
import { plainMentions } from "../core/mentions";
import { txPart } from "@/i18n/content";
import { t } from "@/i18n";

/** The height / width of a picture, once it's known. */
function useAspect(image: string | undefined): number | undefined {
  const [found, setFound] = useState<{ image: string; aspect: number }>();
  useEffect(() => {
    if (!image) return;
    let gone = false;
    const img = new Image();
    img.onload = () => !gone && img.naturalWidth && setFound({ image, aspect: img.naturalHeight / img.naturalWidth });
    img.src = image;
    return () => {
      gone = true;
    };
  }, [image]);
  return found && found.image === image ? found.aspect : undefined;
}

export function FoeTurn({
  campaign: c,
  foe,
  standing,
  registry,
  onDo,
}: {
  campaign: Campaign;
  foe: Combatant;
  /** Everyone in the fight, with the numbers they have now. */
  standing: Standing[];
  registry: ContentRegistry;
  onDo: (turn: Turn) => void;
}) {
  const [turn, setTurn] = useState<Turn>();
  const place = c.lore.entries.find((e) => e.id === c.combat?.mapId && e.image);
  const aspect = useAspect(place?.image);
  const ground: Ground | undefined = place && aspect ? { map: place.map ?? { width: undefined, unit: "ft", grid: undefined }, aspect } : undefined;
  const def = foe.creatureRef ? registry.getKind(foe.creatureRef, "creature") : undefined;
  const nameOf = (p: { name: string; description: string }) => txPart(p.name, p.description).name;
  const act = (target?: string) => setTurn(foeTurn({ foe, def, plan: tacticFor(c, foe, registry, nameOf), combat: c.combat ?? { round: 1 }, others: standing, ground, target }, registry, rollDie));

  if (!turn)
    return (
      <Button size="sm" className="self-start" onClick={() => act()}>
        <Dices /> {t("Roll its turn")}
      </Button>
    );
  const said = (name: string | undefined) => {
    const p = [...(def?.actions ?? []), ...(def?.bonusActions ?? [])].find((x) => x.name === name);
    return (p ? nameOf(p) : (name ?? "")).replace(/\s*\(.*$/, "");
  };
  const prey = standing.filter((o) => o.characterId && o.hp !== 0);
  const single = !turn.save && turn.targets.length === 1;
  const unit = ground ? battleScale(ground.map).unit : "ft";
  const target = prey.find((o) => o.id === turn.targets[0]);
  return (
    <div role="group" aria-label={t("What {name} does", { name: foe.name })} className="flex basis-full flex-col gap-2 border-l-4 border-madder bg-madder-wash/60 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        {turn.action && <strong className="font-serif text-lg leading-tight">{said(turn.action)}</strong>}
        {turn.text && <span className="font-serif text-lg leading-snug">{plainMentions(turn.text)}</span>}
        {turn.short && <strong className="font-serif text-lg leading-tight">{t("Too far to act: it runs closer")}</strong>}
        {single && prey.length > 1 ? (
          <SelectBox
            size="sm"
            className="w-auto"
            aria-label={t("Whom it goes for")}
            value={turn.targets[0]}
            onValueChange={(id) => act(id)}
            options={prey.map((o) => ({ value: o.id, label: o.name }))}
          />
        ) : (
          turn.targets.length > 0 && <span className="[overflow-wrap:anywhere]">{prey.flatMap((o) => (turn.targets.includes(o.id) ? [o.name] : [])).join(", ")}</span>
        )}
        {turn.move && (
          <span className="inline-flex items-center gap-1 text-sm text-ink-soft">
            <Footprints className="size-4" aria-hidden /> {turn.move.far} {unit}
          </span>
        )}
      </div>
      {turn.blows.length > 0 && (
        <ul className="flex flex-wrap gap-1.5 text-sm">
          {turn.blows.map((b, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the blows of one roll, replaced whole
            <li key={i} className={cx("rounded-md px-2 py-0.5 font-semibold", b.hit ? "bg-madder text-(--on-dye)" : "bg-sunken text-ink-soft")}>
              {b.critical ? t("{n}: critical, {damage}", { n: b.total, damage: b.damage }) : b.hit ? t("{n}: hits, {damage}", { n: b.total, damage: b.damage }) : t("{n}: misses", { n: b.total })}
            </li>
          ))}
          {target && target.ac === undefined && <li className="text-ink-soft">{t("No armour class known: you say whether it hits.")}</li>}
        </ul>
      )}
      {turn.save && (
        <p className="text-sm">
          {t("{ability} save, DC {dc}: {damage} damage", { ability: t(ABILITY_NAMES[turn.save.ability]), dc: turn.save.dc, damage: turn.damage })}
          {turn.save.half ? `, ${t("half if saved")}` : `, ${t("none if saved")}`}
        </p>
      )}
      {turn.back && <p className="text-sm text-ink-soft">{t("{name} is ready again.", { name: said(turn.back) })}</p>}
      <div className="flex flex-wrap gap-2">
        {(turn.action || turn.move || turn.used) && (
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              onDo(turn);
              setTurn(undefined);
            }}
          >
            {turn.save ? t("Roll the saves") : turn.damage ? t("Deal {n} damage", { n: turn.damage }) : turn.action ? t("It misses") : t("Move it")}
          </Button>
        )}
        <Button size="sm" onClick={() => act(single ? turn.targets[0] : undefined)}>
          <Dices /> {t("Again")}
        </Button>
        <Button size="sm" variant="quiet" onClick={() => setTurn(undefined)}>
          {t("Never mind")}
        </Button>
      </div>
    </div>
  );
}
