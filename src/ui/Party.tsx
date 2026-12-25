/**
 * The party among themselves (core/party.ts): the Party page of a campaign's notebook section (party
 * members, what you call them and how you feel about them, what's waiting for you, what you sent), and the
 * strip in Play (what's waiting, and quick help for an ally). Everything travels through the GM's device.
 */
import { useEffect, useRef, useState } from "react";
import { Check, Coins, Eye, EyeOff, Gift, HandHelping, HeartPlus, Mail, Package, Sparkles, Undo2, Users, X } from "lucide-react";
import type { Campaign, PartyBoard } from "../core/campaign";
import type { Character, Offer, PartyShare } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import { answer, bondOf, boardOf, canRecall, inbox, nameWithNickname, recall, send, setBond, settle, type NewOffer } from "../core/party";
import { Badge, Button, cx, inputClass, SelectBox } from "./kit";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { MentionArea, MentionText } from "./mentions";
import { toast } from "sonner";
import { t } from "@/i18n";

const shareOptions = () => [
  { value: "gm", label: t("Only me and the GM") },
  { value: "them", label: t("Them too") },
  { value: "party", label: t("Whole party") },
];

const memberName = (board: PartyBoard, id: string) => {
  const m = board.members.find((x) => x.id === id);
  return m ? nameWithNickname(m) : t("Someone who left the party");
};

const itemLabel = (o: Offer) => `${o.item?.name || t("Item")}${(o.item?.quantity ?? 1) > 1 ? ` × ${o.item?.quantity}` : ""}`;

/** What an offer is, in a few words. */
function offerText(o: Offer): string {
  switch (o.kind) {
    case "item":
      return itemLabel(o);
    case "gold":
      return t("{n} gold pieces", { n: o.gp ?? 0 });
    case "heal":
      return t("{n} hit points of healing", { n: o.amount ?? 0 });
    case "inspiration":
      return t("Heroic Inspiration");
    case "help":
      return t("The Help action: advantage on your next check or attack");
    default:
      return t("A note");
  }
}

const OFFER_ICONS = { note: Mail, item: Package, gold: Coins, heal: HeartPlus, inspiration: Sparkles, help: HandHelping } as const;

/** Settles what this character sent once the answers are on the board, and says what came of it. */
export function useOffersSettle(c: Character, campaign: Campaign | undefined, onChange: (c: Character) => void) {
  const board = campaign ? boardOf(campaign) : undefined;
  const key = board ? board.answered.map((a) => `${a.by}|${a.id}`).join(",") : "";
  const done = useRef("");
  useEffect(() => {
    if (!board || !c.party.outbox.length || done.current === `${c.id}:${key}`) return;
    done.current = `${c.id}:${key}`;
    const next = settle(c, board);
    if (next === c) return;
    const gone = c.party.outbox.filter((o) => !next.party.outbox.some((x) => x.id === o.id));
    onChange(next);
    for (const o of gone) {
      const took = board.answered.find((a) => a.by === o.to && a.id === o.id)?.accepted;
      const who = memberName(board, o.to);
      if (o.kind === "item" || o.kind === "gold")
        toast(took ? t("{name} took {what}.", { name: who, what: offerText(o) }) : t("{name} turned down {what}. It's back with you.", { name: who, what: offerText(o) }));
    }
  }, [key, board, c, onChange]);
}

/** Offers waiting for this character: take them or turn them down. */
export function Inbox({ c, board, registry, onChange, compact }: { c: Character; board: PartyBoard; registry: ContentRegistry; onChange: (c: Character) => void; compact?: boolean }) {
  const waiting = inbox(c, board);
  if (!waiting.length) return compact ? null : <p className="text-sm text-ink-soft">{t("Nothing waiting for you.")}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {waiting.map((o) => {
        const Icon = OFFER_ICONS[o.kind];
        const plain = o.kind === "note" || o.kind === "help";
        return (
          <li key={o.id} className="flex flex-wrap items-start gap-2 rounded-lg border border-gold/50 bg-gold-wash/30 px-3 py-2">
            <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-gold" />
            <div className="min-w-0 flex-1 basis-44">
              <p className="text-sm">
                <span className="font-semibold">{memberName(board, o.from)}</span>
                {": "}
                {offerText(o)}
              </p>
              {o.text && <MentionText text={o.text} className="block font-serif" />}
            </div>
            <span className="flex gap-1">
              <Button size="sm" variant="primary" onClick={() => onChange(answer(c, o, true, registry))}>
                <Check /> {plain ? t("Got it") : t("Take")}
              </Button>
              {!plain && (
                <Button size="sm" variant="quiet" onClick={() => onChange(answer(c, o, false, registry))}>
                  <X /> {t("Turn down")}
                </Button>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Sends something to a party member: a note, an item, gold, healing, inspiration, or the Help action. */
function SendMenu({ c, to, registry, onChange, label }: { c: Character; to: string; registry: ContentRegistry; onChange: (c: Character) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Offer["kind"]>("note");
  const [text, setText] = useState("");
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [gp, setGp] = useState(1);
  const [amount, setAmount] = useState(1);
  const items = c.inventory.filter((e) => e.quantity > 0);
  const nameOf = (id: string) => {
    const e = items.find((x) => x.id === id);
    return e ? e.name || (e.ref ? registry.get(e.ref)?.name : "") || t("Item") : "";
  };
  const go = () => {
    const pick = itemId || items[0]?.id || "";
    const o: NewOffer = { to, kind, text: text.trim(), itemId: pick, quantity, itemName: nameOf(pick), gp, amount };
    const next = send(c, o);
    if (next === c) return toast(t("There isn't that much to give."));
    onChange(next);
    setOpen(false);
    setText("");
    toast(t("Sent. It arrives once your GM's Weaver syncs."));
  };
  const kinds: [Offer["kind"], string][] = [
    ["note", t("Note")],
    ["item", t("Item")],
    ["gold", t("Gold")],
    ["heal", t("Heal")],
    ["inspiration", t("Inspiration")],
    ["help", t("Help")],
  ];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="quiet">
          <Gift /> {label ?? t("Send")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-80 flex-col gap-2 text-sm">
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={t("What to send")}>
          {kinds.map(([k, l]) => (
            <Button key={k} size="sm" variant={kind === k ? "primary" : "quiet"} role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>
              {l}
            </Button>
          ))}
        </div>
        {kind === "item" &&
          (items.length ? (
            <div className="flex gap-2">
              <SelectBox
                className="flex-1"
                aria-label={t("Item")}
                value={itemId || items[0].id}
                onValueChange={setItemId}
                options={items.map((e) => ({ value: e.id, label: `${nameOf(e.id)}${e.quantity > 1 ? ` (${e.quantity})` : ""}` }))}
              />
              <input type="number" min={1} className={cx(inputClass, "w-16")} aria-label={t("How many")} value={quantity} onChange={(e) => setQuantity(Number(e.target.value) || 1)} />
            </div>
          ) : (
            <p className="text-ink-soft">{t("Nothing in your inventory to give.")}</p>
          ))}
        {kind === "gold" && (
          <label className="flex items-center gap-2">
            <input type="number" min={1} className={cx(inputClass, "w-24")} aria-label={t("Gold pieces")} value={gp} onChange={(e) => setGp(Number(e.target.value) || 0)} />
            {t("of your {n} gp", { n: c.coins.gp })}
          </label>
        )}
        {kind === "heal" && (
          <label className="flex items-center gap-2">
            <input type="number" min={1} className={cx(inputClass, "w-20")} aria-label={t("Hit points")} value={amount} onChange={(e) => setAmount(Number(e.target.value) || 0)} />
            {t("hit points")}
          </label>
        )}
        <MentionArea
          className={cx(inputClass, "font-serif")}
          rows={3}
          aria-label={t("Message")}
          placeholder={t("A few words (optional for anything but a note).")}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button size="sm" variant="primary" className="self-end" disabled={(kind === "note" && !text.trim()) || (kind === "item" && !items.length)} onClick={go}>
          {t("Send")}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

/** What the character sent that hasn't been answered yet. */
function Outbox({ c, board, onChange }: { c: Character; board: PartyBoard; onChange: (c: Character) => void }) {
  if (!c.party.outbox.length) return null;
  return (
    <section className="flex flex-col gap-1.5">
      <h4 className="text-sm font-semibold">{t("On its way")}</h4>
      <ul className="flex flex-col gap-1">
        {c.party.outbox.map((o) => (
          <li key={o.id} className="flex items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate">
              {memberName(board, o.to)}, {offerText(o)}
            </span>
            {canRecall(o) ? (
              <Button size="sm" variant="quiet" className="px-2" aria-label={t("Call back")} title={t("Call back")} onClick={() => onChange(recall(c, o.id))}>
                <Undo2 />
              </Button>
            ) : (
              <Badge>{t("waiting")}</Badge>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One party member: what you call them, how you feel about them (each shared as you choose), and Send. */
function Member({ c, board, id, registry, onChange, showCalled }: { c: Character; board: PartyBoard; id: string; registry: ContentRegistry; onChange: (c: Character) => void; showCalled: boolean }) {
  const m = board.members.find((x) => x.id === id)!;
  const b = bondOf(c, id);
  const set = (patch: Parameters<typeof setBond>[2]) => onChange(setBond(c, id, patch));
  // What the others call this member, as far as this character may see.
  const others = board.bonds.filter((x) => x.to === id && x.from !== c.id && x.nickname && (x.nickname.audience === "party" || x.to === c.id));
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-line p-3">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate font-serif text-lg font-bold">{nameWithNickname(m)}</p>
        <SendMenu c={c} to={id} registry={registry} onChange={onChange} />
      </div>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <input
          className={inputClass}
          aria-label={t("What you call {name}", { name: m.name })}
          placeholder={t("What you call them")}
          value={b.nickname}
          onChange={(e) => set({ nickname: e.target.value })}
        />
        <SelectBox size="sm" aria-label={t("Who sees what you call them")} value={b.nicknameShare} onValueChange={(v) => set({ nicknameShare: v as PartyShare })} options={shareOptions()} />
        <input
          className={inputClass}
          aria-label={t("How you feel about {name}", { name: m.name })}
          placeholder={t("How you feel: trusts, rival…")}
          value={b.label}
          onChange={(e) => set({ label: e.target.value })}
        />
        <SelectBox size="sm" aria-label={t("Who sees how you feel")} value={b.share} onValueChange={(v) => set({ share: v as PartyShare })} options={shareOptions()} />
      </div>
      <MentionArea
        className={cx(inputClass, "font-serif")}
        rows={2}
        aria-label={t("Notes about {name}", { name: m.name })}
        placeholder={t("Notes (shared like how you feel)")}
        value={b.note}
        onChange={(e) => set({ note: e.target.value })}
      />
      {showCalled && others.length > 0 && (
        <p className="text-xs text-ink-soft">{others.map((x) => t("{who} calls them “{nick}”", { who: memberName(board, x.from), nick: x.nickname!.text })).join(", ")}</p>
      )}
    </li>
  );
}

/** The Party page of a campaign's notebook section. */
export function PartyPage({ c, campaign, registry, onChange }: { c: Character; campaign?: Campaign; registry: ContentRegistry; onChange: (c: Character) => void }) {
  // What the others call you can spoil a surprise or tempt metagaming: hidden until asked.
  const [showCalled, setShowCalled] = useState(false);
  if (!campaign) return <p className="text-ink-soft">{t("Join a campaign to see your party here.")}</p>;
  const board = boardOf(campaign);
  const others = board.members.filter((m) => m.id !== c.id);
  const calledMe = board.bonds.filter((x) => x.to === c.id && x.from !== c.id && x.nickname);
  return (
    <div className="flex flex-col gap-4">
      <Inbox c={c} board={board} registry={registry} onChange={onChange} />
      <Outbox c={c} board={board} onChange={onChange} />
      {others.length === 0 ? (
        <p className="flex items-center gap-2 text-ink-soft">
          <Users aria-hidden className="size-4" /> {t("Your party shows here once your GM's Weaver shares the campaign.")}
        </p>
      ) : (
        <ul className="grid gap-3 xl:grid-cols-2">
          {others.map((m) => (
            <Member key={m.id} c={c} board={board} id={m.id} registry={registry} onChange={onChange} showCalled={showCalled} />
          ))}
        </ul>
      )}
      <section className="flex flex-col gap-1.5">
        <Button size="sm" variant="quiet" className="self-start" aria-pressed={showCalled} onClick={() => setShowCalled(!showCalled)}>
          {showCalled ? <EyeOff /> : <Eye />} {showCalled ? t("Hide what others call you") : t("Show what others call you")}
        </Button>
        {showCalled &&
          (calledMe.length ? (
            <p className="text-sm">{calledMe.map((x) => t("{who} calls you “{nick}”", { who: memberName(board, x.from), nick: x.nickname!.text })).join(", ")}</p>
          ) : (
            <p className="text-sm text-ink-soft">{t("Nobody shared a nickname for you.")}</p>
          ))}
      </section>
    </div>
  );
}

/** Play: what's waiting for the character, and quick help for an ally (heal, inspire, help, send). */
export function PartyStrip({ c, campaign, registry, onChange }: { c: Character; campaign?: Campaign; registry: ContentRegistry; onChange: (c: Character) => void }) {
  if (!campaign) return null;
  const board = boardOf(campaign);
  const allies = board.members.filter((m) => m.id !== c.id);
  const waiting = inbox(c, board);
  if (!allies.length && !waiting.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <Inbox c={c} board={board} registry={registry} onChange={onChange} compact />
      {allies.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="flex items-center gap-1 text-sm text-ink-soft">
            <Users aria-hidden className="size-4" /> {t("Allies")}
          </span>
          {allies.map((m) => (
            <SendMenu key={m.id} c={c} to={m.id} registry={registry} onChange={onChange} label={m.nickname || m.name} />
          ))}
        </div>
      )}
    </div>
  );
}
