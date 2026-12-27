import { useMemo, useState } from "react";
import type { Character, InventoryEntry } from "../core/character";
import { inventoryItem } from "../core/modifiers";
import { untrainedArmor, untrainedText } from "../core/proficiencies";
import type { Campaign } from "../core/campaign";
import { carryReport } from "../core/encumbrance";
import { customItemStatus } from "../core/mixing";
import type { ContentRegistry } from "../core/registry";
import { ModifierEditor } from "./ModifierEditor";
import { Button, cx, Field, inputClass, RulesText, SelectBox, Paged } from "./kit";
import { msg, t } from "@/i18n";
import { tx } from "@/i18n/content";

interface Props {
  character: Character;
  registry: ContentRegistry;
  onChange: (c: Character) => void;
  /** The campaign the character plays in, whose GM approves items the player wrote. */
  campaign?: Campaign;
}

/** 2024 rule: at most three attuned items. Shown as a warning, not enforced (GMs can rule otherwise). */
export const ATTUNEMENT_LIMIT = 3;

export const ENCUMBRANCE_NAMES: Record<Character["encumbrance"], string> = {
  off: msg("Not tracked"),
  standard: msg("Standard: just the limit"),
  variant: msg("Variant: heavy loads slow you down"),
};

export function Inventory({ character: c, registry, onChange, campaign }: Props) {
  const [query, setQuery] = useState("");
  const [customName, setCustomName] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const setInventory = (inventory: InventoryEntry[]) => onChange({ ...c, inventory, updatedAt: new Date().toISOString() });
  const update = (id: string, patch: Partial<InventoryEntry>) => setInventory(c.inventory.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  const add = (entry: Partial<InventoryEntry>) =>
    setInventory([...c.inventory, { id: crypto.randomUUID(), name: "", quantity: 1, equipped: false, attuned: false, notes: "", modifiers: [], ...entry }]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return registry
      .all("item")
      .filter((i) => i.name.toLowerCase().includes(q))
      .slice(0, 30);
  }, [query, registry]);
  const attuned = c.inventory.filter((e) => e.attuned).length;
  const carry = carryReport(c, registry);
  const untrained = untrainedText(untrainedArmor(c, registry));
  const LEVEL_TEXT = {
    light: t("Light load"),
    encumbered: t("Encumbered: speed −10 ft"),
    heavy: t("Heavily encumbered: speed −20 ft, disadvantage on checks, attacks and STR, DEX and CON saves"),
    over: t("Over what you can carry"),
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 rounded-md border border-line bg-surface p-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-medium">{t("Carrying weight")}</span>
          <SelectBox
            size="sm"
            className="w-auto"
            aria-label={t("Carrying weight rules")}
            value={c.encumbrance}
            disabled={!!campaign?.rules.encumbrance}
            onValueChange={(v) => onChange({ ...c, encumbrance: v as Character["encumbrance"], updatedAt: new Date().toISOString() })}
            options={(["off", "standard", "variant"] as const).map((value) => ({ value, label: t(ENCUMBRANCE_NAMES[value]) }))}
          />
          {campaign?.rules.encumbrance && <span className="text-sm text-ink-soft">{t("Set by your GM")}</span>}
        </div>
        {c.encumbrance !== "off" && (
          <>
            <div className="flex flex-wrap items-baseline gap-x-3">
              <strong className="font-serif text-2xl">{carry.carried}</strong>
              <span className="text-ink-soft">/ {carry.capacity} lb</span>
              <span className={cx("text-sm font-medium", carry.level === "light" ? "text-moss" : carry.level === "encumbered" ? "text-gold" : "text-madder")}>{LEVEL_TEXT[carry.level]}</span>
            </div>
            <div className="h-2 w-full max-w-md overflow-hidden rounded-full bg-sunken" aria-hidden>
              <div
                className={cx("h-full rounded-full", carry.level === "light" ? "bg-moss" : carry.level === "encumbered" ? "bg-gold" : "bg-madder")}
                style={{ width: `${Math.min(100, (carry.carried / carry.capacity) * 100)}%` }}
              />
            </div>
            <p className="text-xs text-ink-soft">
              {t("Items weigh what their entries say, coins weigh 50 to the pound, and items kept in a Bag of Holding or carried by a companion weigh nothing on you.")}
            </p>
          </>
        )}
      </div>
      {untrained && <p className="rounded-md border border-gold/60 bg-gold-wash px-3 py-2 text-sm">{untrained}</p>}
      {attuned > ATTUNEMENT_LIMIT && (
        <p className="rounded-md border border-gold/60 bg-gold-wash px-3 py-2 text-sm">
          {t("You're attuned to {n} items. The usual limit is {limit}; check with your GM.", { n: attuned, limit: ATTUNEMENT_LIMIT })}
        </p>
      )}
      {c.inventory.length === 0 ? (
        <p className="rounded-md border border-dashed border-line p-4 text-ink-soft">{t("Nothing carried yet. Search for an item below, or add one of your own.")}</p>
      ) : (
        <ul className="divide-y divide-line rounded-md border border-line bg-surface">
          {c.inventory.map((e) => {
            const { def: packDef, name: packName, active } = inventoryItem(e, registry);
            // Display in the interface language; a name the player typed stays as typed.
            const def = packDef && tx(packDef);
            const name = !e.name && def ? def.name : packName;
            const needsAttunement = !!def && def.attunement !== false;
            const facts = [
              def ? t(def.itemType) : t("your own item"),
              def?.rarity && def.rarity !== "none" ? t(def.rarity) : "",
              needsAttunement && !e.attuned && e.equipped ? t("needs attunement to work") : "",
              c.encumbrance !== "off" && def?.weight ? t("{n} lb", { n: def.weight * e.quantity }) : "",
              e.inside ? t("stored") : "",
              active && (def?.modifiers.length || e.modifiers.length) ? t("its bonuses apply") : "",
              e.homebrew && campaign
                ? { pending: t("waiting for your GM"), approved: t("approved by your GM"), declined: t("declined by your GM: replace it") }[customItemStatus(campaign.mixes, c.id, e.id, true)]
                : "",
            ].filter(Boolean);
            return (
              <li key={e.id} className="px-3 py-2">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  {/* Wide enough for the name; on a phone the controls wrap under it instead of squeezing it. */}
                  <button type="button" className="min-w-[min(100%,11rem)] flex-1 text-left" onClick={() => setOpen(open === e.id ? null : e.id)} aria-expanded={open === e.id}>
                    <span className={cx("font-medium", e.equipped && "text-indigo")}>{name}</span>
                    <span className="block text-sm text-ink-soft">{facts.join(", ")}</span>
                  </button>
                  <label className="flex items-center gap-1.5 text-sm">
                    {t("Qty")}
                    <input
                      aria-label={t("{name} quantity", { name })}
                      type="number"
                      min={0}
                      className={cx(inputClass, "w-16 py-1")}
                      value={e.quantity}
                      onChange={(ev) => update(e.id, { quantity: Math.max(0, Number(ev.target.value) || 0) })}
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-sm" title={t("Worn or held: armor counts toward AC, weapons become attacks")}>
                    <input aria-label={t("{name} equipped", { name })} type="checkbox" className="size-4" checked={e.equipped} onChange={(ev) => update(e.id, { equipped: ev.target.checked })} />
                    {t("Equipped")}
                  </label>
                  {(needsAttunement || e.attuned) && (
                    <label className="flex items-center gap-1.5 text-sm" title={t("Some magic items only work while you're attuned to them")}>
                      <input
                        aria-label={t("{name} attuned", { name })}
                        type="checkbox"
                        className="size-4 [--check:var(--gold)]"
                        checked={e.attuned}
                        onChange={(ev) => update(e.id, { attuned: ev.target.checked })}
                      />
                      {t("Attuned")}
                    </label>
                  )}
                  <Button size="sm" variant="quiet" aria-label={t("Remove {name}", { name })} onClick={() => setInventory(c.inventory.filter((x) => x.id !== e.id))}>
                    {t("Remove")}
                  </Button>
                </div>
                {open === e.id && (
                  <div className="mt-3 flex flex-col gap-3 border-t border-line pt-3">
                    {def && (
                      <RulesText className="text-sm">
                        {[def.damage && t("Damage: {value}", { value: def.damage }), def.armorClass && t("Armor Class: {value}", { value: def.armorClass }), def.description]
                          .filter(Boolean)
                          .join("\n")}
                      </RulesText>
                    )}
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Field label={t("Carried")}>
                        <SelectBox
                          value={e.inside ?? "me"}
                          onValueChange={(v) => update(e.id, { inside: v === "me" ? undefined : v })}
                          options={[
                            { value: "me", label: t("By me") },
                            ...c.inventory
                              .filter((x) => x.id !== e.id && x.inside !== e.id)
                              .map((x) => ({ value: x.id, label: t("In {name}", { name: x.name || (x.ref ? registry.get(x.ref)?.name : "") || "?" }) })),
                            ...c.companions.map((x) => ({ value: x.id, label: t("By {name}", { name: x.name }) })),
                          ]}
                        />
                      </Field>
                      <Field label={t("Name on your sheet")}>
                        <input className={inputClass} placeholder={def?.name ?? t("Item name")} value={e.name} onChange={(ev) => update(e.id, { name: ev.target.value })} />
                      </Field>
                      <Field label={t("Notes")}>
                        <input className={inputClass} value={e.notes} onChange={(ev) => update(e.id, { notes: ev.target.value })} />
                      </Field>
                      <Field label={t("Charges")} hint={t("Uses it holds, counted in Play and back on a long rest. Empty: as the item says.")}>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          className={inputClass}
                          placeholder={def?.charges ? String(def.charges.max) : "—"}
                          value={e.charges ?? ""}
                          onChange={(ev) => {
                            const n = Math.round(Number(ev.target.value));
                            update(e.id, { charges: n >= 1 ? Math.min(100, n) : undefined });
                          }}
                        />
                      </Field>
                    </div>
                    <div>
                      <p className="text-sm font-medium">{t("Bonuses from this item")}</p>
                      <ModifierEditor
                        modifiers={e.modifiers}
                        onChange={(modifiers) => update(e.id, { modifiers })}
                        hint={t("For example, a +1 Longsword: +1 to attack rolls and +1 to damage. Attack and damage bonuses on an item only apply to that item.")}
                      />
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <Field label={t("Add an item from your packs")} hint={t("Type at least 2 letters. Weapons and armor are equipped when added.")}>
            <input className={inputClass} placeholder={t("Longsword, rope, potion…")} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t("Search items")} />
          </Field>
          {matches.length > 0 && (
            <Paged items={matches} size={8} pageKey={query}>
              {(shown) => (
                <ul className="mt-2 divide-y divide-line rounded-md border border-line bg-surface">
                  {shown.map((i) => (
                    <li key={i.ref} className="flex items-center gap-2 px-3 py-1.5">
                      <span className="min-w-0 flex-1">
                        {i.name}{" "}
                        <span className="text-sm text-ink-soft">
                          {i.itemType}, {registry.packName(i.packId)}
                        </span>
                      </span>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          add({ ref: i.ref, equipped: !!(i.weapon || i.armor) });
                          setQuery("");
                        }}
                      >
                        {t("Add")}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Paged>
          )}
        </div>
        <Field label={t("Or add your own item")} hint={t("For things your packs don't have. Open it afterwards to add bonuses.")}>
          <div className="flex gap-2">
            <input className={inputClass} placeholder={t("Item name")} value={customName} onChange={(e) => setCustomName(e.target.value)} aria-label={t("Custom item name")} />
            <Button
              disabled={!customName.trim()}
              onClick={() => {
                add({ name: customName.trim() });
                setCustomName("");
              }}
            >
              {t("Add")}
            </Button>
          </div>
        </Field>
      </div>
    </div>
  );
}
