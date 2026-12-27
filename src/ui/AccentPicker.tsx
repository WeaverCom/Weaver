/** The colour of a character's panel and screens: the one they were given, some ready-made ones, or any other. */
import { Check, Palette, Pipette } from "lucide-react";
import type { Character } from "../core/character";
import { ACCENTS, inkOn, isCustomAccent, setAccent } from "../core/layout";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { msg, t } from "@/i18n";
import { Button, cx, ON_PANEL } from "./kit";

/** Ready-made ones that are the same in every look. */
const MORE: [string, string][] = [
  ["#1735ff", msg("Blue")],
  ["#c4122d", msg("Red")],
  ["#b3166e", msg("Pink")],
  ["#22242e", msg("Black")],
];

interface Props {
  character: Character;
  /** The colour it has when none is picked. */
  own: string;
  onChange: (c: Character) => void;
}

export function AccentPicker({ character: c, own, onChange }: Props) {
  const box = (on: boolean) => cx("relative grid size-11 place-items-center rounded-md border-2", on ? "border-ink" : "border-line");
  const swatch = (id: string, name: string, background: string, ink: string, attrs = {}) => (
    <button
      key={id || "own"}
      type="button"
      role="radio"
      aria-checked={c.accent === id}
      aria-label={t(name)}
      title={t(name)}
      {...attrs}
      onClick={() => onChange(setAccent(c, id))}
      className={box(c.accent === id)}
      style={{ background }}
    >
      {c.accent === id && <Check className="size-5" style={{ color: ink }} />}
    </button>
  );
  const other = isCustomAccent(c.accent) && !MORE.some(([hex]) => hex === c.accent);
  return (
    <div role="radiogroup" aria-label={t("Colour")} className="flex flex-wrap gap-2">
      {ACCENTS.map(([id, name]) => (id ? swatch(id, name, "var(--indigo)", "var(--on-indigo)", { "data-accent": id }) : swatch("", name, own, "var(--on-dye)")))}
      {MORE.map(([hex, name]) => swatch(hex, name, hex, inkOn(hex)))}
      <label
        title={t("Any colour")}
        className={cx(box(other), "cursor-pointer focus-within:ring-2 focus-within:ring-ring")}
        style={{ background: other ? c.accent : "conic-gradient(#d94c4c, #d9b44c, #4cd97a, #4cb4d9, #8a4cd9, #d94c4c)" }}
      >
        <input
          type="color"
          className="absolute inset-0 size-full cursor-pointer opacity-0"
          aria-label={t("Any colour")}
          value={isCustomAccent(c.accent) ? c.accent : "#1735ff"}
          onChange={(e) => onChange(setAccent(c, e.target.value))}
        />
        {other ? <Check className="size-5" style={{ color: inkOn(c.accent) }} /> : <Pipette className="size-5 text-white drop-shadow" aria-hidden />}
      </label>
    </div>
  );
}

/** The button for it on the character's panel. */
export function AccentButton(props: Props) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button aria-label={t("Change the colour")} title={t("Change the colour")} className={cx("size-9 px-0", ON_PANEL)}>
          <Palette />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label={t("Colour")} className="w-[21.5rem] max-w-[calc(100vw-1rem)] p-4">
        <AccentPicker {...props} />
      </PopoverContent>
    </Popover>
  );
}
