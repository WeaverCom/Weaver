/** Shops (core/shops.ts): the GM's side, where shelves are filled and shops opened, and the players', where they buy. */
import { useState } from "react";
import { Plus, Store, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Campaign, Shop, ShopItem } from "../core/campaign";
import type { Character } from "../core/character";
import type { ContentRegistry, IndexedEntity } from "../core/registry";
import { addShop, buy, leftOnShelf, offerFor, priceText, purseCp, removeShop, sell, shelfItem, soldCounts, updateShop } from "../core/shops";
import { priceShare } from "../core/standing";
import { ask } from "./confirm";
import { Switch } from "@/components/ui/switch";
import { Badge, Button, cx, Disclosure, Field, inputClass, SelectBox } from "./kit";
import { LookupPanel } from "./Lookup";
import { MentionArea, MentionText } from "./mentions";
import { t } from "@/i18n";
import { txName } from "@/i18n/content";

const NOBODY = "__none__";

export function ShopsEditor({ campaign: c, registry, onSave }: { campaign: Campaign; registry: ContentRegistry; onSave: (c: Campaign) => void }) {
  const [openId, setOpenId] = useState(c.shops[0]?.id);
  const [name, setName] = useState("");
  const shop = c.shops.find((s) => s.id === openId) ?? c.shops[0];
  const sold = soldCounts({ sold: [] }, c.party);
  // Those whose feelings for the party the GM follows (Calendar, While they're away).
  const owners = c.standings.flatMap((s) => {
    const entry = c.lore.entries.find((e) => e.id === s.entryId);
    return entry ? [{ value: entry.id, label: entry.name }] : [];
  });
  const set = (patch: Partial<Shop>) => shop && onSave(updateShop(c, shop.id, patch));
  const setItem = (id: string, patch: Partial<ShopItem>) => shop && set({ items: shop.items.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const create = () => {
    const r = addShop(c, t("New shop"));
    onSave(r.campaign);
    setOpenId(r.id);
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {c.shops.map((s) => (
          <Button key={s.id} size="sm" variant={s.id === shop?.id ? "primary" : "secondary"} aria-pressed={s.id === shop?.id} onClick={() => setOpenId(s.id)}>
            <Store /> {s.name}
            {s.open && <span className="text-xs opacity-80">{t("open")}</span>}
          </Button>
        ))}
        <Button size="sm" variant={c.shops.length ? "quiet" : "primary"} onClick={create}>
          <Plus /> {t("New shop")}
        </Button>
      </div>
      {!shop && <p className="text-ink-soft">{t("Fill a shop's shelves, then open it: your players buy from their own device.")}</p>}
      {shop && (
        <section aria-label={shop.name} className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <input
              aria-label={t("Name")}
              className={cx(inputClass, "min-w-[min(12rem,100%)] flex-1 font-serif text-xl font-bold")}
              value={shop.name}
              onChange={(e) => set({ name: e.target.value || shop.name })}
            />
            <label className="flex items-center gap-2 text-sm font-medium">
              <Switch checked={shop.open} onCheckedChange={(open) => set({ open })} /> {t("Open to players")}
            </label>
          </div>
          {owners.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-ink-soft">{t("Whose shop it is")}</span>
              <SelectBox
                size="sm"
                className="w-auto max-w-full"
                aria-label={t("Whose shop it is")}
                value={owners.some((o) => o.value === shop.entryId) ? shop.entryId! : NOBODY}
                onValueChange={(v) => set({ entryId: v === NOBODY ? undefined : v })}
                options={[{ value: NOBODY, label: t("Nobody in particular") }, ...owners]}
              />
              {priceShare(c, shop) !== 100 && <span>{t("The party pays {n}% of these prices.", { n: priceShare(c, shop) })}</span>}
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <span className="text-ink-soft">{t("Buys from the party at")}</span>
            <input
              type="number"
              min={0}
              max={100}
              className={cx(inputClass, "w-18 py-1")}
              title={t("0: it doesn't buy.")}
              value={shop.buys}
              onChange={(e) => set({ buys: Math.min(100, Math.max(0, Math.round(Number(e.target.value) || 0))) })}
            />
            %
          </label>
          <MentionArea
            rows={2}
            aria-label={t("Description")}
            className={cx(inputClass, "font-serif")}
            placeholder={t("What the players see as they walk in…")}
            value={shop.description}
            onChange={(e) => set({ description: e.target.value })}
          />
          <ul className="divide-y divide-line rounded-lg border border-line">
            {shop.items.length === 0 && <li className="px-3 py-3 text-sm text-ink-soft">{t("The shelves are empty.")}</li>}
            {shop.items.map((x) => (
              <li key={x.id} className="flex flex-wrap items-end gap-2 px-3 py-2">
                <Field label={t("Item")} className="min-w-[min(12rem,100%)] flex-1">
                  <input className={inputClass} value={x.name} onChange={(e) => setItem(x.id, { name: e.target.value || x.name })} />
                </Field>
                <Field label={t("Price (gp)")} className="w-24">
                  <PriceInput cp={x.priceCp} onChange={(priceCp) => setItem(x.id, { priceCp })} />
                </Field>
                <Field label={t("In stock")} className="w-20">
                  <input
                    type="number"
                    min={0}
                    className={inputClass}
                    placeholder="∞"
                    title={t("Empty: it never runs out.")}
                    value={x.stock ?? ""}
                    onChange={(e) => setItem(x.id, { stock: e.target.value === "" ? undefined : Math.min(1_000_000, Math.max(0, Math.round(Number(e.target.value) || 0))) })}
                  />
                </Field>
                <span className="w-16 pb-2 text-sm text-ink-soft">{t("{n} sold", { n: sold.get(x.id) ?? 0 })}</span>
                <button
                  type="button"
                  aria-label={t("Remove {name}", { name: x.name })}
                  className="mb-1 grid size-8 place-items-center rounded-md text-ink-soft hover:bg-sunken hover:text-ink"
                  onClick={() => set({ items: shop.items.filter((y) => y.id !== x.id) })}
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          <Disclosure summary={<span className="text-sm font-medium text-indigo">{t("Add an item from the compendium")}</span>}>
            <LookupPanel
              registry={registry}
              kinds={["item"]}
              actionsFor={(e) => [
                {
                  label: t("Put on the shelf"),
                  run: () => {
                    set({ items: [...shop.items, shelfItem(e as IndexedEntity<"item">)] });
                    toast.success(t("{name} is on the shelf.", { name: e.name }));
                  },
                },
              ]}
            />
          </Disclosure>
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              set({ items: [...shop.items, { id: crypto.randomUUID(), name: name.trim().slice(0, 200), notes: "", priceCp: 0 }] });
              setName("");
            }}
          >
            <input aria-label={t("Name your own")} placeholder={t("Or name your own")} className={cx(inputClass, "max-w-xs flex-1")} value={name} onChange={(e) => setName(e.target.value)} />
            <Button type="submit" disabled={!name.trim()}>
              {t("Add")}
            </Button>
            <span className="flex-1" />
            <Button
              variant="quiet"
              onClick={async () => {
                if (await ask({ title: t("Delete {name}?", { name: shop.name }), body: t("What players bought stays theirs."), action: t("Delete"), danger: true })) onSave(removeShop(c, shop.id));
              }}
            >
              <Trash2 /> {t("Delete shop")}
            </Button>
          </form>
        </section>
      )}
    </div>
  );
}

/** What the character carries that this shop would buy. */
function SellTo({ shop, seller, registry, onUpdateCharacter }: { shop: Shop; seller: Character; registry: ContentRegistry; onUpdateCharacter: (c: Character) => void }) {
  const nameOf = (e: Character["inventory"][number]) => {
    const def = e.ref ? registry.get(e.ref) : undefined;
    return e.name || (def ? txName(def) : "");
  };
  const wanted = seller.inventory.flatMap((e) => {
    const cp = e.quantity > 0 ? offerFor(shop, e, registry) : 0;
    return cp ? [{ e, cp }] : [];
  });
  if (!wanted.length) return null;
  return (
    <SelectBox
      className="w-auto max-w-full self-start"
      aria-label={t("Sell something to {shop}", { shop: shop.name })}
      placeholder={t("Sell something…")}
      value=""
      options={wanted.map(({ e, cp }) => ({ value: e.id, label: `${nameOf(e)}${e.quantity > 1 ? ` (${e.quantity})` : ""}: ${priceText(cp)}` }))}
      onValueChange={async (id) => {
        const it = wanted.find((w) => w.e.id === id);
        if (!it) return;
        const name = nameOf(it.e);
        if (!(await ask({ title: t("Sell one {name}?", { name }), body: t("{seller} gets {price}.", { seller: seller.name, price: priceText(it.cp) }), action: t("Sell") }))) return;
        const next = sell(seller, shop, id, registry);
        if (next) onUpdateCharacter(next);
      }}
    />
  );
}

/** Gold, with silver and copper as decimals. What's being typed stays as typed. */
function PriceInput({ cp, onChange }: { cp: number; onChange: (cp: number) => void }) {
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

/** The player's side. Buying changes only their own character; the GM's device hears of it when the campaign syncs. */
export function ShopFront({ campaign: c, mine, registry, onUpdateCharacter }: { campaign: Campaign; mine: Character[]; registry: ContentRegistry; onUpdateCharacter: (c: Character) => void }) {
  const active = mine.filter((m) => m.status === "active");
  const [who, setWho] = useState<string>();
  const [many, setMany] = useState<Record<string, number>>({});
  const buyer = active.find((m) => m.id === who) ?? active[0];
  const sold = soldCounts(c.board, mine);
  if (!buyer) return <p className="text-ink-soft">{t("Add a character to this campaign (Your characters) to buy things.")}</p>;
  const purse = purseCp(buyer.coins);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        {active.length > 1 ? (
          <SelectBox className="w-auto" aria-label={t("Who's buying")} value={buyer.id} onValueChange={setWho} options={active.map((m) => ({ value: m.id, label: m.name }))} />
        ) : (
          <span className="font-serif text-lg font-bold">{buyer.name}</span>
        )}
        <span className="text-ink-soft">{t("In the purse: {coins}", { coins: priceText(purse) || t("nothing") })}</span>
      </div>
      {c.shops.map((shop) => (
        <section key={shop.id} aria-label={shop.name} className="flex flex-col gap-2">
          <h4 className="flex items-center gap-2 font-serif text-xl font-bold">
            <Store aria-hidden className="size-5 text-gold" /> {shop.name}
          </h4>
          {shop.description.trim() && <MentionText text={shop.description} className="max-w-[68ch] font-serif" />}
          <ul className="divide-y divide-line rounded-lg border border-line">
            {shop.items.length === 0 && <li className="px-3 py-3 text-sm text-ink-soft">{t("The shelves are empty.")}</li>}
            {shop.items.map((x) => {
              const left = leftOnShelf(x, sold);
              const n = Math.max(1, Math.min(many[x.id] ?? 1, left ?? 1_000));
              const short = x.priceCp * n > purse;
              return (
                <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
                  <span className="min-w-[min(10rem,100%)] flex-1">
                    <span className="font-medium">{x.name}</span>
                    <span className="block text-sm text-ink-soft">
                      {priceText(x.priceCp) || t("Free")}
                      {left !== undefined && left > 0 && `, ${t("{n} left", { n: left })}`}
                    </span>
                  </span>
                  {left === 0 ? (
                    <Badge>{t("Sold out")}</Badge>
                  ) : (
                    <span className="ml-auto flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={left ?? 1_000}
                        aria-label={t("How many {name}", { name: x.name })}
                        className={cx(inputClass, "w-16")}
                        value={n}
                        onChange={(e) => setMany({ ...many, [x.id]: Math.round(Number(e.target.value)) || 1 })}
                      />
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={short}
                        title={short ? t("{name} can't afford it.", { name: buyer.name }) : undefined}
                        aria-label={t("Buy {name}", { name: x.name })}
                        onClick={async () => {
                          const price = priceText(x.priceCp * n) || t("nothing");
                          if (!(await ask({ title: t("Buy {n} × {name}?", { n, name: x.name }), body: t("{buyer} pays {price}.", { buyer: buyer.name, price }), action: t("Buy") }))) return;
                          const next = buy(buyer, shop, x, n, left, registry);
                          if (!next) return toast.error(t("That couldn't be bought."));
                          onUpdateCharacter(next);
                          setMany({ ...many, [x.id]: 1 });
                          toast.success(t("{name} is in {buyer}'s equipment.", { name: x.name, buyer: buyer.name }));
                        }}
                      >
                        {t("Buy")}
                      </Button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          <SellTo shop={shop} seller={buyer} registry={registry} onUpdateCharacter={onUpdateCharacter} />
        </section>
      ))}
    </div>
  );
}
