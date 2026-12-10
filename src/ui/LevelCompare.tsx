import { useMemo, useState } from "react";
import { totalLevel, type Character } from "../core/character";
import { compareLevels } from "../core/compare";
import type { ContentRegistry } from "../core/registry";
import { t } from "@/i18n";
import { Disclosure, SelectBox } from "./kit";

/** What changed between two levels of this character: numbers that moved and features that arrived. */
export function LevelCompare({ character: c, registry }: { character: Character; registry: ContentRegistry }) {
  const level = totalLevel(c);
  const [from, setFrom] = useState(Math.max(1, level - 1));
  const [to, setTo] = useState(level);
  const [all, setAll] = useState(false);
  const result = useMemo(() => (level > 1 ? compareLevels(c, from, to, registry) : undefined), [c, from, to, registry, level]);
  if (level < 2 || !result) return null;
  const levels = Array.from({ length: level }, (_, i) => ({ value: String(i + 1), label: t("Level {n}", { n: i + 1 }) }));
  const rows = all ? result.rows : result.rows.filter((r) => r.changed);
  const [lo, hi] = from <= to ? [from, to] : [to, from];
  return (
    <Disclosure summary={t("Compare levels")}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t("From")}
            <SelectBox value={String(from)} onValueChange={(v) => setFrom(Number(v))} options={levels} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t("To")}
            <SelectBox value={String(to)} onValueChange={(v) => setTo(Number(v))} options={levels} />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4" checked={all} onChange={(e) => setAll(e.target.checked)} />
            {t("Show what didn't change too")}
          </label>
        </div>
        {lo === hi ? (
          <p className="text-sm text-ink-soft">{t("Pick two different levels.")}</p>
        ) : (
          <>
            <table className="w-full max-w-xl text-sm">
              <thead>
                <tr className="text-left text-ink-soft">
                  <th className="py-1 font-medium"> </th>
                  <th className="py-1 font-medium">{t("Level {n}", { n: lo })}</th>
                  <th className="py-1 font-medium">{t("Level {n}", { n: hi })}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.label}>
                    <td className="py-1.5 pr-3">{r.label}</td>
                    <td className="py-1.5 pr-3 text-ink-soft">{r.from}</td>
                    <td className={r.changed ? "py-1.5 font-bold text-moss" : "py-1.5"}>{r.to}</td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td className="py-2 text-ink-soft" colSpan={3}>
                      {t("Nothing changed in the numbers.")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {result.gained.length > 0 && (
              <div>
                <h4 className="text-sm font-bold">{t("New features")}</h4>
                <ul className="mt-1 flex flex-wrap gap-1.5">
                  {result.gained.map((g) => (
                    <li key={`${g.source}:${g.name}`} className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-sm">
                      {g.name} <span className="text-xs text-ink-soft">{g.source}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </Disclosure>
  );
}
