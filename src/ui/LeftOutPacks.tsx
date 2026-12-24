import type { PackProblem } from "../core/registry";
import { rulesetName } from "../core/rulesets";
import type { StoredPack } from "../storage/db";
import { t } from "@/i18n";
import { Note } from "./kit";

/** Packs that are turned on but couldn't be loaded, with the reason and what to do. Everything else works. */
export function LeftOutPacks({ leftOut, packs }: { leftOut: { ruleset: string; problem: PackProblem }[]; packs: StoredPack[] }) {
  const nameOf = (id: string) => packs.find((p) => p.pack.manifest.id === id)?.pack.manifest.name ?? id;
  const why = ({ ruleset, problem: p }: (typeof leftOut)[number]) => {
    const words = { pack: nameOf(p.packId), dep: nameOf(p.dep ?? ""), rules: rulesetName(ruleset), version: p.version ?? "" };
    if (p.kind === "edition") return t("“{pack}” can't be used with {rules}: it builds on “{dep}”, which is for another edition.", words);
    if (p.kind === "missing") return t("“{pack}” needs “{dep}”. Turn that on, or add it.", words);
    if (p.kind === "old") return t("“{pack}” needs “{dep}” {version} or newer. Update it.", words);
    return `${words.pack}: ${p.message}`;
  };
  // A pack that fits several editions says the same once.
  // References that lead nowhere follow from the pack that's missing, so only the cause is told.
  const caused = new Set(leftOut.filter((x) => x.problem.kind !== "broken").map((x) => x.problem.packId));
  const lines = [...new Set(leftOut.filter((x) => x.problem.kind !== "broken" || !caused.has(x.problem.packId)).map(why))];
  return (
    <Note tone="warn" title={t("Some packs were left out")}>
      <ul className="mt-1 flex flex-col gap-1 text-sm break-words">
        {lines.slice(0, 5).map((line) => (
          <li key={line}>{line}</li>
        ))}
        {lines.length > 5 && <li>{t("and {n} more", { n: lines.length - 5 })}</li>}
      </ul>
    </Note>
  );
}
