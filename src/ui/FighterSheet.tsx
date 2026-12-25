/**
 * A fighter in the tracker, opened in a pop-up: what it can do (its stat block's traits and actions),
 * what the GM wrote about it in the world, and the GM's notes for this fight. A foe added by name only
 * can be given a stat block from the compendium here.
 */
import { MentionArea } from "./mentions";
import { useEffect, useState } from "react";
import { Heart, Shield } from "lucide-react";
import { toast } from "sonner";
import type { Campaign, Combatant } from "../core/campaign";
import { updateCombatant } from "../core/campaignTools";
import { creatureToNpc } from "../core/bridge";
import { totalLevel } from "../core/character";
import type { ContentRegistry, IndexedEntity } from "../core/registry";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Badge, Button, inputClass, Tabs } from "./kit";
import { EntityDetail } from "./EntityDetail";
import { FoeUses } from "./foeUses";
import { Rollable } from "./rollable";
import { LookupPanel } from "./Lookup";
import { TacticCard } from "./Tactics";
import { t } from "@/i18n";

type Tab = "actions" | "tactics" | "about";

export function FighterSheet({
  campaign: c,
  fighter: x,
  registry,
  onSave,
  onClose,
  start = "actions",
}: {
  campaign: Campaign;
  fighter: Combatant | undefined;
  registry: ContentRegistry;
  onSave: (c: Campaign) => void;
  onClose: () => void;
  /** The page it opens on. */
  start?: Tab;
}) {
  const [tab, setTab] = useState<Tab>("actions");
  const id = x?.id;
  useEffect(() => {
    if (id) setTab(start);
  }, [id, start]);
  const [picking, setPicking] = useState(false);
  const creature = x?.creatureRef ? registry.getKind(x.creatureRef, "creature") : undefined;
  const entry = x?.entryId ? c.lore.entries.find((e) => e.id === x.entryId) : undefined;
  const pc = x?.characterId ? c.party.find((p) => p.id === x.characterId) : undefined;
  const about = entry && (entry.fields.some((f) => f.value.trim()) || entry.dmNote.trim());
  const tabs: [Tab, string][] = [
    ["actions", t("What it can do")],
    ...(pc ? [] : ([["tactics", t("Tactics")]] as [Tab, string][])),
    ...(about ? ([["about", t("From your world")]] as [Tab, string][]) : []),
  ];
  const shown = tabs.some(([id]) => id === tab) ? tab : "actions";

  const useStatBlock = (m: IndexedEntity<"creature">) => {
    if (!x) return;
    onSave(
      updateCombatant(c, x.id, {
        creatureRef: m.ref,
        ...(x.hpMax === undefined ? { hp: m.hp.average, hpMax: m.hp.average } : {}),
        ...(x.ac === undefined ? { ac: m.ac } : {}),
      }),
    );
    setPicking(false);
  };

  return (
    <Dialog
      open={!!x}
      onOpenChange={(o) => {
        if (!o) {
          setPicking(false);
          onClose();
        }
      }}
    >
      <DialogContent className="flex max-h-[88vh] flex-col gap-3 overflow-y-auto sm:max-w-2xl">
        {x && (
          <>
            <div className="flex flex-col gap-1 pr-8">
              <DialogTitle className="font-serif text-2xl font-bold">{x.name}</DialogTitle>
              <DialogDescription asChild>
                <div className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
                  {x.hp !== undefined && (
                    <span className="inline-flex items-center gap-1">
                      <Heart className="size-4 text-madder" /> {x.hp} / {x.hpMax}
                    </span>
                  )}
                  {x.ac !== undefined && (
                    <span className="inline-flex items-center gap-1">
                      <Shield className="size-4" /> {t("AC")} {x.ac}
                    </span>
                  )}
                  {x.initiative !== undefined && <span>{t("Initiative {n}", { n: x.initiative })}</span>}
                  {pc && <span>{t("Player character, level {n}", { n: totalLevel(pc) })}</span>}
                  {x.conditions.map((n) => (
                    <Badge key={n}>{n}</Badge>
                  ))}
                </div>
              </DialogDescription>
            </div>

            {tabs.length > 1 && <Tabs label={t("About this fighter")} value={shown} onChange={setTab} options={tabs} className="w-fit" />}

            {shown === "actions" &&
              (creature ? (
                <div className="flex flex-col gap-2">
                  <Rollable label={x.name}>
                    <FoeUses def={creature} fighter={x} onChange={(used) => onSave(updateCombatant(c, x.id, { used }))}>
                      <EntityDetail e={creature} registry={registry} compact />
                    </FoeUses>
                  </Rollable>
                  <div className="flex flex-wrap gap-2">
                    {!entry && (
                      <Button
                        size="sm"
                        onClick={() => {
                          onSave(creatureToNpc(c, creature).campaign);
                          toast.success(t("Added {name} to the world of {campaign}.", { name: x.name, campaign: c.name }));
                        }}
                      >
                        {t("Make an NPC")}
                      </Button>
                    )}
                    <Button size="sm" variant="quiet" onClick={() => setPicking(!picking)}>
                      {t("Use another stat block")}
                    </Button>
                  </div>
                </div>
              ) : pc ? (
                <p className="text-sm text-ink-soft">{t("A player's character: their player has the full sheet.")}</p>
              ) : (
                !picking && (
                  <div className="flex flex-col items-start gap-2">
                    <p className="text-sm text-ink-soft">{t("No stat block yet. Pick one from the compendium to see its actions here.")}</p>
                    <Button size="sm" variant="primary" onClick={() => setPicking(true)}>
                      {t("Pick a stat block")}
                    </Button>
                  </div>
                )
              ))}
            {shown === "actions" && picking && (
              <LookupPanel
                registry={registry}
                kinds={["creature"]}
                autoFocus
                actionsFor={(e) => (e.kind === "creature" ? [{ label: t("Use this stat block"), run: () => useStatBlock(e as IndexedEntity<"creature">) }] : [])}
              />
            )}

            {shown === "tactics" && <TacticCard campaign={c} foe={x} registry={registry} onSave={onSave} round={c.combat?.active ? c.combat.round : undefined} />}

            {shown === "about" && entry && (
              <dl className="flex flex-col gap-2.5">
                {entry.fields
                  .filter((f) => f.value.trim())
                  .map((f) => (
                    <div key={f.id}>
                      <dt className="font-serif text-sm font-bold text-ink-soft">{f.label}</dt>
                      <dd className="font-serif whitespace-pre-line">{f.value}</dd>
                    </div>
                  ))}
                {entry.dmNote.trim() && (
                  <div>
                    <dt className="font-serif text-sm font-bold text-ink-soft">{t("Your notes")}</dt>
                    <dd className="whitespace-pre-line">{entry.dmNote}</dd>
                  </div>
                )}
              </dl>
            )}

            <label className="flex flex-col gap-1 border-t border-line pt-3">
              <span className="text-sm font-medium">{t("Notes for this fight")}</span>
              <MentionArea
                rows={2}
                className={inputClass}
                placeholder={t("A spell on it, what it's after… only you see this.")}
                value={x.notes}
                onChange={(e) => onSave(updateCombatant(c, x.id, { notes: e.target.value.slice(0, 500) }))}
              />
            </label>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
