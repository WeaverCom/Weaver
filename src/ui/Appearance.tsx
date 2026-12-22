/**
 * How a character looks: a portrait and fields the player chooses (age, height, eyes, a scar…),
 * plus a free description. The portrait, cut and framed here, replaces the generated sigil wherever the
 * character shows (sidebar, banner, map tokens).
 */
import { useRef, useState } from "react";
import { Check, ImagePlus, Move, Pipette, Plus, Shuffle, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Character } from "../core/character";
import { Button, Chip, cx, inputClass } from "./kit";
import { shrinkImage } from "./image";
import { FRAME_COLORS, FRAMES, GENRES, Portrait, frameLabel, frameOf } from "./Portrait";
import { inkOn } from "../core/layout";
import { t } from "@/i18n";

const id = () => crypto.randomUUID().slice(0, 8);

type AppearancePatch = Partial<Character["appearance"]>;

/** The portrait itself: pick, change or remove the picture, and choose its cut. */
export function PortraitPicker({ character: c, onChange: set }: { character: Character; onChange: (patch: AppearancePatch) => void }) {
  const a = c.appearance;
  return (
    <div className="flex flex-col items-center gap-2">
      {a.portrait ? (
        <PortraitCut character={c} onChange={(crop) => set({ crop })} />
      ) : (
        <div className="grid size-40 place-items-center rounded-full border border-dashed border-line text-center text-sm text-ink-soft">{t("No portrait yet")}</div>
      )}
      <div className="flex gap-1.5">
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line px-2.5 py-1 text-sm font-medium hover:bg-sunken">
          <ImagePlus className="size-4" /> {a.portrait ? t("Change") : t("Add a portrait")}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                // A new picture starts from the middle again.
                set({ portrait: await shrinkImage(f, 512, 0.85), crop: undefined });
              } catch {
                toast.error(t("Couldn't read that picture."));
              }
            }}
          />
        </label>
        {a.portrait && (
          <Button size="sm" aria-label={t("Remove portrait")} onClick={() => set({ portrait: undefined, crop: undefined })}>
            <Trash2 />
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * The whole portrait in one place: picture and cut beside the frame and its colour. Opened from the
 * character's icon on any of their screens.
 */
export function PortraitStudio({ character: c, onChange }: { character: Character; onChange: (c: Character) => void }) {
  const set = (patch: AppearancePatch) => onChange({ ...c, appearance: { ...c.appearance, ...patch }, updatedAt: new Date().toISOString() });
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      <PortraitPicker character={c} onChange={set} />
      {c.appearance.portrait ? (
        <div className="min-w-0 flex-1">
          <FramePicker character={c} onPick={set} />
        </div>
      ) : (
        <p className="text-sm text-ink-soft sm:max-w-[22ch]">{t("Add a picture, then choose its frame and colour.")}</p>
      )}
    </div>
  );
}

/** Suggestions only, in the player's language: every field can be renamed or removed. */
const suggested = () => [t("Age"), t("Height"), t("Weight"), t("Eyes"), t("Hair"), t("Skin"), t("Distinguishing marks")];

export function AppearanceEditor({ character: c, onChange }: { character: Character; onChange: (c: Character) => void }) {
  const a = c.appearance;
  const set = (patch: AppearancePatch) => onChange({ ...c, appearance: { ...a, ...patch }, updatedAt: new Date().toISOString() });
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start gap-5">
        <PortraitPicker character={c} onChange={set} />
        <div className="flex min-w-[min(16rem,100%)] flex-1 flex-col gap-2">
          {a.fields.length === 0 ? (
            <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-line p-3">
              <p className="text-sm text-ink-soft">{t("Describe what others notice: add your own details, or start from common ones.")}</p>
              <Button size="sm" onClick={() => set({ fields: suggested().map((label) => ({ id: id(), label, value: "" })) })}>
                <Sparkles /> {t("Add common details")}
              </Button>
            </div>
          ) : (
            <ul className="grid gap-x-3 gap-y-2.5 sm:grid-cols-2">
              {a.fields.map((f) => (
                <li key={f.id} className="flex min-w-0 flex-col gap-0.5">
                  <div className="flex items-center gap-1">
                    <input
                      className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 text-sm font-medium text-ink-soft hover:border-line focus:border-indigo focus:outline-none"
                      aria-label={t("Detail name")}
                      value={f.label}
                      onChange={(e) => set({ fields: a.fields.map((x) => (x.id === f.id ? { ...x, label: e.target.value } : x)) })}
                    />
                    <button
                      type="button"
                      aria-label={t("Remove detail")}
                      onClick={() => set({ fields: a.fields.filter((x) => x.id !== f.id) })}
                      className="grid size-6 shrink-0 place-items-center rounded text-ink-soft hover:bg-sunken"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                  <input
                    className={cx(inputClass, "h-9")}
                    aria-label={f.label}
                    value={f.value}
                    onChange={(e) => set({ fields: a.fields.map((x) => (x.id === f.id ? { ...x, value: e.target.value } : x)) })}
                  />
                </li>
              ))}
            </ul>
          )}
          <Button size="sm" className="w-fit" onClick={() => set({ fields: [...a.fields, { id: id(), label: t("New detail"), value: "" }] })}>
            <Plus /> {t("Add a detail")}
          </Button>
        </div>
      </div>
      {a.portrait && <FramePicker character={c} onPick={set} />}
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{t("Description")}</span>
        <span className="text-sm text-ink-soft">{t("Clothes, posture, voice: whatever someone meeting them would notice.")}</span>
        <textarea rows={4} className={cx(inputClass, "font-serif")} value={a.description} onChange={(e) => set({ description: e.target.value })} />
      </label>
    </div>
  );
}

type Crop = NonNullable<Character["appearance"]["crop"]>;
const MIDDLE: Crop = { x: 50, y: 50, zoom: 1 };
const clamp = (n: number) => Math.min(100, Math.max(0, n));

/**
 * The portrait's cut: drag the picture to choose what stays in view, and zoom in. Saved when the drag or the
 * zoom ends, so a drag is one step to undo.
 */
function PortraitCut({ character: c, onChange }: { character: Character; onChange: (crop: Crop) => void }) {
  const [draft, setDraft] = useState<Crop | null>(null);
  const drag = useRef<{ px: number; py: number; from: Crop; width: number } | null>(null);
  const crop = draft ?? c.appearance.crop ?? MIDDLE;
  const commit = (next: Crop) => {
    setDraft(null);
    onChange(next);
  };
  // Arrow keys move the cut too, for the keyboard.
  const nudge = (dx: number, dy: number) => commit({ ...crop, x: clamp(crop.x + dx), y: clamp(crop.y + dy) });
  return (
    <div className="flex flex-col items-center gap-2">
      <Portrait look={{ ...c.appearance, crop }} size="xl">
        <span
          role="slider"
          tabIndex={0}
          aria-label={t("Move the picture")}
          aria-valuetext={t("{x}% from the left, {y}% from the top", { x: Math.round(crop.x), y: Math.round(crop.y) })}
          aria-valuenow={Math.round(crop.x)}
          className="absolute inset-0 cursor-grab touch-none rounded-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo active:cursor-grabbing"
          title={t("Drag to choose what shows")}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { px: e.clientX, py: e.clientY, from: crop, width: e.currentTarget.getBoundingClientRect().width || 1 };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            // Dragging the picture right shows more of its left side; zoomed in, the same drag moves less.
            const k = 100 / d.width / d.from.zoom;
            setDraft({ ...d.from, x: clamp(d.from.x - (e.clientX - d.px) * k), y: clamp(d.from.y - (e.clientY - d.py) * k) });
          }}
          onPointerUp={() => {
            drag.current = null;
            if (draft) commit(draft);
          }}
          onPointerCancel={() => {
            drag.current = null;
            setDraft(null);
          }}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 10 : 2;
            const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
            if (!move) return;
            e.preventDefault();
            nudge(move[0], move[1]);
          }}
        />
      </Portrait>
      <p className="flex items-center gap-1 text-xs text-ink-soft">
        <Move className="size-3.5" aria-hidden /> {t("Drag to choose what shows")}
      </p>
      <label className="flex w-40 items-center gap-2 text-sm">
        <span className="shrink-0 text-ink-soft">{t("Zoom")}</span>
        <input
          type="range"
          className="min-w-0 flex-1 accent-[var(--indigo)]"
          min={1}
          max={4}
          step={0.05}
          value={crop.zoom}
          onChange={(e) => setDraft({ ...crop, zoom: Number(e.target.value) })}
          onPointerUp={() => draft && commit(draft)}
          onKeyUp={() => draft && commit(draft)}
          onBlur={() => draft && commit(draft)}
        />
      </label>
    </div>
  );
}

/**
 * The frame and its colour: frames by genre, each shown around the player's own portrait, then the frame's
 * own colours, a set of colours or any colour. "Surprise me" picks both at random.
 */
function FramePicker({ character: c, onPick }: { character: Character; onPick: (patch: { frame?: string; frameColor?: string }) => void }) {
  const current = frameOf(c.appearance.frame);
  const color = c.appearance.frameColor ?? "";
  const [genre, setGenre] = useState(current.genre);
  const custom = color !== "" && !FRAME_COLORS.some(([hex]) => hex === color);
  const swatch = (on: boolean) => cx("grid size-8 place-items-center rounded-full border-2", on ? "border-ink" : "border-line");
  return (
    <section aria-labelledby="frame-heading" className="flex flex-col gap-2 rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id="frame-heading" className="text-sm font-medium">
          {t("Frame")} <span className="font-normal text-ink-soft">· {frameLabel(current)}</span>
        </h4>
        <Button
          size="sm"
          onClick={() => {
            const f = FRAMES[Math.floor(Math.random() * FRAMES.length)];
            // Half the time the frame's own colours, which are made for it.
            const hex = Math.random() < 0.5 ? "" : FRAME_COLORS[Math.floor(Math.random() * FRAME_COLORS.length)][0];
            setGenre(f.genre);
            onPick({ frame: f.id, frameColor: hex });
          }}
        >
          <Shuffle /> {t("Surprise me")}
        </Button>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Genre")}>
        {GENRES.map(([id, label]) => (
          <Chip key={id} on={genre === id} onClick={() => setGenre(id)} className="h-7 px-2.5 text-xs">
            {t(label)}
          </Chip>
        ))}
      </div>
      <div role="radiogroup" aria-label={t("Frame")} className="flex flex-wrap gap-1">
        {FRAMES.filter((f) => f.genre === genre).map((f) => {
          const on = f.id === current.id;
          return (
            <button
              key={f.id || "thread"}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={frameLabel(f)}
              title={frameLabel(f)}
              onClick={() => onPick({ frame: f.id })}
              className={cx("grid size-16 place-items-center rounded-md border", on ? "border-indigo bg-indigo-wash" : "border-transparent hover:bg-sunken")}
            >
              <Portrait look={c.appearance} frame={f.id} size="md" />
            </button>
          );
        })}
      </div>
      <div role="radiogroup" aria-label={t("Frame colour")} className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-sm text-ink-soft">{t("Colour")}</span>
        <button
          type="button"
          role="radio"
          aria-checked={color === ""}
          aria-label={t("The frame's own colours")}
          title={t("The frame's own colours")}
          onClick={() => onPick({ frameColor: "" })}
          className={swatch(color === "")}
          style={{ background: `conic-gradient(${current.colors.main} 0 50%, ${current.colors.accent} 50% 75%, ${current.colors.dark} 75%)` }}
        >
          {color === "" && <Check className="size-4 text-white drop-shadow" />}
        </button>
        {FRAME_COLORS.map(([hex, name]) => (
          <button
            key={hex}
            type="button"
            role="radio"
            aria-checked={color === hex}
            aria-label={t(name)}
            title={t(name)}
            onClick={() => onPick({ frameColor: hex })}
            className={swatch(color === hex)}
            style={{ background: hex }}
          >
            {color === hex && <Check className="size-4" style={{ color: inkOn(hex) }} />}
          </button>
        ))}
        <label
          title={t("Any colour")}
          className={cx(swatch(custom), "relative cursor-pointer focus-within:ring-2 focus-within:ring-ring")}
          style={{ background: custom ? color : "conic-gradient(#d94c4c, #d9b44c, #4cd97a, #4cb4d9, #8a4cd9, #d94c4c)" }}
        >
          <input
            type="color"
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            aria-label={t("Any colour")}
            value={custom ? color : current.colors.main}
            onChange={(e) => onPick({ frameColor: e.target.value.toLowerCase() })}
          />
          {custom ? <Check className="size-4" style={{ color: inkOn(color) }} /> : <Pipette className="size-4 text-white drop-shadow" aria-hidden />}
        </label>
      </div>
    </section>
  );
}

/** Read-only: for the GM's character pop-up and anywhere else a character is shown. */
export function AppearanceView({ character: c }: { character: Character }) {
  const a = c.appearance;
  const fields = a.fields.filter((f) => f.value.trim());
  if (!a.portrait && !fields.length && !a.description.trim()) return null;
  return (
    <div className="flex flex-wrap items-start gap-4">
      {a.portrait && <img src={a.portrait} alt={t("Portrait of {name}", { name: c.name })} className="size-36 rounded-xl border border-line object-cover" />}
      <div className="flex min-w-[min(14rem,100%)] flex-1 flex-col gap-2">
        {fields.length > 0 && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            {fields.map((f) => (
              <div key={f.id} className="contents">
                <dt className="text-sm text-ink-soft">{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {a.description.trim() && <p className="font-serif whitespace-pre-line">{a.description}</p>}
      </div>
    </div>
  );
}
