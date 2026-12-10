import { useState } from "react";
import { totalLevel, type Character } from "../core/character";
import type { Campaign } from "../core/campaign";
import { mixStatus } from "../core/mixing";
import { addXp, levelKey, levelUpAllowed, readyToLevel, requestLevelUp, xpToNext } from "../core/progress";
import { Badge, Button, inputClass, Note } from "./kit";
import { t } from "@/i18n";

/** Experience points and, in campaigns where the GM approves level-ups, the request for the next level. */
export function Advancement({ character: c, campaign, onChange }: { character: Character; campaign?: Campaign; onChange: (c: Character) => void }) {
  const [amount, setAmount] = useState("");
  const level = totalLevel(c);
  if (level === 0) return null;
  const showXp = !campaign || campaign.rules.advancement === "xp";
  const approves = !!campaign?.rules.approveLevelUps;
  const next = level + 1;
  const status = campaign ? mixStatus(campaign.mixes, c.id, levelKey(next)) : "approved";
  const missing = xpToNext(c);
  const n = parseInt(amount, 10) || 0;
  if (!showXp && !approves) return null;
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
      <p className="font-serif text-xl font-bold">{t("Advancement")}</p>
      {showXp && (
        <div className="flex flex-wrap items-center gap-3">
          <span>
            <strong className="font-serif text-2xl">{c.xp.toLocaleString()}</strong> XP
            {missing !== undefined && <span className="ml-2 text-sm text-ink-soft">{t("{n} to level {level}", { n: missing.toLocaleString(), level: next })}</span>}
          </span>
          {readyToLevel(c) && <Badge tone="official">{t("Enough XP to level up")}</Badge>}
          <input aria-label={t("XP to add")} type="number" placeholder="0" className={`${inputClass} w-28`} value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Button
            disabled={!n}
            onClick={() => {
              onChange(addXp(c, n));
              setAmount("");
            }}
          >
            {t("Add XP")}
          </Button>
        </div>
      )}
      {approves && level < 20 && (
        <div className="flex flex-wrap items-center gap-3">
          {levelUpAllowed(campaign, c) ? (
            <Note>{t("Your GM approved level {n}.", { n: next })}</Note>
          ) : status === "declined" ? (
            <Note tone="warn">{t("Your GM declined level {n} for now.", { n: next })}</Note>
          ) : c.levelRequest === next ? (
            <Note>{t("Waiting for your GM to approve level {n}.", { n: next })}</Note>
          ) : (
            <Button variant="primary" onClick={() => onChange(requestLevelUp(c))}>
              {t("Ask my GM to level up to {n}", { n: next })}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
