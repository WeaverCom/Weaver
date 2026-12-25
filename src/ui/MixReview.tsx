/**
 * The GM's review of party members using entries from another rules edition: approve or decline each
 * one. Decisions travel to the players with the campaign (Campaign.mixes).
 */
import { Check, X } from "lucide-react";
import type { Campaign } from "../core/campaign";
import type { ContentRegistry } from "../core/registry";
import { customItemKey, customItems, mixedEntries, mixStatus } from "../core/mixing";
import { rulesetDef } from "../core/rulesets";
import { levelRequests, levelKey } from "../core/progress";
import { Button, cx } from "./kit";
import { t, tn } from "@/i18n";

export function pendingMixes(c: Campaign, registry: ContentRegistry): number {
  return c.party.reduce((n, m) => n + mixedEntries(m, registry).filter((x) => mixStatus(c.mixes, m.id, x.ref) === "pending").length, 0);
}

export function MixReview({ campaign: c, registry, onSave }: { campaign: Campaign; registry: ContentRegistry; onSave: (c: Campaign) => void }) {
  const rows = c.party.flatMap((m) => mixedEntries(m, registry).map((x) => ({ m, x, st: mixStatus(c.mixes, m.id, x.ref) })));
  if (!rows.length) return null;
  const decide = (characterId: string, ref: string, d: "approved" | "declined") => onSave({ ...c, mixes: { ...c.mixes, [characterId]: { ...c.mixes[characterId], [ref]: d } } });
  const pending = rows.filter((r) => r.st === "pending").length;
  return (
    <section className="flex flex-col gap-2">
      <h4 className="font-serif text-lg font-bold">{t("From other editions")}</h4>
      <p className="max-w-[68ch] text-sm text-ink-soft">
        {pending
          ? tn(pending, "{n} choice from another rules edition waits for your decision.", "{n} choices from other rules editions wait for your decision.")
          : t("Things your players took from other rules editions, and what you decided.")}
      </p>
      <ul className="flex flex-col gap-1.5">
        {rows.map(({ m, x, st }) => (
          <li key={`${m.id}-${x.ref}`} className={cx("flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2", st === "pending" ? "border-gold/60 bg-gold-wash/40" : "border-line")}>
            <span className="font-semibold">{m.name}</span>
            <span className="min-w-0 flex-1 basis-32">
              {x.name} <span className="text-sm text-ink-soft">({t(rulesetDef(x.ruleset).name)})</span>
            </span>
            {st !== "pending" && <span className={cx("text-sm font-medium", st === "approved" ? "text-indigo" : "text-madder")}>{st === "approved" ? t("Approved") : t("Declined")}</span>}
            {st !== "approved" && (
              <Button size="sm" variant={st === "pending" ? "primary" : "secondary"} onClick={() => decide(m.id, x.ref, "approved")}>
                <Check /> {t("Approve")}
              </Button>
            )}
            {st !== "declined" && (
              <Button size="sm" onClick={() => decide(m.id, x.ref, "declined")}>
                <X /> {t("Decline")}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Items players wrote themselves in a starting-equipment choice that wait for the GM. */
export function pendingCustomItems(c: Campaign): number {
  return c.party.reduce((n, m) => n + customItems(m).filter((e) => mixStatus(c.mixes, m.id, customItemKey(e.id)) === "pending").length, 0);
}

/** The GM's review of items players wrote in ("write my own" in starting equipment). Decisions travel with the campaign. */
export function CustomItemReview({ campaign: c, onSave }: { campaign: Campaign; onSave: (c: Campaign) => void }) {
  const rows = c.party.flatMap((m) => customItems(m).map((e) => ({ m, e, st: mixStatus(c.mixes, m.id, customItemKey(e.id)) })));
  if (!rows.length) return null;
  const decide = (characterId: string, entryId: string, d: "approved" | "declined") => onSave({ ...c, mixes: { ...c.mixes, [characterId]: { ...c.mixes[characterId], [customItemKey(entryId)]: d } } });
  const pending = rows.filter((r) => r.st === "pending").length;
  return (
    <section className="flex flex-col gap-2">
      <h4 className="font-serif text-lg font-bold">{t("Items players wrote")}</h4>
      <p className="max-w-[68ch] text-sm text-ink-soft">
        {pending
          ? tn(pending, "{n} item a player wrote in waits for your decision.", "{n} items players wrote in wait for your decision.")
          : t("Items players wrote in for a starting-equipment choice, and what you decided.")}
      </p>
      <ul className="flex flex-col gap-1.5">
        {rows.map(({ m, e, st }) => (
          <li key={`${m.id}-${e.id}`} className={cx("flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2", st === "pending" ? "border-gold/60 bg-gold-wash/40" : "border-line")}>
            <span className="font-semibold">{m.name}</span>
            <span className="min-w-0 flex-1 basis-32">{e.name}</span>
            {st !== "pending" && <span className={cx("text-sm font-medium", st === "approved" ? "text-indigo" : "text-madder")}>{st === "approved" ? t("Approved") : t("Declined")}</span>}
            {st !== "approved" && (
              <Button size="sm" variant={st === "pending" ? "primary" : "secondary"} onClick={() => decide(m.id, e.id, "approved")}>
                <Check /> {t("Approve")}
              </Button>
            )}
            {st !== "declined" && (
              <Button size="sm" onClick={() => decide(m.id, e.id, "declined")}>
                <X /> {t("Decline")}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export const pendingLevelRequests = (c: Campaign): number => levelRequests(c).length;

/** Players asking for their next level when the campaign has the GM approve level-ups. */
export function LevelReview({ campaign: c, onSave }: { campaign: Campaign; onSave: (c: Campaign) => void }) {
  if (!c.rules.approveLevelUps) return null;
  const rows = levelRequests(c);
  const decide = (characterId: string, level: number, d: "approved" | "declined") => onSave({ ...c, mixes: { ...c.mixes, [characterId]: { ...c.mixes[characterId], [levelKey(level)]: d } } });
  return (
    <section className="flex flex-col gap-2">
      <h4 className="font-serif text-lg font-bold">{t("Level-ups")}</h4>
      <p className="max-w-[68ch] text-sm text-ink-soft">{rows.length ? t("These players asked for their next level.") : t("Nobody is waiting for a level-up.")}</p>
      <ul className="flex flex-col gap-1.5">
        {rows.map(({ character: m, level }) => (
          <li key={m.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-gold/60 bg-gold-wash/40 px-3 py-2">
            <span className="font-semibold">{m.name}</span>
            <span className="min-w-0 flex-1 basis-20">{t("Level {n}", { n: level })}</span>
            <Button size="sm" variant="primary" onClick={() => decide(m.id, level, "approved")}>
              <Check /> {t("Approve")}
            </Button>
            <Button size="sm" onClick={() => decide(m.id, level, "declined")}>
              <X /> {t("Decline")}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
