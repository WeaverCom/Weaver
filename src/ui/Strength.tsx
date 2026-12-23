/** How strong a password is, checked and shown as it's typed (see core/passwordStrength.ts). */
import { useEffect, useState } from "react";
import { passwordStrength, type Strength } from "../core/passwordStrength";
import { db } from "../storage/db";
import { cx } from "./kit";
import { getLocale, msg, t } from "@/i18n";

/** Checks the password as it's typed (a moment after typing stops). Undefined while checking. */
export function useStrength(password: string): Strength | undefined {
  const [result, setResult] = useState<{ for: string; strength: Strength }>();
  const [related, setRelated] = useState<string[]>([]);
  // The person's characters' names: the first thing someone who knows them would try.
  useEffect(() => {
    db.listCharacters()
      .then((cs) => setRelated(cs.flatMap((c) => c.name.split(/\s+/)).filter((w) => w.length > 2)))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!password) return;
    let live = true;
    const id = setTimeout(() => {
      void passwordStrength(password, related, getLocale()).then((strength) => live && setResult({ for: password, strength }));
    }, 250);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [password, related]);
  return result?.for === password ? result.strength : undefined;
}

const STRENGTH_LABELS = [msg("Very easy to guess"), msg("Very easy to guess"), msg("Easy to guess"), msg("Almost there"), msg("Strong")];

export function StrengthMeter({ strength }: { strength?: Strength }) {
  if (!strength) return <p className="text-sm text-ink-soft">{t("Checking…")}</p>;
  const { score, ok } = strength;
  return (
    <div className="flex flex-col gap-1" aria-live="polite">
      <div className="flex gap-1" aria-hidden>
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={cx("h-1.5 flex-1 rounded-full", n <= Math.max(1, score) ? (ok ? "bg-indigo" : score >= 3 ? "bg-gold" : "bg-madder") : "bg-sunken")} />
        ))}
      </div>
      <p className={cx("text-sm", ok ? "text-indigo" : "text-ink-soft")}>
        <strong>{t(STRENGTH_LABELS[score])}.</strong> {strength.warning ?? ""} {ok ? "" : (strength.suggestions[0] ?? t("Add another unrelated word."))}
      </p>
    </div>
  );
}
