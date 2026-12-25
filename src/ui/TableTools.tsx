import { useEffect, useMemo, useRef, useState } from "react";
import { MentionText } from "./mentions";
import { MentionArea } from "./mentions";
import { AlertTriangle, ChevronRight, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { handoutsFor, type Campaign, type Handout } from "../core/campaign";
import { addStashItem, characterIssues, currentCombatant, giveGold, giveItem, splitGold, removeStashItem, setStashGold, turnOrder, unclaimedGifts, claimGifts } from "../core/campaignTools";
import { markArrived } from "./arrived";
import type { Character } from "../core/character";
import { stashItemToItem, handoutToLoreEntry } from "../core/bridge";
import type { Pack } from "../core/schema";
import type { StoredPack } from "../storage/db";
import { SaveToPack } from "./Bridge";
import { toast } from "sonner";
import { giftNews } from "../core/notifications";
import { notify } from "./notifications";
import type { ContentRegistry } from "../core/registry";
import { Badge, Button, cx, Disclosure, Field, inputClass, Note, Paged, SelectBox } from "./kit";
import { entityToHandout, itemToStash } from "../core/bridge";
import { LOOKUP_KINDS, LookupPanel } from "./Lookup";
import { ask } from "./confirm";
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
  const sharing = c.party.filter((p) => p.status === "active").map((p) => p.id);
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
            {c.stash.gp >= sharing.length && sharing.length > 1 && (
              <Button variant="quiet" onClick={() => onSave(splitGold(c, sharing))}>
                {t("Split evenly ({n} gp each)", { n: Math.floor(c.stash.gp / sharing.length) })}
              </Button>
            )}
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
