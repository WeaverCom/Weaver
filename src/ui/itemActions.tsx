/** What a character does with something they carry: use it up, give it to someone in the party, sell it or drop it. */
import { useState } from "react";
import { Dices, EllipsisVertical } from "lucide-react";
import { toast } from "sonner";
import type { Campaign, Shop } from "../core/campaign";
import type { Character, InventoryEntry } from "../core/character";
import { takeOut } from "../core/equipment";
import { isUsedUp, itemUse, spendItem, type ItemUse } from "../core/itemUse";
import { inventoryItem } from "../core/modifiers";
import { boardOf, nameWithNickname, send } from "../core/party";
import { consumeItem, currentHp } from "../core/play";
import type { ContentRegistry } from "../core/registry";
import { offerFor, priceText, sellFor } from "../core/shops";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { getLocale, list, t, tn } from "@/i18n";
import { txName } from "@/i18n/content";
import { rollDice } from "./DiceTray";
import { Button, Field, inputClass, SelectBox } from "./kit";
import { TypedRoll } from "./typedRoll";

/** Rounds as people say them: "3 rounds", "10 min", "1 h". */
export const lengthText = (rounds: number) =>
  rounds < 10 ? tn(rounds, "{n} round", "{n} rounds") : rounds < 600 ? t("{n} min", { n: Math.ceil(rounds / 10) }) : t("{n} h", { n: Math.ceil(rounds / 60) / 10 });

/** A carried item's name in the interface language; one the player gave it stays as typed. */
function entryName(e: InventoryEntry, registry: ContentRegistry): string {
  const { def, name } = inventoryItem(e, registry);
  return !e.name && def ? txName(def) : name;
}

/** Gold, with silver and copper as decimals. What's being typed stays as typed. */
export function PriceInput({ cp, onChange }: { cp: number; onChange: (cp: number) => void }) {
  const [text, setText] = useState(String(cp / 100));
  const read = (v: string) => Math.min(10_000_000_000, Math.max(0, Math.round((Number(v) || 0) * 100)));
  return (
    <input
      type="number"
      min={0}
      step="any"
      className={inputClass}
      value={read(text) === cp ? text : String(cp / 100)}
      onChange={(e) => {
        setText(e.target.value);
        onChange(read(e.target.value));
      }}
    />
  );
}

const saveText = (use: ItemUse) => (use.save ? t("{ability} save, DC {dc}", { ability: use.save.ability.toUpperCase(), dc: use.save.dc }) : "");

/** What using it did, in a few words. Empty when all there is to say is that it's gone. */
function said(before: Character, after: Character, use: ItemUse, registry: ContentRegistry): string {
  const parts = [
    use.does?.what === "heal" && t("{n} hit points back", { n: currentHp(after, registry).current - currentHp(before, registry).current }),
    use.does?.what === "temp" && t("{n} temporary hit points", { n: after.play.hpTemp }),
    use.lasts && (use.lasts.rounds ? t("on you for {time}", { time: lengthText(use.lasts.rounds) }) : t("on you until you end it")),
  ].filter((x): x is string => !!x);
  return list(parts);
}

const YOU = "__you__";

/** Uses one up. With dice in what it does, it asks for the roll first: Weaver's, or the player's own dice. */
function useItemUse(c: Character, e: InventoryEntry, registry: ContentRegistry, onChange: (c: Character) => void) {
  const [open, setOpen] = useState(false);
  const use = itemUse(c, e, registry);
  const finish = (rolled?: number) => {
    const next = spendItem(c, e.id, registry, rolled);
    setOpen(false);
    onChange(next);
    // Play has just said "Used Potion of Healing (2 left)" (announceToPlayer): what it did takes that pop-up's place.
    const used = next.log.filter((x) => x.kind === "resource").at(-1);
    const did = said(c, next, use, registry);
    const name = entryName(e, registry);
    if (used && (did || use.save)) toast(did ? `${name}: ${did}` : t("Used {name} ({left} left)", { name, left: used.left ?? 0 }), { id: `play-${used.id}`, description: saveText(use) || undefined });
  };
  const start = () => (use.does?.formula.terms.length ? setOpen(true) : finish(use.does?.formula.modifier));
  return { use, open, setOpen, start, finish };
}

function UseDialog({
  c,
  e,
  registry,
  allies,
  onChange,
  using,
}: {
  c: Character;
  e: InventoryEntry;
  registry: ContentRegistry;
  allies: Ally[];
  onChange: (c: Character) => void;
  using: ReturnType<typeof useItemUse>;
}) {
  const [who, setWho] = useState(YOU);
  const { use, open, setOpen, finish } = using;
  const name = entryName(e, registry);
  const does = use.does;
  if (!does) return null;
  const formula = does.formula;
  const most = formula.terms.reduce((n, x) => n + x.count * x.die, formula.modifier);
  const least = formula.terms.reduce((n, x) => n + x.count, formula.modifier);
  const took = (total: number) => {
    if (does.what !== "heal" || who === YOU) return finish(total);
    // Fed to someone else: the healing goes to them, through the party.
    setOpen(false);
    onChange(send(consumeItem(c, e.id, registry), { to: who, kind: "heal", amount: total, text: name }));
    toast(t("Sent. It arrives once your GM's Weaver syncs."));
  };
  const label = {
    heal: t("Heal {dice}", { dice: does.text }),
    temp: t("Roll {dice}", { dice: does.text }),
    hurt: t("Damage {dice}", { dice: does.text }),
    deal: t("Damage {dice}", { dice: does.text }),
  }[does.what];
  const about = { heal: "", temp: t("Temporary hit points"), hurt: t("You take this damage."), deal: "" }[does.what];
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle className="font-serif text-xl">{t("Use {name}", { name })}</DialogTitle>
        <DialogDescription className={about || use.save ? undefined : "sr-only"}>{[about, saveText(use)].filter(Boolean).join(" ") || label}</DialogDescription>
        {does.what === "heal" && allies.length > 0 && (
          <Field label={t("Who is it for?")}>
            <SelectBox value={who} onValueChange={setWho} options={[{ value: YOU, label: c.name }, ...allies.map((a) => ({ value: a.id, label: a.name }))]} />
          </Field>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="primary"
            onClick={() => {
              const total = rollDice(does.what === "heal" ? t("{name}: healing", { name }) : does.what === "temp" ? name : t("{name}: damage", { name }), formula);
              if (does.what === "deal") finish();
              else took(total ?? 0);
            }}
          >
            <Dices aria-hidden /> {label}
            {does.type && ` ${t(does.type)}`}
          </Button>
          {does.what === "deal" ? (
            <Button onClick={() => finish()}>{t("Use without rolling")}</Button>
          ) : (
            <TypedRoll label={t("Your total for {dice}", { dice: does.text })} min={least} max={most} onUse={took} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface Ally {
  id: string;
  name: string;
}
/** Where something carried goes. A sale without a shop is to anyone else. The player types the price agreed, unless it's `fixed`. */
export type PartWith = { give: Ally } | { sell?: Pick<Shop, "id" | "name" | "buys">; fixed?: boolean } | "drop";

/** Asks how many (and for how much), then hands it over. */
export function PartWithDialog({
  c,
  e,
  to,
  registry,
  onChange,
  onClose,
}: {
  c: Character;
  e: InventoryEntry;
  to: PartWith;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("1");
  const name = entryName(e, registry);
  const give = to !== "drop" && "give" in to ? to.give : undefined;
  const shop = to !== "drop" && "sell" in to ? to.sell : undefined;
  const selling = to !== "drop" && !give;
  const priced = to !== "drop" && "sell" in to && !to.fixed;
  const [each, setEach] = useState(() => offerFor(shop ?? { buys: 50 }, e, registry));
  const n = Math.floor(Number(typed));
  const ok = n >= 1 && n <= e.quantity && (!selling || each > 0);
  const go = () => {
    if (!ok) return;
    if (give) {
      onChange(send(c, { to: give.id, kind: "item", itemId: e.id, quantity: n, itemName: inventoryItem(e, registry).name }));
      toast(t("Sent. It arrives once your GM's Weaver syncs."));
    } else if (selling) {
      const next = sellFor(c, e.id, n, each, shop?.id);
      if (next) onChange(next);
    } else onChange({ ...c, inventory: takeOut(c.inventory, e.id, n), updatedAt: new Date().toISOString() });
    onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form
          className="flex flex-col gap-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            go();
          }}
        >
          <DialogTitle className="pr-6 font-serif text-xl">
            {give
              ? t("Give {name} to {who}?", { name, who: give.name })
              : shop
                ? t("Sell {name} to {shop}?", { name, shop: shop.name })
                : selling
                  ? t("Sell {name}?", { name })
                  : t("Drop {name}?", { name })}
          </DialogTitle>
          {(e.quantity > 1 || priced) && (
            <div className="flex flex-wrap items-end gap-3">
              {e.quantity > 1 && (
                <>
                  <Field label={t("How many")} className="w-24">
                    <input type="number" min={1} max={e.quantity} className={inputClass} value={typed} onChange={(ev) => setTyped(ev.target.value)} />
                  </Field>
                  <Button type="button" onClick={() => setTyped(String(e.quantity))}>
                    {t("All {n}", { n: e.quantity })}
                  </Button>
                </>
              )}
              {priced && (
                <Field label={t("Price each, in gold")} className="w-36">
                  <PriceInput cp={each} onChange={setEach} />
                </Field>
              )}
            </div>
          )}
          <DialogDescription>
            {give
              ? t("They can take it or turn it down.")
              : selling
                ? ok
                  ? t("{seller} gets {price}.", { seller: c.name, price: priceText(each * n, getLocale()) })
                  : t("Set a price.")
                : t("It leaves your equipment.")}
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="quiet" onClick={onClose}>
              {t("Cancel")}
            </Button>
            <Button type="submit" variant={to === "drop" ? "danger" : "primary"} disabled={!ok}>
              {give ? t("Give") : selling ? t("Sell") : t("Drop")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** An inventory row's buttons: Use, for what's used up, and a menu with where else it can go. */
export function ItemActions({ c, e, registry, campaign, onChange }: { c: Character; e: InventoryEntry; registry: ContentRegistry; campaign?: Campaign; onChange: (c: Character) => void }) {
  const [to, setTo] = useState<PartWith>();
  const using = useItemUse(c, e, registry, onChange);
  const name = entryName(e, registry);
  const { def } = inventoryItem(e, registry);
  const usedUp = isUsedUp(c, e, registry);
  const allies: Ally[] = campaign ? boardOf(campaign).members.flatMap((m) => (m.id === c.id ? [] : [{ id: m.id, name: nameWithNickname(m) }])) : [];
  const shops = (campaign?.shops ?? []).flatMap((s) => {
    const cp = s.open ? offerFor(s, e, registry) : 0;
    return cp ? [{ shop: s, cp }] : [];
  });
  return (
    <>
      {usedUp && (
        <Button size="sm" aria-label={t("Use {name}", { name })} onClick={using.start}>
          {t("Use")}
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={t("More for {name}", { name })}
            className="grid size-7 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-sunken hover:text-ink data-[state=open]:bg-sunken max-md:size-8"
          >
            <EllipsisVertical aria-hidden className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-44">
          {!usedUp && !def?.weapon && !def?.armor && <DropdownMenuItem onSelect={using.start}>{t("Use one up")}</DropdownMenuItem>}
          {allies.length > 0 && <DropdownMenuLabel>{t("Give to")}</DropdownMenuLabel>}
          {allies.map((a) => (
            <DropdownMenuItem key={a.id} onSelect={() => setTo({ give: a })}>
              {a.name}
            </DropdownMenuItem>
          ))}
          {shops.length > 0 && <DropdownMenuLabel>{t("Sell to")}</DropdownMenuLabel>}
          {shops.map(({ shop, cp }) => (
            <DropdownMenuItem key={shop.id} onSelect={() => setTo({ sell: shop, fixed: campaign?.rules.haggling === "gm" })}>
              {shop.name} <DropdownMenuShortcut className="tracking-normal">{priceText(cp, getLocale())}</DropdownMenuShortcut>
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onSelect={() => setTo({ sell: undefined })}>{shops.length ? t("Someone else…") : t("Sell…")}</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setTo("drop")}>
            {t("Drop…")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <UseDialog c={c} e={e} registry={registry} allies={allies} onChange={onChange} using={using} />
      {to && <PartWithDialog c={c} e={e} to={to} registry={registry} onChange={onChange} onClose={() => setTo(undefined)} />}
    </>
  );
}
