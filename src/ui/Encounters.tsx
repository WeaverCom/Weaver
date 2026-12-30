/**
 * Prepared fights: the GM sets up encounters ahead of time (foes from the compendium, the world, or just
 * a name) and loads one into the combat tracker when the fight begins. They never leave the GM's device.
 */
import { MentionArea } from "./mentions";
import { useState } from "react";
import { Play, Plus, Save as SaveIcon, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Campaign, Encounter } from "../core/campaign";
import { totalLevel, type Character } from "../core/character";
import { difficulty, fighting } from "../core/difficulty";
import { addEncounterMember, encounterFromCombat, loadEncounter, newEncounter, removeEncounter, updateEncounter } from "../core/campaignTools";
import { npcToCombatant } from "../core/bridge";
import { tacticKey } from "../core/tactics";
import { findSystem, systemCombat } from "../core/system";
import type { ContentRegistry, IndexedEntity } from "../core/registry";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button, cx, Disclosure, Field, inputClass, SelectBox } from "./kit";
import { TacticCard } from "./Tactics";
import { EventsEditor } from "./FightEvents";
import { LookupPanel } from "./Lookup";
import { ask } from "./confirm";
import { getLocale, msg, t, tn } from "@/i18n";

type Save = (c: Campaign) => void;

/** A party member as a combatant: a homebrew system brings its own hit points and AC. */
export function partyCombatant(p: Character, system: ReturnType<typeof findSystem>, registry: ContentRegistry) {
  const extra = system
    ? (({ hp, hpMax, ac }) => ({ ...(hp !== undefined ? { hp } : {}), ...(hpMax !== undefined ? { hpMax } : {}), ...(ac !== undefined ? { ac } : {}) }))(systemCombat(p, system, registry))
    : {};
  return { name: p.name, characterId: p.id, ...extra };
}

/** Names the core rules use for how hard a fight is, so they're translated. A pack may use others. */
export const FIGHT_LEVELS = [msg("Low"), msg("Moderate"), msg("High")];

/** How hard a fight is for the party, in the words of whichever rule says so; nothing when none does. */
export function DifficultyLine({ encounter: e, party, registry, short }: { encounter: Encounter; party: Character[]; registry: ContentRegistry; short?: boolean }) {
  const d = difficulty(e, fighting(party).map(totalLevel), registry);
  if (!d) return null;
  const level = d.reached === undefined ? undefined : d.reached < 0 ? t("Easy") : t(d.budgets[d.reached].name);
  if (short) return level ? <span className="text-ink-soft">· {level}</span> : null;
  const number = (n: number) => n.toLocaleString(getLocale());
  return (
    <div role="status" aria-label={t("Difficulty")} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-lg border border-line bg-sunken/50 px-3 py-2 text-sm">
      {level && <strong className={cx("font-serif text-lg", d.reached === d.budgets.length - 1 ? "text-madder" : d.reached! < 0 ? "text-moss" : "text-gold")}>{level}</strong>}
      <span>
        {number(d.total)} {d.unit}
      </span>
      {d.budgets.map((b) => (
        <span key={b.name} className="text-ink-soft">
          {t(b.name)} {number(b.points)}
        </span>
      ))}
      {!d.budgets.length && <span className="text-ink-soft">{party.length ? t("These rules don't say how hard a fight is.") : t("Add the party to see how hard it is.")}</span>}
      {d.unknown.length > 0 && <span className="text-ink-soft">{t("Not counted: {names}", { names: [...new Set(d.unknown)].join(", ") })}</span>}
    </div>
  );
}

/** Puts a prepared fight in the tracker, asking first when something is there already. False when they'd rather not. */
export async function loadFight(c: Campaign, enc: Encounter, registry: ContentRegistry, onSave: Save): Promise<boolean> {
  const active = !!c.combat?.active;
  if (active) {
    if (!(await ask({ title: t("Add {name} to the fight in progress?", { name: enc.name }), body: t("Its foes join without initiative: roll or type theirs."), action: t("Add") }))) return false;
  } else if (c.combat?.combatants.length) {
    if (!(await ask({ title: t("Load {name}?", { name: enc.name }), body: t("It replaces the list in the tracker."), action: t("Load") }))) return false;
  }
  const system = findSystem(registry, c.ruleset);
  onSave(
    loadEncounter(
      c,
      enc.id,
      c.party.map((p) => partyCombatant(p, system, registry)),
    ),
  );
  toast.success(active ? t("{name} joined the fight.", { name: enc.name }) : t("Loaded {name}. Roll initiative when you're ready.", { name: enc.name }));
  return true;
}

const foes = (e: Encounter) => e.members.reduce((n, m) => n + m.count, 0);

/** The row of prepared fights above the tracker. */
export function PreparedFights({
  campaign: c,
  registry,
  onSave,
  tactics,
}: {
  campaign: Campaign;
  registry: ContentRegistry;
  onSave: Save;
  /** Opens the first one, at its tactic cards. */
  tactics?: boolean;
}) {
  const [editing, setEditing] = useState<string | null>((tactics && c.encounters[0]?.id) || null);
  const current = c.encounters.find((e) => e.id === editing);
  const tracked = (c.combat?.combatants ?? []).filter((x) => !x.characterId).length;

  const load = async (enc: Encounter) => {
    if (await loadFight(c, enc, registry, onSave)) setEditing(null);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold">{t("Prepared fights")}</span>
        <span className="text-xs text-ink-soft">{t("Only you see them.")}</span>
        <span className="flex-1" />
        {tracked > 0 && (
          <Button
            size="sm"
            variant="quiet"
            onClick={() => {
              const r = encounterFromCombat(c, t("Fight {n}", { n: c.encounters.length + 1 }));
              onSave(r.campaign);
              setEditing(r.id);
            }}
          >
            <SaveIcon /> {t("Save the tracker as a fight")}
          </Button>
        )}
        <Button
          size="sm"
          onClick={() => {
            const r = newEncounter(c, t("Fight {n}", { n: c.encounters.length + 1 }));
            onSave(r.campaign);
            setEditing(r.id);
          }}
        >
          <Plus /> {t("New fight")}
        </Button>
      </div>
      {c.encounters.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {c.encounters.map((e) => (
            <li key={e.id} className="inline-flex items-center overflow-hidden rounded-md border border-line bg-surface">
              <button type="button" className="px-3 py-1 text-sm hover:bg-sunken" onClick={() => setEditing(e.id)} title={t("Change {name}", { name: e.name })}>
                <span className="font-medium">{e.name}</span> <span className="text-ink-soft">· {tn(foes(e), "{n} foe", "{n} foes")}</span>{" "}
                <DifficultyLine short encounter={e} party={c.party} registry={registry} />
              </button>
              <button
                type="button"
                aria-label={c.combat?.active ? t("Add {name} to the fight", { name: e.name }) : t("Load {name}", { name: e.name })}
                title={c.combat?.active ? t("Add {name} to the fight", { name: e.name }) : t("Load {name}", { name: e.name })}
                disabled={!e.members.length}
                onClick={() => load(e)}
                className="grid h-full place-items-center border-l border-line bg-indigo-wash px-2.5 py-1.5 text-indigo hover:bg-indigo hover:text-on-indigo disabled:opacity-40"
              >
                <Play className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={!!current} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
          {current && (
            <EncounterEditor key={current.id} tactics={tactics} campaign={c} encounter={current} registry={registry} onSave={onSave} onLoad={() => load(current)} onClose={() => setEditing(null)} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function EncounterEditor({
  campaign: c,
  encounter: e,
  registry,
  onSave,
  onLoad,
  onClose,
  tactics,
}: {
  campaign: Campaign;
  encounter: Encounter;
  registry: ContentRegistry;
  onSave: Save;
  onLoad: () => void;
  onClose: () => void;
  tactics?: boolean;
}) {
  const [showTactics, setShowTactics] = useState(!!tactics);
  const [name, setName] = useState("");
  const set = (patch: Partial<Omit<Encounter, "id">>) => onSave(updateEncounter(c, e.id, patch));
  const setMember = (id: string, patch: Partial<Encounter["members"][number]>) => set({ members: e.members.map((m) => (m.id === id ? { ...m, ...patch } : m)) });
  const num = (v: string) => (v === "" ? undefined : Math.max(0, Math.round(Number(v) || 0)));
  /** World entries that can fight: those with a stat block, and those of kinds with a person or monster icon. */
  const fighters = new Set(c.lore.types.filter((ty) => ["user", "users", "skull", "swords"].includes(ty.icon)).map((ty) => ty.id));
  const fromWorld = c.lore.entries.filter((x) => x.ref || fighters.has(x.typeId));
  const later = e.events.length + e.members.filter((m) => m.joins).length;
  return (
    <div className="flex flex-col gap-4">
      <DialogTitle className="sr-only">{e.name}</DialogTitle>
      <DialogDescription className="sr-only">{t("A fight prepared ahead of time. Only you see it.")}</DialogDescription>
      <div className="flex flex-wrap items-center gap-2 pr-8">
        <input aria-label={t("Name")} className={cx(inputClass, "min-w-[12rem] flex-1 font-serif text-xl font-bold")} value={e.name} onChange={(ev) => set({ name: ev.target.value || e.name })} />
        <Button variant="primary" disabled={!e.members.length} onClick={onLoad}>
          <Play /> {c.combat?.active ? t("Add to the fight") : t("Load into the tracker")}
        </Button>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={e.party} onCheckedChange={(party) => set({ party })} /> {t("Bring the party in when it's loaded")}
      </label>

      <DifficultyLine encounter={e} party={c.party} registry={registry} />
      <div className="flex flex-col gap-1.5">
        {e.members.length ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left align-bottom text-xs text-ink-soft">
                <th className="pb-1 font-medium">{t("Foe")}</th>
                <th className="w-16 pb-1 max-md:w-13 font-medium">{t("How many")}</th>
                <th className="w-20 pb-1 max-md:w-13 font-medium">{t("HP")}</th>
                <th className="w-16 pb-1 max-md:w-13 font-medium">{t("AC")}</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {e.members.map((m) => (
                <tr key={m.id}>
                  <td className="py-0.5 pr-1.5">
                    <input aria-label={t("Name")} className={cx(inputClass, "h-8 max-md:px-2")} value={m.name} onChange={(ev) => setMember(m.id, { name: ev.target.value || m.name })} />
                  </td>
                  <td className="py-0.5 pr-1.5">
                    <input
                      type="number"
                      min={1}
                      max={50}
                      aria-label={t("How many")}
                      className={cx(inputClass, "h-8 max-md:px-1.5")}
                      value={m.count}
                      onChange={(ev) => setMember(m.id, { count: Math.min(50, Math.max(1, Math.round(Number(ev.target.value) || 1))) })}
                    />
                  </td>
                  <td className="py-0.5 pr-1.5">
                    <input
                      type="number"
                      min={0}
                      aria-label={t("HP")}
                      className={cx(inputClass, "h-8 max-md:px-1.5")}
                      value={m.hpMax ?? ""}
                      onChange={(ev) => setMember(m.id, { hpMax: num(ev.target.value) })}
                    />
                  </td>
                  <td className="py-0.5 pr-1.5">
                    <input
                      type="number"
                      min={0}
                      max={40}
                      aria-label={t("AC")}
                      className={cx(inputClass, "h-8 max-md:px-1.5")}
                      value={m.ac ?? ""}
                      onChange={(ev) => setMember(m.id, { ac: num(ev.target.value) })}
                    />
                  </td>
                  <td>
                    <button
                      type="button"
                      aria-label={t("Remove {name}", { name: m.name })}
                      onClick={() => set({ members: e.members.filter((x) => x.id !== m.id) })}
                      className="grid size-7 place-items-center rounded text-ink-soft hover:bg-sunken"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-ink-soft">{t("No foes yet. Add some from the compendium, the world, or by name.")}</p>
        )}
      </div>

      {e.members.length > 0 && (
        <Disclosure open={showTactics} onToggle={setShowTactics} summary={<span className="text-sm font-bold">{t("Tactic cards")}</span>}>
          <ul className="flex flex-col gap-4 pt-1">
            {[...new Map(e.members.map((m) => [tacticKey(m), m])).values()].map((m) => (
              <li key={m.id} className="flex flex-col gap-1.5">
                <h4 className="font-serif text-lg font-bold">{m.name}</h4>
                <TacticCard campaign={c} foe={m} registry={registry} onSave={onSave} />
              </li>
            ))}
          </ul>
        </Disclosure>
      )}

      <Disclosure
        summary={
          <span className="text-sm font-bold">
            {t("As the fight goes on")}
            {later > 0 && ` (${later})`}
          </span>
        }
      >
        <div className="flex flex-col gap-3 pt-1">
          <EventsEditor events={e.events} onChange={(events) => set({ events })} />
          {e.members.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <h4 className="text-sm font-medium">{t("Reinforcements")}</h4>
              {e.members.map((m) => (
                <label key={m.id} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{m.count > 1 ? `${m.count} × ${m.name}` : m.name}</span>
                  <span className="text-ink-soft">{t("joins in round")}</span>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    placeholder="1"
                    aria-label={t("{name} joins in round", { name: m.name })}
                    className={cx(inputClass, "h-8 w-16")}
                    value={m.joins ?? ""}
                    onChange={(ev) => {
                      const n = Math.min(1_000, num(ev.target.value) ?? 0);
                      setMember(m.id, { joins: n >= 2 ? n : undefined });
                    }}
                  />
                </label>
              ))}
            </div>
          )}
        </div>
      </Disclosure>

      <div className="flex flex-wrap items-center gap-2">
        <input aria-label={t("Name your own")} placeholder={t("Or name your own")} className={cx(inputClass, "max-w-xs")} value={name} onChange={(ev) => setName(ev.target.value)} />
        <Button
          disabled={!name.trim()}
          onClick={() => {
            onSave(addEncounterMember(c, e.id, { name: name.trim() }));
            setName("");
          }}
        >
          {t("Add")}
        </Button>
        {fromWorld.length > 0 && (
          <SelectBox
            className="w-auto"
            aria-label={t("From the world")}
            placeholder={t("From the world…")}
            value=""
            onValueChange={(id) => {
              const entry = c.lore.entries.find((x) => x.id === id);
              if (!entry) return;
              const s = npcToCombatant(entry, registry);
              onSave(
                addEncounterMember(c, e.id, {
                  name: s.name,
                  entryId: entry.id,
                  ...(s.creatureRef ? { creatureRef: s.creatureRef } : {}),
                  ...(s.hpMax !== undefined ? { hpMax: s.hpMax } : {}),
                  ...(s.ac !== undefined ? { ac: s.ac } : {}),
                }),
              );
            }}
            options={fromWorld.map((x) => ({ value: x.id, label: x.name }))}
          />
        )}
      </div>
      <LookupPanel
        registry={registry}
        kinds={["creature"]}
        actionsFor={(x: IndexedEntity) => {
          if (x.kind !== "creature") return [];
          const m = x as IndexedEntity<"creature">;
          return [{ label: t("Add to this fight"), run: () => onSave(addEncounterMember(c, e.id, { name: m.name, creatureRef: m.ref, hpMax: m.hp.average, ac: m.ac })) }];
        }}
      />
      <Field label={t("Your notes")}>
        <MentionArea rows={2} className={inputClass} value={e.notes} placeholder={t("Tactics, terrain, treasure…")} onChange={(ev) => set({ notes: ev.target.value })} />
      </Field>
      <div>
        <Button
          variant="quiet"
          onClick={async () => {
            if (!(await ask({ title: t("Delete {name}?", { name: e.name }), action: t("Delete"), danger: true }))) return;
            onSave(removeEncounter(c, e.id));
            onClose();
          }}
        >
          <Trash2 /> {t("Delete this fight")}
        </Button>
      </div>
    </div>
  );
}
