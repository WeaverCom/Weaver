/** The other way to a roll: type the number you got on your own dice. */
import { useState } from "react";
import { t } from "@/i18n";
import { Button, cx, inputClass } from "./kit";

export function TypedRoll({ label, min = 1, max, onUse, short }: { label: string; min?: number; max: number; onUse: (n: number) => void; short?: boolean }) {
  const [v, setV] = useState("");
  const n = parseInt(v, 10);
  const ok = Number.isFinite(n) && n >= min && n <= max;
  const use = () => {
    onUse(n);
    setV("");
  };
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <input
        type="number"
        min={min}
        max={max}
        aria-label={label}
        placeholder={short ? `d${max}` : `${min}–${max}`}
        className={cx(inputClass, "w-20", short && "w-16 py-0.5")}
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && ok && use()}
      />
      {(!short || ok) && (
        <Button size="sm" disabled={!ok} onClick={use}>
          {short ? t("Use") : t("Use my roll")}
        </Button>
      )}
    </span>
  );
}
