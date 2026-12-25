/** The party's rolls in one place (core/rollLog.ts). The GM rolls here too, in secret when needed. */
import { useEffect, useState } from "react";
import { Dices, EyeOff } from "lucide-react";
import type { Campaign, SharedRoll } from "../core/campaign";
import type { Character } from "../core/character";
import { parseDice, rollFormula } from "../core/dice";
import { addGmRoll, rollFeed } from "../core/rollLog";
import { Switch } from "@/components/ui/switch";
import { AskParty, AskResults } from "./Asks";
import { setLiveSync } from "./campaignSync";
import type { ContentRegistry } from "../core/registry";
import { findSystem } from "../core/system";
import { rollDie } from "./dice";
import { Button, cx, Field, inputClass } from "./kit";
import { getLocale, t } from "@/i18n";

/** Who rolled, by name. */
export const rollerName = (c: Campaign, r: SharedRoll, mine: Character[] = []) =>
  r.by === undefined ? t("GM") : ([...mine, ...c.party].find((m) => m.id === r.by)?.name ?? c.board.members.find((m) => m.id === r.by)?.name ?? t("Someone"));

export function RollsSection({ campaign: c, mine, registry, onSave }: { campaign: Campaign; mine: Character[]; registry: ContentRegistry; onSave: (c: Campaign) => void }) {
  const dm = c.role === "dm";
  const [formula, setFormula] = useState("1d20");
  const [label, setLabel] = useState("");
  const [secret, setSecret] = useState(true);
  const linked = !!c.link;
  // Watching the rolls: the campaign syncs more often, as with a map being shown.
  useEffect(() => {
    if (!linked) return;
    setLiveSync(true);
    return () => setLiveSync(false);
  }, [linked]);
  const dice = parseDice(formula);
  const feed = rollFeed(c, mine);
  const roll = () => {
    if (!dice) return;
    const r = rollFormula(dice, rollDie);
    const detail = r.dice.length > 1 || r.modifier ? `${formula.trim()}: ${r.dice.map((d) => d.value).join(", ")}` : formula.trim();
    onSave(addGmRoll(c, { label: label.trim().slice(0, 200), total: r.total, detail: detail.slice(0, 200), secret }));
  };
  return (
    <div className="flex flex-col gap-4">
      {dm && (
        <>
          {!findSystem(registry, c.ruleset) && (
            <div className="flex flex-col items-start gap-3 empty:hidden">
              <AskParty campaign={c} own={new Set(mine.map((m) => m.id))} registry={registry} onSave={onSave} />
              <AskResults campaign={c} onSave={onSave} />
            </div>
          )}
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              roll();
            }}
          >
            <Field label={t("Dice")} className="w-28">
              <input className={inputClass} value={formula} aria-invalid={!dice} onChange={(e) => setFormula(e.target.value)} placeholder="2d6+3" />
            </Field>
            <Field label={t("What for")} className="min-w-[min(10rem,100%)] flex-1">
              <input className={inputClass} value={label} maxLength={200} onChange={(e) => setLabel(e.target.value)} />
            </Field>
            <label className="flex items-center gap-2 pb-2 text-sm">
              <Switch checked={secret} onCheckedChange={setSecret} /> {t("In secret")}
            </label>
            <Button type="submit" variant="primary" disabled={!dice}>
              <Dices /> {t("Roll")}
            </Button>
          </form>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={c.rules.shareRolls} onCheckedChange={(shareRolls) => onSave({ ...c, rules: { ...c.rules, shareRolls } })} /> {t("Players see each other's rolls")}
          </label>
        </>
      )}
      {feed.length === 0 ? (
        <p className="text-ink-soft">{t("No rolls yet. The ones your party makes on their sheets show up here.")}</p>
      ) : (
        <ol className="divide-y divide-line rounded-lg border border-line">
          {feed.map((r) => (
            <li key={r.id} className={cx("flex items-center gap-3 px-3 py-1.5", r.secret && "bg-sunken/60")}>
              <span className="w-12 shrink-0 text-right font-serif text-2xl font-bold tabular-nums">{r.total}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">
                  <span className="font-medium">{rollerName(c, r, mine)}</span> {r.label}
                </span>
                <span className="block truncate text-xs text-ink-soft">{r.detail}</span>
              </span>
              {r.secret && <EyeOff role="img" aria-label={t("Only you see this roll")} className="size-4 shrink-0 text-ink-soft" />}
              <time dateTime={r.at} className="shrink-0 text-xs text-ink-soft">
                {new Date(r.at).toLocaleTimeString(getLocale(), { hour: "2-digit", minute: "2-digit" })}
              </time>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
