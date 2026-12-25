import { useEffect, useMemo, useRef, useState } from "react";
import { MentionText } from "./mentions";
import { MentionArea } from "./mentions";
import { AlertTriangle, ChevronRight, Dices, Eye, EyeOff, Heart, Info, Pin, Plus, Trash2, X } from "lucide-react";
import { handoutsFor, type Campaign, type Handout } from "../core/campaign";
import {
  addCombatant,
  addCondition,
  setConditions,
  togglePinned,
  addStashItem,
  characterIssues,
  currentCombatant,
  endCombat,
  giveGold,
  giveItem,
  hurtCombatant,
  nextTurn,
  removeCombatant,
  removeStashItem,
  setStashGold,
  startCombat,
  turnOrder,
  updateCombatant,
  unclaimedGifts,
  claimGifts,
} from "../core/campaignTools";
import { markArrived } from "./arrived";
import type { Character } from "../core/character";
import type { Combatant } from "../core/campaign";
import { findSystem, initiativeFor, systemCombat } from "../core/system";
import { stashItemToItem, handoutToLoreEntry } from "../core/bridge";
import type { Pack } from "../core/schema";
import type { StoredPack } from "../storage/db";
import { SaveToPack } from "./Bridge";
import { toast } from "sonner";
import { giftNews } from "../core/notifications";
import { notify } from "./notifications";
import { deriveSheet } from "../core/sheet";
import type { ContentRegistry, IndexedEntity } from "../core/registry";
import { rollDie } from "./dice";
import { Badge, Button, cx, Disclosure, Field, inputClass, Note, Paged, SelectBox } from "./kit";
import { entityToHandout, itemToStash } from "../core/bridge";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { EntityDetail } from "./EntityDetail";
import { txName } from "@/i18n/content";
import { EventsEditor, RoundNews } from "./FightEvents";
import { TacticLine } from "./Tactics";
import { LOOKUP_KINDS, LookupPanel, type LookupAction } from "./Lookup";
import { ask } from "./confirm";
import { useMedia } from "@/hooks/use-media";
import { partyCombatant, PreparedFights } from "./Encounters";
import { FighterSheet } from "./FighterSheet";
import { t, tn } from "@/i18n";

type Save = (c: Campaign) => void;

// ---------- loot ----------

/** GM only: what the party holds, and handing it to characters. */
export function LootStash({
  campaign: c,
  registry,
  packs,
  onSave,
  onSavePack,
}: {
  campaign: Campaign;
  registry: ContentRegistry;
  packs: StoredPack[];
  onSave: Save;
  onSavePack: (pack: Pack) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [qty, setQty] = useState("1");
  const [who, setWho] = useState<Record<string, string>>({});
  const [goldTo, setGoldTo] = useState(c.party[0]?.id ?? "");
  const [goldAmount, setGoldAmount] = useState("");
  const target = (id: string) => who[id] ?? c.party[0]?.id ?? "";
  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-[68ch] text-sm text-ink-soft max-md:hidden">{t("What the party found. Hand things to a character: they land in their equipment the next time their sheet is open.")}</p>
      <Disclosure summary={<span className="text-sm font-medium text-indigo">{t("Add an item from the compendium")}</span>}>
        <LookupPanel
          registry={registry}
          kinds={["item"]}
          actionsFor={(e) => [
            {
              label: t("Add to the stash"),
              run: () => {
                onSave(itemToStash(c, e as never));
                toast.success(t("Added {name} to the loot.", { name: e.name }));
              },
            },
          ]}
        />
      </Disclosure>
      <div className="flex flex-wrap items-end gap-2">
        <Field label={t("Item")} className="min-w-[12rem] flex-1">
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("Potion of Healing, a silver key…")} />
        </Field>
        <Field label={t("How many")}>
          <input type="number" min={1} className={cx(inputClass, "w-20")} value={qty} onChange={(e) => setQty(e.target.value)} />
        </Field>
        <Button
          variant="primary"
          disabled={!name.trim()}
          onClick={() => {
            onSave(addStashItem(c, { name: name.trim(), quantity: Math.max(1, parseInt(qty, 10) || 1), notes: "" }));
            setName("");
            setQty("1");
          }}
        >
          <Plus /> {t("Add to the stash")}
        </Button>
      </div>
      <Paged items={c.stash.items} size={10}>
        {(shown) => (
          <ul className="divide-y divide-line border-y border-line">
            {shown.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="min-w-0 flex-1 basis-40">
                  <span className="font-medium">{x.name}</span> <span className="text-ink-soft">× {x.quantity}</span>
                </span>
                {c.party.length > 0 && (
                  <>
                    <SelectBox
                      size="sm"
                      className="w-auto"
                      aria-label={t("Give to")}
                      value={target(x.id)}
                      onValueChange={(v) => setWho({ ...who, [x.id]: v })}
                      options={c.party.map((p) => ({ value: p.id, label: p.name }))}
                    />
                    <Button size="sm" onClick={() => onSave(giveItem(c, x.id, target(x.id), 1))}>
                      {t("Give one")}
                    </Button>
                    {x.quantity > 1 && (
                      <Button size="sm" onClick={() => onSave(giveItem(c, x.id, target(x.id), x.quantity))}>
                        {t("Give all")}
                      </Button>
                    )}
                  </>
                )}
                <SaveToPack packs={packs} ruleset={c.ruleset} make={() => stashItemToItem(x, registry)} onSavePack={onSavePack} label={t("Save to my pack")} />
                <button
                  type="button"
                  aria-label={t("Remove {name}", { name: x.name })}
                  className="grid size-7 place-items-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink"
                  onClick={() => onSave(removeStashItem(c, x.id))}
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
            {c.stash.items.length === 0 && <li className="py-3 text-sm text-ink-soft">{t("The stash is empty.")}</li>}
          </ul>
        )}
      </Paged>
      <div className="flex flex-wrap items-end gap-2">
        <Field label={t("Party gold (gp)")}>
          <input type="number" min={0} className={cx(inputClass, "w-28")} value={c.stash.gp} onChange={(e) => onSave(setStashGold(c, Number(e.target.value) || 0))} />
        </Field>
        {c.party.length > 0 && (
          <>
            <Field label={t("Give to")}>
              <SelectBox className="w-auto" aria-label={t("Give to")} value={goldTo} onValueChange={setGoldTo} options={c.party.map((p) => ({ value: p.id, label: p.name }))} />
            </Field>
            <Field label={t("Gold to give")}>
              <input type="number" min={1} placeholder="0" className={cx(inputClass, "w-28")} value={goldAmount} onChange={(e) => setGoldAmount(e.target.value)} />
            </Field>
            <Button
              disabled={!(parseInt(goldAmount, 10) > 0) || !goldTo}
              onClick={() => {
                onSave(giveGold(c, goldTo, parseInt(goldAmount, 10)));
                setGoldAmount("");
              }}
            >
              {t("Give gold")}
            </Button>
          </>
        )}
      </div>
      {c.gifts.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium text-indigo">{t("Handed out ({n})", { n: c.gifts.length })}</summary>
          <Paged items={[...c.gifts].reverse()} size={10}>
            {(shown) => (
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {shown.map((g) => {
                  const ch = c.party.find((p) => p.id === g.characterId);
                  const taken = !!ch?.claimedGifts.includes(g.id);
                  return (
                    <li key={g.id} className="flex flex-wrap items-center gap-2">
                      <span>{g.gp ? `${g.gp} gp` : `${g.name} × ${g.quantity}`}</span>
                      <span className="text-ink-soft">{t("for {name}", { name: ch?.name ?? t("someone who left") })}</span>
                      <span title={taken ? undefined : t("It lands in {name}'s equipment the next time their sheet is open.", { name: ch?.name ?? "" })}>
                        <Badge tone={taken ? "official" : "neutral"}>{taken ? t("received") : t("on its way")}</Badge>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Paged>
        </details>
      )}
    </div>
  );
}

/**
 * Player side: what the GM hands this character lands in its inventory by itself, as soon as the sheet
 * is open. The new rows light up in Equipment and a note says what came.
 */
export function useGiftsArrive(ch: Character, campaign: Campaign | undefined, registry: ContentRegistry, onChange: (c: Character) => void) {
  const waiting = campaign ? unclaimedGifts(campaign, ch) : [];
  const key = waiting.map((g) => g.id).join(",");
  const done = useRef("");
  useEffect(() => {
    if (!campaign || !key || done.current === key) return;
    done.current = key;
    const news = giftNews(campaign, ch);
    const r = claimGifts(campaign, ch, registry);
    if (!r.gifts.length) return;
    onChange(r.character);
    markArrived(ch.id, r.itemIds);
    void notify(news);
  }, [key, campaign, ch, registry, onChange]);
}

// ---------- handouts and quests ----------

const KIND_LABEL: Record<Handout["kind"], string> = { handout: "Handout", npc: "NPC", quest: "Quest" };

/** GM only: write handouts, NPCs and quests, and choose who reads each. */
export function HandoutsEditor({ campaign: c, registry, onSave }: { campaign: Campaign; registry?: ContentRegistry; onSave: Save }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const update = (h: Handout) => onSave({ ...c, handouts: c.handouts.map((x) => (x.id === h.id ? { ...h, updatedAt: new Date().toISOString() } : x)) });
  const add = (kind: Handout["kind"]) => {
    const h: Handout = { id: crypto.randomUUID(), kind, title: t(KIND_LABEL[kind]), body: "", to: [], status: "open", hidden: true, updatedAt: new Date().toISOString() };
    onSave({ ...c, handouts: [...c.handouts, h] });
    setOpenId(h.id);
  };
  return (
    <div className="flex flex-col gap-3">
      <p className="max-w-[68ch] text-sm text-ink-soft max-md:hidden">
        {t(
          "Notes for your players: a letter, an NPC they met, a quest they took. Choose who reads each one. They are shared with the campaign, so a determined player could read the rest in the data: keep real secrets hidden until it's time.",
        )}
      </p>
      {c.veiled && <Note tone="warn">{t("Players see nothing of the world or of your handouts right now.")}</Note>}
      {registry && (
        <Disclosure summary={<span className="text-sm font-medium text-indigo">{t("Share an entry from the compendium")}</span>}>
          <LookupPanel
            registry={registry}
            kinds={LOOKUP_KINDS.table}
            actionsFor={(e) => [
              {
                label: t("Share as a handout"),
                run: () => {
                  onSave(entityToHandout(c, e));
                  toast.success(t("Made a handout of {name}.", { name: e.name }));
                },
              },
            ]}
          />
        </Disclosure>
      )}
      <div className="flex flex-wrap gap-2">
        {(["handout", "npc", "quest"] as const).map((k) => (
          <Button key={k} variant={k === "handout" ? "primary" : "secondary"} onClick={() => add(k)}>
            <Plus /> {t(KIND_LABEL[k])}
          </Button>
        ))}
      </div>
      {c.handouts.length === 0 && <p className="text-ink-soft">{t("Nothing shared yet.")}</p>}
      <Paged items={c.handouts} size={10}>
        {(shown) =>
          shown.map((h) => (
            <article key={h.id} className="rounded-lg border border-line">
              <div className="flex flex-wrap items-center gap-2 px-3 py-2">
                <button
                  type="button"
                  aria-expanded={openId === h.id}
                  onClick={() => setOpenId(openId === h.id ? null : h.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left max-sm:flex-wrap max-sm:gap-y-0.5"
                >
                  <ChevronRight className={cx("size-4 shrink-0 transition-transform", openId === h.id && "rotate-90")} aria-hidden />
                  <span className="truncate font-serif text-lg font-bold max-sm:max-w-[calc(100%-1.75rem)] max-sm:basis-[calc(100%-1.75rem)]">{h.title}</span>
                  <Badge>{t(KIND_LABEL[h.kind])}</Badge>
                  {h.kind === "quest" && <Badge tone={h.status === "done" ? "official" : "neutral"}>{t(h.status)}</Badge>}
                  <span className="text-xs text-ink-soft">{h.hidden ? t("hidden") : h.to.length ? tn(h.to.length, "{n} reader", "{n} readers") : t("everyone")}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={!h.hidden}
                  title={h.hidden ? t("Hidden from players: click to share") : t("Click to hide from players")}
                  onClick={() => update({ ...h, hidden: !h.hidden })}
                  className={cx("grid size-7 shrink-0 place-items-center rounded-md border", h.hidden ? "border-line text-ink-soft hover:bg-sunken" : "border-indigo/60 bg-indigo-wash text-indigo")}
                >
                  {h.hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
                <button
                  type="button"
                  aria-label={t("Delete {name}", { name: h.title })}
                  className="grid size-7 place-items-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink"
                  onClick={async () => {
                    if (await ask({ title: t("Delete {name}?", { name: h.title }), action: t("Delete"), danger: true })) onSave({ ...c, handouts: c.handouts.filter((x) => x.id !== h.id) });
                  }}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
              {openId === h.id && (
                <div className="flex flex-col gap-2 border-t border-line p-3">
                  <input aria-label={t("Title")} className={cx(inputClass, "font-serif font-bold")} value={h.title} onChange={(e) => update({ ...h, title: e.target.value || h.title })} />
                  <MentionArea aria-label={t("Text")} rows={6} className={cx(inputClass, "font-serif")} value={h.body} onChange={(e) => update({ ...h, body: e.target.value })} />
                  {h.kind === "quest" && (
                    <Field label={t("Status")} className="max-w-[10rem]">
                      <SelectBox
                        value={h.status}
                        onValueChange={(v) => update({ ...h, status: v as Handout["status"] })}
                        options={[
                          { value: "open", label: t("open") },
                          { value: "done", label: t("done") },
                          { value: "failed", label: t("failed") },
                        ]}
                      />
                    </Field>
                  )}
                  <div>
                    <Button
                      size="sm"
                      onClick={() => {
                        onSave(handoutToLoreEntry(c, h).campaign);
                        toast.success(t("Added {name} to the world.", { name: h.title }));
                      }}
                    >
                      {t("Make a world entry")}
                    </Button>
                  </div>
                  <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <legend className="mb-1 text-sm font-medium">{t("Who reads it")}</legend>
                    <label className="flex items-center gap-1.5 text-sm">
                      <input type="checkbox" className="size-4" checked={h.to.length === 0} onChange={() => update({ ...h, to: [] })} /> {t("Everyone")}
                    </label>
                    {c.party.map((p) => (
                      <label key={p.id} className="flex items-center gap-1.5 text-sm">
                        <input
                          type="checkbox"
                          className="size-4"
                          checked={h.to.includes(p.id)}
                          onChange={(e) => update({ ...h, to: e.target.checked ? [...h.to, p.id] : h.to.filter((id) => id !== p.id) })}
                        />
                        {p.name}
                      </label>
                    ))}
                  </fieldset>
                </div>
              )}
            </article>
          ))
        }
      </Paged>
    </div>
  );
}

/** Player side: the handouts, NPCs and quests the GM shared with this player's characters. */
export function HandoutsReader({ campaign: c, characterIds }: { campaign: Campaign; characterIds: string[] }) {
  const mine = handoutsFor(c, characterIds);
  if (mine.length === 0) return <p className="text-ink-soft">{t("Your GM hasn't shared anything yet.")}</p>;
  const groups: [Handout["kind"], string][] = [
    ["quest", t("Quests")],
    ["npc", t("People you met")],
    ["handout", t("Handouts")],
  ];
  return (
    <div className="flex flex-col gap-5">
      {groups.map(([kind, label]) => {
        const list = mine.filter((h) => h.kind === kind);
        if (!list.length) return null;
        return (
          <section key={kind} className="flex flex-col gap-2">
            <h3 className="font-serif text-xl font-bold">{label}</h3>
            <Paged items={list} size={10}>
              {(shown) =>
                shown.map((h) => (
                  <article key={h.id} className="rounded-lg border border-line p-3">
                    <p className="flex flex-wrap items-center gap-2 font-serif text-lg font-bold">
                      {h.title}
                      {h.kind === "quest" && <Badge tone={h.status === "done" ? "official" : "neutral"}>{t(h.status)}</Badge>}
                    </p>
                    <p className="mt-1 whitespace-pre-line font-serif">
                      <MentionText text={h.body} />
                    </p>
                  </article>
                ))
              }
            </Paged>
          </section>
        );
      })}
    </div>
  );
}

// ---------- combat ----------

/** GM only: initiative order, hit points, conditions, whose turn it is. Players see names and order, never monsters' numbers. */
export function CombatTracker({ campaign: c, registry, onSave }: { campaign: Campaign; registry: ContentRegistry; onSave: Save }) {
  const [name, setName] = useState("");
  const [count, setCount] = useState("1");
  const [target, setTarget] = useState("");
  const [length, setLength] = useState("");
  const [reading, setReading] = useState<IndexedEntity | null>(null);
  const [amount, setAmount] = useState<Record<string, string>>({});
  const [openFighter, setOpenFighter] = useState<string | null>(null);
  const [fighterTab, setFighterTab] = useState<"actions" | "tactics">("actions");
  const openOn = (id: string, tab: "actions" | "tactics") => {
    setFighterTab(tab);
    setOpenFighter(id);
  };
  const combat = c.combat;
  const order = combat ? turnOrder(combat) : [];
  const now = currentCombatant(combat);
  const missing = c.party.filter((p) => !combat?.combatants.some((x) => x.characterId === p.id));
  const system = findSystem(registry, c.ruleset);
  const bonus = (p: Character) => (system ? systemCombat(p, system, registry).initiative : deriveSheet(p, registry).combat.initiative);
  /** Initiative bonus: the party member's, or the stat block's Dexterity modifier. */
  /** A roll for a combatant: a party member of a homebrew system rolls the system's own initiative; anyone else d20 plus a bonus. */
  const rollFor = (x: Combatant) => {
    const p = x.characterId ? c.party.find((m) => m.id === x.characterId) : undefined;
    return system && p ? initiativeFor(p, system, registry, rollDie) : rollDie(20) + bonusOf(x);
  };
  const bonusOf = (x: Combatant) => {
    const p = x.characterId ? c.party.find((m) => m.id === x.characterId) : undefined;
    if (p) return bonus(p);
    const def = x.creatureRef ? registry.getKind(x.creatureRef, "creature") : undefined;
    return def?.abilities?.dex ? Math.floor((def.abilities.dex - 10) / 2) : 0;
  };
  /** Who conditions and notes from the compendium go to: the pick, else whoever is acting, else the first. */
  const targetId = combat?.combatants.some((x) => x.id === target) ? target : (now?.id ?? combat?.combatants[0]?.id ?? "");
  const targetName = combat?.combatants.find((x) => x.id === targetId)?.name ?? "";
  const rounds = Math.max(0, parseInt(length, 10) || 0);
  /** What a compendium entry can do in the fight: creatures join it, conditions and notes go on a combatant. */
  const actionsFor = (e: IndexedEntity): LookupAction[] => {
    const out: LookupAction[] = [];
    if (e.kind === "creature") {
      const m = e as IndexedEntity<"creature">;
      const n = Math.min(20, Math.max(1, parseInt(count, 10) || 1));
      out.push({
        label: n > 1 ? t("Add {n} to the fight", { n }) : t("Add to the fight"),
        run: () => {
          let next = c;
          for (let i = 1; i <= n; i++) next = addCombatant(next, { name: n > 1 ? `${m.name} ${i}` : m.name, creatureRef: m.ref, hp: m.hp.average, hpMax: m.hp.average, ac: m.ac });
          onSave(next);
          toast.success(t("Added {name} to the fight.", { name: m.name }));
        },
      });
    }
    if (targetId && e.kind === "condition") out.push({ label: t("Put on {name}", { name: targetName }), run: () => onSave(addCondition(c, targetId, e.name, rounds || undefined)) });
    if (targetId && (e.kind === "spell" || e.kind === "item" || e.kind === "optional-feature" || e.kind === "feat")) {
      const x = combat!.combatants.find((m) => m.id === targetId)!;
      out.push({ label: t("Note on {name}", { name: targetName }), run: () => onSave(updateCombatant(c, targetId, { notes: [x.notes, e.name].filter(Boolean).join("; ").slice(0, 500) })) });
    }
    if (e.kind === "condition" || e.kind === "rule") out.push({ label: c.pinned.includes(e.ref) ? t("Unpin") : t("Pin"), run: () => onSave(togglePinned(c, e.ref)) });
    return out;
  };
  const wide = useMedia("(min-width: 48rem)");
  // Phones: adding things folds away once a fight is under way. Decided once, so it doesn't fold while in use.
  const [toolsOpen] = useState(!combat?.combatants.length);
  const findCondition = (name: string) => registry.all("condition").find((x) => x.name.toLowerCase() === name.toLowerCase() || txName(x).toLowerCase() === name.toLowerCase());
  const prepared = <PreparedFights campaign={c} registry={registry} system={system} onSave={onSave} />;
  const actions = (
    <>
      {!combat?.active && !!combat?.combatants.length && <p className="text-xs text-ink-soft">{t("Players see the fight once you start it.")}</p>}
      <div
        className={cx(
          "flex flex-wrap items-center gap-2 max-md:[&>button]:flex-1",
          // Phones: the turn stays at hand while the list scrolls under it.
          combat?.active && "max-md:sticky max-md:top-[3.25rem] max-md:z-20 max-md:-mx-1 max-md:border-b max-md:border-line max-md:bg-surface max-md:px-1 max-md:py-2",
        )}
      >
        {combat?.active ? (
          <>
            <span className="font-serif text-2xl font-bold max-md:text-xl">{t("Round {n}", { n: combat.round })}</span>
            <Button variant="primary" onClick={() => onSave(nextTurn(c))}>
              {t("Next turn")}
            </Button>
            <Button variant="quiet" className="whitespace-nowrap max-md:px-1" onClick={() => onSave(endCombat(c))}>
              {t("End the fight")}
            </Button>
          </>
        ) : (
          <Button variant="primary" disabled={!combat?.combatants.length} onClick={() => onSave(startCombat(c))}>
            {t("Start the fight")}
          </Button>
        )}
        {combat?.combatants.some((x) => x.initiative === undefined) && (
          <Button
            onClick={() => {
              let next = c;
              for (const x of combat.combatants) if (x.initiative === undefined) next = updateCombatant(next, x.id, { initiative: rollFor(x) });
              onSave(next);
            }}
          >
            <Dices /> {t("Roll initiative for everyone who hasn't")}
          </Button>
        )}
        {missing.length > 0 && (
          <Button
            onClick={() => {
              let next = c;
              for (const p of missing) next = addCombatant(next, partyCombatant(p, system, registry));
              onSave(next);
            }}
          >
            {t("Add the party")}
          </Button>
        )}
      </div>
      {combat && <RoundNews combat={combat} />}
    </>
  );
  const tools = (
    <div className="flex flex-col gap-3 rounded-md border border-line p-3 max-md:border-0 max-md:p-0">
      {c.pinned.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("Pinned rules")}>
          <Pin className="size-4 text-ink-soft" aria-hidden />
          {c.pinned.map((ref) => {
            const e = registry.get(ref);
            return e ? (
              <span key={ref} className="inline-flex items-center rounded-full border border-line bg-sunken text-sm">
                <button type="button" className="rounded-l-full px-2.5 py-0.5 hover:text-indigo" onClick={() => setReading(e)}>
                  {txName(e)}
                </button>
                <button
                  type="button"
                  aria-label={t("Unpin {name}", { name: e.name })}
                  className="rounded-r-full px-1.5 py-0.5 text-ink-soft hover:text-ink"
                  onClick={() => onSave(togglePinned(c, ref))}
                >
                  <X className="size-3" />
                </button>
              </span>
            ) : null;
          })}
        </div>
      )}
      {!!combat?.combatants.length && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
          {t("Conditions and notes go to")}
          <SelectBox size="sm" className="w-auto" aria-label={t("Apply to")} value={targetId} onValueChange={setTarget} options={combat.combatants.map((x) => ({ value: x.id, label: x.name }))} />
          <label className="flex items-center gap-1.5">
            {t("for rounds")}
            <input type="number" min={0} placeholder="∞" className={cx(inputClass, "w-16")} value={length} onChange={(e) => setLength(e.target.value)} />
          </label>
        </div>
      )}
      <LookupPanel registry={registry} kinds={LOOKUP_KINDS.combat} actionsFor={actionsFor} />
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-sm text-ink-soft">
          {t("How many creatures")}
          <input type="number" min={1} max={20} className={cx(inputClass, "w-16")} value={count} onChange={(e) => setCount(e.target.value)} />
        </label>
        <input aria-label={t("Name your own")} placeholder={t("Or name your own")} className={cx(inputClass, "max-w-xs")} value={name} onChange={(e) => setName(e.target.value)} />
        <Button
          disabled={!name.trim()}
          onClick={() => {
            onSave(addCombatant(c, { name: name.trim() }));
            setName("");
          }}
        >
          {t("Add")}
        </Button>
      </div>
    </div>
  );
  const inStore = combat && order.length > 0 && (
    <Disclosure
      summary={
        <span className="text-sm font-medium text-indigo">
          {t("As the fight goes on")}
          {combat.events?.length ? ` (${combat.events.length})` : ""}
        </span>
      }
    >
      <EventsEditor from={combat.round} events={combat.events ?? []} onChange={(events) => onSave({ ...c, combat: { ...combat, events } })} />
    </Disclosure>
  );
  const fighters =
    order.length === 0 ? (
      <p className="text-ink-soft">{t("No one in the fight yet.")}</p>
    ) : (
      <ol className="flex flex-col gap-2">
        {order.map((x) => {
          const isNow = now?.id === x.id;
          const n = Math.max(0, parseInt(amount[x.id] ?? "", 10) || 0);
          return (
            <li
              key={x.id}
              className={cx(
                "group/fighter relative flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 max-md:gap-x-1.5",
                isNow ? "border-indigo bg-indigo-wash/40" : "border-line",
                x.hp === 0 && "opacity-60",
              )}
            >
              <span className="flex items-center gap-1">
                <input
                  type="number"
                  aria-label={t("Initiative of {name}", { name: x.name })}
                  placeholder="–"
                  className={cx(inputClass, "w-16 text-center font-bold max-md:w-12 max-md:px-1")}
                  value={x.initiative ?? ""}
                  onChange={(e) => onSave(updateCombatant(c, x.id, { initiative: e.target.value === "" ? undefined : Math.round(Number(e.target.value) || 0) }))}
                />
                <button
                  type="button"
                  aria-label={t("Roll initiative for {name}", { name: x.name })}
                  title={t("Roll initiative")}
                  className={cx(
                    "grid size-8 place-items-center rounded-full border border-indigo/40 bg-indigo-wash/60 text-indigo hover:border-indigo hover:bg-indigo-wash",
                    x.initiative !== undefined && "max-md:hidden",
                  )}
                  onClick={() => onSave(updateCombatant(c, x.id, { initiative: rollFor(x) }))}
                >
                  <Dices className="size-4" />
                </button>
              </span>
              <span className="flex min-w-[8rem] flex-1 flex-wrap items-center gap-x-2 leading-snug max-md:min-w-0 max-md:basis-[6rem]">
                <button
                  type="button"
                  onClick={() => openOn(x.id, "actions")}
                  title={t("What {name} can do", { name: x.name })}
                  className="text-left font-serif text-lg font-bold [overflow-wrap:anywhere] hover:text-indigo hover:underline"
                >
                  {x.name}
                </button>
                {isNow && (
                  // Phones: the highlighted card and its tactic already say so; only screen readers need the words.
                  <span className="max-md:group-has-[[data-tactic]]/fighter:sr-only">
                    <Badge tone="official">{t("acting now")}</Badge>
                  </span>
                )}
                {x.characterId && <span className="text-xs font-normal text-ink-soft">{t("player")}</span>}
                {x.notes && (
                  <span className="max-w-full truncate text-xs text-ink-soft" title={x.notes}>
                    {x.notes}
                  </span>
                )}
              </span>
              {x.ac !== undefined && (
                <span className="text-sm whitespace-nowrap text-ink-soft">
                  {t("AC")} {x.ac}
                </span>
              )}
              {x.hp !== undefined && (
                <span className="flex flex-wrap items-center gap-1.5 max-md:basis-full">
                  <Heart className="size-4 text-madder" aria-hidden />
                  <strong className="font-serif text-lg">{x.hp}</strong>
                  <span className="text-ink-soft">/ {x.hpMax}</span>
                  <input
                    type="number"
                    min={0}
                    aria-label={t("Amount")}
                    placeholder="0"
                    className={cx(inputClass, "w-16 max-md:min-w-14 max-md:flex-1")}
                    value={amount[x.id] ?? ""}
                    onChange={(e) => setAmount({ ...amount, [x.id]: e.target.value })}
                  />
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={!n}
                    onClick={() => {
                      onSave(hurtCombatant(c, x.id, n));
                      setAmount({ ...amount, [x.id]: "" });
                    }}
                  >
                    {t("Hit")}
                  </Button>
                  <Button
                    size="sm"
                    disabled={!n}
                    onClick={() => {
                      onSave(hurtCombatant(c, x.id, -n));
                      setAmount({ ...amount, [x.id]: "" });
                    }}
                  >
                    {t("Heal")}
                  </Button>
                </span>
              )}
              <Button
                size="sm"
                variant="quiet"
                className="px-2 max-md:hidden"
                aria-label={t("What {name} can do", { name: x.name })}
                title={t("What {name} can do", { name: x.name })}
                onClick={() => openOn(x.id, "actions")}
              >
                <Info />
              </Button>
              <ConditionsInput label={t("Conditions of {name}", { name: x.name })} conditions={x.conditions} onCommit={(list) => onSave(setConditions(c, x.id, list))} />
              <button
                type="button"
                aria-label={t("Remove {name}", { name: x.name })}
                className="grid size-7 place-items-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink"
                onClick={() => onSave(removeCombatant(c, x.id))}
              >
                <X className="size-4" />
              </button>
              {isNow && !x.characterId && <TacticLine campaign={c} foe={x} registry={registry} round={combat?.round ?? 1} onOpen={() => openOn(x.id, "tactics")} />}
              {x.conditions.length > 0 && (
                <span className="flex basis-full flex-wrap gap-1.5">
                  {x.conditions.map((name) => {
                    const def = findCondition(name);
                    const end = x.conditionEnds[name];
                    const label = `${name}${end ? `, ${t("until round {n}", { n: end })}` : ""}`;
                    return def ? (
                      <button
                        key={name}
                        type="button"
                        className="rounded-full border border-line bg-sunken px-2.5 py-0.5 text-xs hover:border-indigo hover:text-indigo"
                        title={t("Read the rules")}
                        onClick={() => setReading(def)}
                      >
                        {label}
                      </button>
                    ) : (
                      <span key={name} className="rounded-full border border-line px-2.5 py-0.5 text-xs text-ink-soft">
                        {label}
                      </span>
                    );
                  })}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    );
  return (
    <div className="flex flex-col gap-4">
      {wide ? (
        <>
          {prepared}
          {actions}
          {tools}
          {inStore}
          {fighters}
        </>
      ) : (
        // Who's fighting comes first; setting up comes after it.
        <>
          {actions}
          {order.length > 0 && fighters}
          <Disclosure open={toolsOpen} summary={<span className="font-medium text-indigo">{t("Add creatures, conditions and notes")}</span>}>
            {tools}
          </Disclosure>
          {inStore}
          {prepared}
        </>
      )}
      <FighterSheet start={fighterTab} campaign={c} fighter={combat?.combatants.find((x) => x.id === openFighter)} registry={registry} onSave={onSave} onClose={() => setOpenFighter(null)} />
      <Dialog open={!!reading} onOpenChange={(o) => !o && setReading(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogTitle className="sr-only">{reading && txName(reading)}</DialogTitle>
          <DialogDescription className="sr-only">{t("Rules text from {source}.", { source: reading ? registry.packName(reading.packId) : "" })}</DialogDescription>
          {reading && <EntityDetail e={reading} registry={registry} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Players' view of the fight: whose turn it is. */
export function CombatBanner({ campaign, characterId }: { campaign?: Campaign; characterId: string }) {
  const combat = campaign?.combat;
  const now = currentCombatant(combat);
  if (!combat?.active || !now) return null;
  const mine = now.characterId === characterId;
  return (
    <Note tone={mine ? "warn" : undefined}>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <strong>{t("Round {n}", { n: combat.round })}</strong>
        {mine ? t("It's your turn!") : t("{name} is acting.", { name: now.name })}
        <span className="text-sm text-ink-soft">{t("Next: {name}", { name: turnOrder(combat)[(combat.turn + 1) % combat.combatants.length]?.name ?? "" })}</span>
      </span>
    </Note>
  );
}

// ---------- character check ----------

/** GM only: what looks unfinished or off about each party member. */
export function PartyCheck({ campaign: c, registry }: { campaign: Campaign; registry: ContentRegistry }) {
  const rows = useMemo(() => c.party.map((p) => ({ p, issues: characterIssues(p, registry, c) })), [c, registry]);
  const flagged = rows.filter((r) => r.issues.length > 0);
  if (c.party.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h4 className="font-serif text-lg font-bold">{t("Character check")}</h4>
      {flagged.length === 0 ? (
        <p className="text-sm text-ink-soft">{t("Every character is finished and nothing looks off.")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {flagged.map(({ p, issues }) => (
            <li key={p.id} className="rounded-lg border border-line px-3 py-2">
              <p className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="size-4 text-gold" aria-hidden /> {p.name}
              </p>
              <ul className="mt-1 list-disc pl-6 text-sm">
                {issues.map((i, k) => (
                  <li key={k} className={i.severity === "todo" ? "text-ink" : "text-ink-soft"}>
                    {i.text}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** A comma-separated conditions field. It keeps its own draft while typing, so a trailing comma or space
 *  survives until the field loses focus (or Enter), and only then commits the cleaned-up list. */
function ConditionsInput({ label, conditions, onCommit }: { label: string; conditions: string[]; onCommit: (list: string[]) => void }) {
  const joined = conditions.join(", ");
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const list = draft
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    setDraft(null);
    if (list.join(", ") !== joined) onCommit(list);
  };
  return (
    <input
      aria-label={label}
      placeholder={t("Conditions")}
      className={cx(inputClass, "w-36 text-sm max-md:min-w-0 max-md:flex-1")}
      value={draft ?? joined}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
    />
  );
}
