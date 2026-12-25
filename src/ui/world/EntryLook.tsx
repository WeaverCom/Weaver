/**
 * An entry's colour and the GM's tags, side by side under its name: a swatch that opens a small
 * palette (the theme's colours, or any colour), and tag chips with a field to add one.
 */
import { useState } from "react";
import { Palette, Plus, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { PIN_TONES, type LoreEntry } from "../../core/lore";
import { cx, inputClass } from "../kit";
import { colorValue } from "./icons";
import { t } from "@/i18n";

const toneName = () => ({ indigo: t("Blue"), gold: t("Gold"), madder: t("Red"), moss: t("Green"), ink: t("Black") });

export function ColorPicker({
  value,
  onChange,
  fill,
  onFill,
}: {
  value: LoreEntry["color"];
  onChange: (c: LoreEntry["color"]) => void;
  /** Fill the entry's button with the colour. */
  fill?: boolean;
  onFill?: (fill: boolean) => void;
}) {
  const css = colorValue(value);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t("Colour")}
          title={t("Colour")}
          className="grid size-7 shrink-0 place-items-center rounded-full border border-line hover:border-indigo"
          style={css ? { background: css, borderColor: css } : undefined}
        >
          {!css && <Palette className="size-3.5 text-ink-soft" />}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-auto flex-col gap-2 p-2.5">
        <div className="flex items-center gap-1.5">
          {PIN_TONES.map((tone) => (
            <button
              key={tone}
              type="button"
              aria-label={toneName()[tone]}
              aria-pressed={value === tone}
              onClick={() => onChange(tone)}
              className={cx("size-7 rounded-full border-2", value === tone ? "border-ink" : "border-transparent")}
              style={{ background: colorValue(tone) }}
            />
          ))}
          <label className="relative size-7 cursor-pointer overflow-hidden rounded-full border-2 border-dashed border-line" title={t("Any colour")}>
            <span className="sr-only">{t("Any colour")}</span>
            <input type="color" className="absolute inset-0 size-full cursor-pointer opacity-0" value={value?.startsWith("#") ? value : "#8a6210"} onChange={(e) => onChange(e.target.value)} />
            <Plus className="pointer-events-none absolute inset-0 m-auto size-3.5 text-ink-soft" />
          </label>
        </div>
        {value && onFill && (
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={!!fill} onCheckedChange={onFill} /> {t("Fill the button")}
          </label>
        )}
        {value && (
          <button type="button" onClick={() => onChange(undefined)} className="text-left text-xs text-ink-soft hover:text-ink">
            {t("No colour")}
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** The language of a place: any of the packs', or one of the GM's own. `around`: what it has from the place around it. */
export function LanguageInput({ value, around, known, onChange }: { value?: string; around?: string; known: string[]; onChange: (language: string | undefined) => void }) {
  const [draft, setDraft] = useState(value ?? "");
  const commit = () => {
    const next = draft.trim();
    setDraft(next);
    if (next !== (value ?? "")) onChange(next || undefined);
  };
  return (
    <label className="inline-flex items-center gap-2" title={t("Characters who spent their background here, or in a place inside it, speak it.")}>
      <span className="text-sm text-ink-soft">{t("Language")}</span>
      <input
        list="weaver-place-languages"
        className={cx(inputClass, "h-8 w-36 px-2 text-sm")}
        placeholder={around ?? t("None of its own")}
        maxLength={100}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        onBlur={commit}
      />
      <datalist id="weaver-place-languages">
        {known.map((k) => (
          <option key={k} value={k} />
        ))}
      </datalist>
    </label>
  );
}

export function TagsInput({ tags, known, onChange }: { tags: string[]; known: string[]; onChange: (tags: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const tag = draft.trim().slice(0, 40);
    if (tag && !tags.some((x) => x.toLowerCase() === tag.toLowerCase()) && tags.length < 20) onChange([...tags, tag]);
    setDraft("");
  };
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
      {tags.map((tag) => (
        <span key={tag} className="inline-flex items-center gap-0.5 rounded-full bg-sunken py-0.5 pr-1 pl-2 text-xs">
          #{tag}
          <button type="button" aria-label={t("Remove tag {tag}", { tag })} onClick={() => onChange(tags.filter((x) => x !== tag))} className="rounded-full p-0.5 text-ink-soft hover:text-ink">
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        list="weaver-world-tags"
        className={cx(inputClass, "h-7 w-28 px-2 text-xs")}
        aria-label={t("Add a tag")}
        placeholder={t("+ tag")}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add();
          }
        }}
        onBlur={add}
      />
      <datalist id="weaver-world-tags">
        {known
          .filter((k) => !tags.includes(k))
          .map((k) => (
            <option key={k} value={k} />
          ))}
      </datalist>
    </div>
  );
}
