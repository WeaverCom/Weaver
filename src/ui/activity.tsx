/**
 * Showing what happened at the table (core/activity.ts): one sentence per event in the reader's
 * language, a pop-up when it happens, and the GM's live feed of the whole party.
 */
import { useMemo } from "react";
import { toast } from "sonner";
import { Activity } from "lucide-react";
import type { ActivityEvent } from "../core/activity";
import type { Character } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import { txName } from "@/i18n/content";
import { getLocale, t } from "@/i18n";
import { cx, Paged } from "./kit";
import { wants } from "./notifications";

/** The event's subject in the reader's packs when the ref resolves, else the name the player saw. */
function nameIn(e: ActivityEvent, reg: ContentRegistry | undefined): string {
  const entry = e.ref && reg ? reg.get(e.ref) : undefined;
  return entry ? txName(entry) : (e.name ?? e.ref ?? "");
}

/** One phrase that reads alone or after a name ("Used a level 2 spell slot (1 left)"). */
export function describe(e: ActivityEvent, reg?: ContentRegistry): string {
  const name = nameIn(e, reg);
  const n = e.amount ?? 0;
  const left = e.left ?? 0;
  switch (e.kind) {
    case "damage":
      return t("Took {n} damage ({left} HP left)", { n, left });
    case "heal":
      return t("Regained {n} HP ({left} HP now)", { n, left });
    case "temp-hp":
      return t("{n} temporary HP", { n });
    case "slot":
      return n > 0 ? t("Used a level {level} spell slot ({left} left)", { level: e.level ?? 0, left }) : t("Got a level {level} spell slot back ({left} left)", { level: e.level ?? 0, left });
    case "pact-slot":
      return n > 0 ? t("Used a pact slot ({left} left)", { left }) : t("Got a pact slot back ({left} left)", { left });
    case "resource":
      return n > 0 ? t("Used {name} ({left} left)", { name, left }) : t("Got a use of {name} back ({left} left)", { name, left });
    case "hit-die":
      return t("Spent a hit die ({roll}) and regained {n} HP", { roll: e.detail ?? "", n });
    case "short-rest":
      return t("Took a short rest");
    case "long-rest":
      return e.detail === "full" ? t("Fully recovered") : t("Took a long rest");
    case "cast":
      if (e.detail === "slot") return t("Cast {spell} with a level {level} slot ({left} left)", { spell: name, level: e.level ?? 0, left });
      if (e.detail === "pact") return t("Cast {spell} with a pact slot ({left} left)", { spell: name, left });
      if (e.detail === "ritual") return t("Cast {spell} as a ritual", { spell: name });
      return t("Cast {spell}", { spell: name });
    case "roll":
      return e.detail ? t("Rolled {what}: {total} ({detail})", { what: name, total: n, detail: e.detail }) : t("Rolled {what}: {total}", { what: name, total: n });
    case "death-save":
      return e.on ? t("Death saving throw succeeded ({n} of 3)", { n }) : t("Death saving throw failed ({n} of 3)", { n });
    case "condition":
      return e.on ? t("Now {condition}", { condition: name }) : t("No longer {condition}", { condition: name });
    case "exhaustion":
      return n ? t("Exhaustion level {n}", { n }) : t("No longer exhausted");
    case "inspiration":
      return e.on ? t("Gained Heroic Inspiration") : t("Used Heroic Inspiration");
    case "concentration":
      return e.on ? t("Concentrating on {spell}", { spell: name }) : t("Stopped concentrating on {spell}", { spell: name });
  }
}

/** Kinds that already show where they happen (hit points box, dice tray): no pop-up for the player. */
const QUIET_FOR_PLAYER = new Set<ActivityEvent["kind"]>(["roll", "damage", "heal", "temp-hp"]);

/** The player's pop-up after an action: "Used a level 2 spell slot (1 left)". */
export function announceToPlayer(events: ActivityEvent[], reg: ContentRegistry) {
  for (const e of events) if (!QUIET_FOR_PLAYER.has(e.kind)) toast(describe(e, reg), { id: `play-${e.id}`, icon: <Activity className="size-4" /> });
}

/** The GM's pop-up when a player's actions arrive. A burst becomes one summary. */
export function announceToDm(byCharacter: { name: string; events: ActivityEvent[] }[], reg: ContentRegistry, onOpen?: () => void) {
  const all = byCharacter.flatMap((x) => x.events.map((e) => ({ who: x.name, e })));
  if (!all.length || !wants("table")) return;
  if (all.length > 4) {
    toast(t("{n} new things happened at the table", { n: all.length }), { id: "table-burst", ...(onOpen && { action: { label: t("See"), onClick: onOpen } }) });
    return;
  }
  for (const { who, e } of all) toast(`${who}: ${describe(e, reg)}`, { id: `table-${e.id}`, icon: <Activity className="size-4" /> });
}

export function ago(iso: string): string {
  const s = Math.round((Date.parse(iso) - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(getLocale(), { numeric: "auto" });
  if (Math.abs(s) < 60) return rtf.format(s > -10 ? 0 : s, "second");
  if (Math.abs(s) < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (Math.abs(s) < 86400) return rtf.format(Math.round(s / 3600), "hour");
  return rtf.format(Math.round(s / 86400), "day");
}

/** The GM's view of the whole party's actions, newest first. */
export function ActivityFeed({ party, registry, limit = 40, onOpenCharacter }: { party: Character[]; registry: ContentRegistry; limit?: number; onOpenCharacter?: (id: string) => void }) {
  const rows = useMemo(
    () =>
      party
        .flatMap((c) => c.log.map((e) => ({ c, e })))
        .sort((a, b) => b.e.at.localeCompare(a.e.at))
        .slice(0, limit),
    [party, limit],
  );
  if (!rows.length) return <p className="text-sm text-ink-soft">{t("Nothing yet. When your players use Play (spells, abilities, hit points, rests, rolls), it shows up here.")}</p>;
  return (
    <Paged items={rows} size={10}>
      {(shown) => (
        <ol className="flex flex-col rounded-lg border border-line bg-surface">
          {shown.map(({ c, e }) => (
            <li
              key={`${c.id}-${e.id}`}
              className={cx("flex flex-wrap items-baseline gap-x-2 border-b border-line px-3 py-1.5 text-sm last:border-0", (e.kind === "damage" || e.kind === "death-save") && "bg-madder/5")}
            >
              {onOpenCharacter ? (
                <button type="button" className="font-semibold hover:text-indigo hover:underline" onClick={() => onOpenCharacter(c.id)}>
                  {c.name}
                </button>
              ) : (
                <span className="font-semibold">{c.name}</span>
              )}
              <span className="min-w-[min(8rem,100%)] flex-1">{describe(e, registry)}</span>
              <time dateTime={e.at} title={new Date(e.at).toLocaleString()} className="text-xs text-ink-soft">
                {ago(e.at)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </Paged>
  );
}
