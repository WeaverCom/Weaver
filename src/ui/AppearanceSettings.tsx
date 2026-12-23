/**
 * Settings > Appearance. First when Weaver is light or dark, then the look for each: only the looks
 * that apply are shown (light looks when light, dark looks when dark, both when following the
 * system). Each look is drawn as a tiny Weaver window in its real colors, so there is nothing to
 * imagine. Fonts are shown setting a character's name.
 */
import type { ReactNode } from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { msg, t } from "@/i18n";
import { cx } from "./kit";
import {
  APP_ACCENTS,
  CONTRASTS,
  DAY_LOOKS,
  FONTS,
  MOTIONS,
  NIGHT_LOOKS,
  RADII,
  SIZES,
  SPACINGS,
  useTheme,
  type Contrast,
  type DayLook,
  type Font,
  type Motion,
  type NightLook,
  type Radius,
  type Spacing,
  type TextSize,
  type ThemeChoice,
} from "./theme";
import { ACCENTS } from "../core/layout";

interface Swatch {
  rail: string;
  railInk: string;
  ground: string;
  surface: string;
  line: string;
  ink: string;
  soft: string;
  accent: string;
  gold: string;
  red: string;
  green: string;
}

/** Preview colors: the same values as index.css, kept here so every look can be drawn at once. */
const LOOKS: Record<"weaver-day" | "latte" | "weaver-night" | "frappe" | "macchiato" | "mocha", Swatch> = {
  "weaver-day": {
    rail: "#1e2246",
    railInk: "#eceef8",
    ground: "#f1f2f7",
    surface: "#ffffff",
    line: "#d8dbe8",
    ink: "#1e2246",
    soft: "#8a8fb0",
    accent: "#3f4aa8",
    gold: "#a87818",
    red: "#a93a46",
    green: "#3b7550",
  },
  latte: {
    rail: "#dce0e8",
    railInk: "#4c4f69",
    ground: "#e6e9ef",
    surface: "#eff1f5",
    line: "#ccd0da",
    ink: "#4c4f69",
    soft: "#9ca0b0",
    accent: "#8839ef",
    gold: "#df8e1d",
    red: "#d20f39",
    green: "#40a02b",
  },
  "weaver-night": {
    rail: "#0e1020",
    railInk: "#e6e7f2",
    ground: "#14162b",
    surface: "#1c1f39",
    line: "#30345a",
    ink: "#e6e7f2",
    soft: "#6a6f96",
    accent: "#9099f0",
    gold: "#e2b85c",
    red: "#ef8c95",
    green: "#8bcb9c",
  },
  frappe: {
    rail: "#232634",
    railInk: "#c6d0f5",
    ground: "#292c3c",
    surface: "#303446",
    line: "#414559",
    ink: "#c6d0f5",
    soft: "#737994",
    accent: "#ca9ee6",
    gold: "#e5c890",
    red: "#e78284",
    green: "#a6d189",
  },
  macchiato: {
    rail: "#181926",
    railInk: "#cad3f5",
    ground: "#1e2030",
    surface: "#24273a",
    line: "#363a4f",
    ink: "#cad3f5",
    soft: "#6e738d",
    accent: "#c6a0f6",
    gold: "#eed49f",
    red: "#ed8796",
    green: "#a6da95",
  },
  mocha: {
    rail: "#11111b",
    railInk: "#cdd6f4",
    ground: "#181825",
    surface: "#1e1e2e",
    line: "#313244",
    ink: "#cdd6f4",
    soft: "#6c7086",
    accent: "#cba6f7",
    gold: "#f9e2af",
    red: "#f38ba8",
    green: "#a6e3a1",
  },
};

const dayInfo = (l: DayLook): [Swatch, string, string, string?] =>
  l === "weaver" ? [LOOKS["weaver-day"], "Cortado", t("Weaver's own: indigo ink on pale cloth, with gold thread.")] : [LOOKS.latte, "Latte", t("Soft pastels on milky white."), "Catppuccin"];

const nightInfo = (l: NightLook): [Swatch, string, string, string?] =>
  l === "weaver"
    ? [LOOKS["weaver-night"], "Ristretto", t("Weaver's own: deep indigo dye, lit by gold.")]
    : l === "frappe"
      ? [LOOKS.frappe, "Frappé", t("The gentlest dark: muted and cool."), "Catppuccin"]
      : l === "macchiato"
        ? [LOOKS.macchiato, "Macchiato", t("Deeper, still soft."), "Catppuccin"]
        : [LOOKS.mocha, "Mocha", t("The darkest, with the brightest pastels."), "Catppuccin"];

/** A tiny Weaver window: the rail, a character card, an action button and the gold "to do" mark. */
function MiniWeaver({ s }: { s: Swatch }) {
  return (
    <span aria-hidden className="flex h-16 overflow-hidden rounded-md sm:h-20" style={{ background: s.ground, boxShadow: `inset 0 0 0 1px ${s.line}` }}>
      <span className="flex w-[24%] flex-col gap-1.5 p-2" style={{ background: s.rail }}>
        <span className="mb-1 h-2.5 w-2.5 rounded-sm" style={{ background: s.gold }} />
        {[0.9, 0.55, 0.55, 0.55].map((o, i) => (
          <span key={i} className="h-1.5 rounded-full" style={{ background: s.railInk, opacity: o, width: i === 0 ? "80%" : "65%" }} />
        ))}
      </span>
      <span className="flex flex-1 flex-col gap-1.5 p-2">
        <span className="flex flex-1 flex-col gap-1 rounded p-1.5" style={{ background: s.surface, boxShadow: `inset 0 0 0 1px ${s.line}` }}>
          <span className="h-2 w-1/2 rounded-full" style={{ background: s.ink }} />
          <span className="h-1 w-3/4 rounded-full" style={{ background: s.soft }} />
          <span className="h-1 w-2/3 rounded-full" style={{ background: s.soft }} />
          <span className="mt-auto flex items-center gap-1">
            <span className="h-2.5 w-8 rounded-sm" style={{ background: s.accent }} />
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.gold }} />
            <span className="ml-auto h-1.5 w-1.5 rounded-full" style={{ background: s.green }} />
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.red }} />
          </span>
        </span>
      </span>
    </span>
  );
}

/** One choice as a card, with a real radio button inside so keyboards and screen readers work as usual. */
function Pickable({ name, checked, onPick, children, label, wide }: { name: string; checked: boolean; onPick: () => void; children: ReactNode; label: string; wide?: boolean }) {
  return (
    <label
      className={cx(
        "group relative flex cursor-pointer flex-col gap-2 rounded-xl border bg-card p-2.5 transition-[border-color,box-shadow,transform]",
        "hover:-translate-y-0.5 hover:border-indigo/60 has-focus-visible:ring-3 has-focus-visible:ring-indigo/40 motion-reduce:hover:translate-y-0",
        checked ? "border-indigo shadow-[0_0_0_1px_var(--indigo)]" : "border-line",
        wide && "sm:col-span-2",
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onPick} className="sr-only" aria-label={label} />
      {checked && (
        <span aria-hidden className="absolute -top-2 -right-2 z-10 grid size-6 place-items-center rounded-full bg-indigo text-on-indigo shadow-sm">
          <Check className="size-3.5" strokeWidth={3} />
        </span>
      )}
      {children}
    </label>
  );
}

function LookGallery<L extends string>({
  name,
  looks,
  value,
  onPick,
  info,
  heading,
  icon,
  active,
}: {
  name: string;
  looks: L[];
  value: L;
  onPick: (l: L) => void;
  info: (l: L) => [Swatch, string, string, string?];
  heading: string;
  icon: ReactNode;
  active: boolean;
}) {
  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend className="mb-2.5 flex items-center gap-2 font-medium">
        {icon} {heading}
        {active && <span className="rounded-full bg-moss-wash px-2 py-px text-xs font-medium text-moss">{t("showing now")}</span>}
      </legend>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(7rem,100%),1fr))] gap-3 md:grid-cols-2 lg:grid-cols-4">
        {looks.map((l) => {
          const [swatch, title, hint, family] = info(l);
          return (
            <Pickable key={l} name={name} checked={value === l} onPick={() => onPick(l)} label={title}>
              <MiniWeaver s={swatch} />
              <span className="px-0.5">
                <span className="flex flex-wrap items-baseline gap-x-1.5">
                  <span className="font-serif text-[1.05rem] leading-tight font-bold">{title}</span>
                  {family && <span className="text-xs text-ink-soft">{family}</span>}
                </span>
                <span className="mt-0.5 line-clamp-1 text-sm leading-snug text-ink-soft" title={hint}>
                  {hint}
                </span>
              </span>
            </Pickable>
          );
        })}
      </div>
    </fieldset>
  );
}

const FONT_INFO: Record<Font, [string, string, string]> = {
  storybook: ["Storybook", '"Alegreya", Georgia, serif', msg("Book-like headings, easy reading.")],
  jetbrains: ["JetBrains Mono", '"JetBrains Mono Variable", monospace', msg("Crisp terminal look, the font behind JetBrains Mono Nerd Font.")],
  maple: ["Maple Mono", '"Maple Mono", monospace', msg("Rounded and relaxed, with handwritten italics.")],
  hyperlegible: ["Atkinson Hyperlegible", '"Atkinson Hyperlegible", system-ui, sans-serif', msg("Made for low vision: every letter is easy to tell apart.")],
};

const SIZE_NAMES: Record<TextSize, string> = { small: msg("Small"), normal: msg("Normal"), large: msg("Large"), xlarge: msg("Extra large") };
const SPACING_NAMES: Record<Spacing, string> = { normal: msg("Normal"), relaxed: msg("Relaxed") };
const CONTRAST_NAMES: Record<Contrast, string> = { standard: msg("Standard"), high: msg("High") };
const RADIUS_NAMES: Record<Radius, string> = { sharp: msg("Sharp"), normal: msg("Normal"), round: msg("Round") };
const MOTION_NAMES: Record<Motion, string> = { system: msg("Follow my system"), reduce: msg("Always reduced") };

/** A row of choices as one radio group. */
function Segmented<T extends string>({ label, hint, value, options, names, onPick }: { label: string; hint?: string; value: T; options: T[]; names: Record<T, string>; onPick: (v: T) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="font-medium">{label}</p>
      {hint && <p className="text-sm text-ink-soft">{hint}</p>}
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1 rounded-xl bg-sunken p-1">
        {options.map((o) => (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={value === o}
            onClick={() => onPick(o)}
            className={cx("min-w-[5.5rem] flex-1 rounded-lg px-3 py-2 font-medium transition-colors", value === o ? "bg-card text-indigo shadow-sm" : "text-ink-soft hover:text-ink")}
          >
            {t(names[o])}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Settings > Appearance comes in two parts, each its own section: the look (light or dark, palette and
 * details) and reading comfort (font, size, spacing, contrast).
 */
export function AppearanceSettings({ part = "look" }: { part?: "look" | "reading" }) {
  const { appearance: a, theme, set } = useTheme();
  const modes: [ThemeChoice, string, typeof Sun][] = [
    ["system", t("Follow my system"), Monitor],
    ["light", t("Always light"), Sun],
    ["dark", t("Always dark"), Moon],
  ];
  const showDay = a.mode !== "dark";
  const showNight = a.mode !== "light";
  return (
    <section className="flex flex-col gap-5 stitched rounded-xl border border-line bg-surface p-5 shadow-xs">
      {/* Phones: the section dropdown above already names it. */}
      {part === "look" ? (
        <div className="max-md:sr-only">
          <h3 className="font-serif text-2xl font-bold">{t("Appearance")}</h3>
          <p className="mt-1 text-ink-soft">{t("How Weaver looks on this device.")}</p>
        </div>
      ) : (
        <div>
          <h3 className="font-serif text-2xl font-bold">{t("Reading comfort")}</h3>
          <p className="mt-1 text-ink-soft">{t("Applies everywhere, printing included.")}</p>
        </div>
      )}
      {part === "look" && (
        <>
          <div role="radiogroup" aria-label={t("Light or dark")} className="grid grid-cols-3 gap-1 rounded-xl bg-sunken p-1">
            {modes.map(([value, label, Icon]) => {
              const on = a.mode === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => set({ mode: value })}
                  className={cx(
                    // Phones: icon above the words, so "Follow system" fits instead of being cut off.
                    "flex flex-col items-center justify-center gap-1 rounded-lg px-2 py-2 text-sm leading-tight font-medium transition-colors sm:flex-row sm:gap-2 sm:py-2.5 sm:text-[0.95rem]",
                    on ? "bg-card text-indigo shadow-sm" : "text-ink-soft hover:text-ink",
                  )}
                >
                  <Icon aria-hidden className="size-4 shrink-0" />
                  <span className="text-center">{label}</span>
                </button>
              );
            })}
          </div>

          {showDay && (
            <LookGallery<DayLook>
              name="day-look"
              looks={DAY_LOOKS}
              value={a.day}
              onPick={(day) => set({ day })}
              info={dayInfo}
              heading={a.mode === "system" ? t("By day") : t("Light look")}
              icon={<Sun aria-hidden className="size-4 text-gold" />}
              active={a.mode === "system" && theme === "light"}
            />
          )}
          {showNight && (
            <LookGallery<NightLook>
              name="night-look"
              looks={NIGHT_LOOKS}
              value={a.night}
              onPick={(night) => set({ night })}
              info={nightInfo}
              heading={a.mode === "system" ? t("By night") : t("Dark look")}
              icon={<Moon aria-hidden className="size-4 text-indigo" />}
              active={a.mode === "system" && theme === "dark"}
            />
          )}
          {a.mode === "system" && <p className="-mt-3 text-sm text-ink-soft">{t("Follows your system.")}</p>}
        </>
      )}
      {part === "reading" && (
        <fieldset className="flex flex-col gap-2.5">
          <legend className="mb-2.5 font-medium">{t("Font")}</legend>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(7rem,100%),1fr))] gap-3 md:grid-cols-2 2xl:grid-cols-4">
            {FONTS.map((f) => {
              const [title, family, hint] = FONT_INFO[f];
              return (
                <Pickable key={f} name="font" checked={a.font === f} onPick={() => set({ font: f })} label={title}>
                  <span aria-hidden className="flex flex-col rounded-md bg-sunken/70 px-3 py-2" style={{ fontFamily: family }}>
                    <span className="truncate text-lg leading-tight font-bold">Thalia Brightwater</span>
                    <span className="truncate text-sm text-ink-soft italic">{t("Level 3 Bard, AC 14")}</span>
                  </span>
                  <span className="px-0.5">
                    <span className="block font-medium">{title}</span>
                    <span className="line-clamp-1 text-sm leading-snug text-ink-soft" title={t(hint)}>
                      {t(hint)}
                    </span>
                  </span>
                </Pickable>
              );
            })}
          </div>
        </fieldset>
      )}

      {part === "look" && (
        <div className="flex flex-col gap-5 border-t border-line pt-5">
          <div>
            <h4 className="font-serif text-xl font-bold">{t("Details")}</h4>
            <p className="text-sm text-ink-soft">{t("Small touches on top of the look.")}</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <p className="font-medium">{t("Accent colour")}</p>
            <p className="text-sm text-ink-soft">{t("Buttons, links and highlights.")}</p>
            <div role="radiogroup" aria-label={t("Accent colour")} className="flex flex-wrap gap-2">
              {APP_ACCENTS.map((id) => {
                const name = ACCENTS.find(([x]) => x === id)?.[1] ?? id;
                const on = a.accent === id;
                return (
                  <button
                    key={id || "default"}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={id ? t(name) : t("The look's own")}
                    title={id ? t(name) : t("The look's own")}
                    data-accent={id || undefined}
                    onClick={() => set({ accent: id })}
                    className={cx("grid size-9 place-items-center rounded-full border-2", on ? "border-ink" : "border-line")}
                    style={{ background: id ? "var(--indigo)" : "var(--surface)" }}
                  >
                    {on && <Check className="size-4" style={{ color: id ? "var(--on-indigo)" : "var(--ink)" }} />}
                  </button>
                );
              })}
            </div>
          </div>
          <Segmented label={t("Corners")} value={a.radius} options={RADII} names={RADIUS_NAMES} onPick={(radius) => set({ radius })} />
          <Segmented label={t("Animations")} hint={t("Reduced turns off movement.")} value={a.motion} options={MOTIONS} names={MOTION_NAMES} onPick={(motion) => set({ motion })} />
        </div>
      )}

      {part === "reading" && (
        <div className="flex flex-col gap-5">
          <Segmented label={t("Text size")} value={a.size} options={SIZES} names={SIZE_NAMES} onPick={(size) => set({ size })} />
          <Segmented label={t("Spacing")} hint={t("Looser lines and letters.")} value={a.spacing} options={SPACINGS} names={SPACING_NAMES} onPick={(spacing) => set({ spacing })} />
          <Segmented
            label={t("Contrast")}
            hint={t("Darker secondary text and stronger borders.")}
            value={a.contrast}
            options={CONTRASTS}
            names={CONTRAST_NAMES}
            onPick={(contrast) => set({ contrast })}
          />
          <p className="rounded-lg border border-line bg-sunken/60 p-3 font-serif">
            <strong>{t("Thalia Brightwater")}</strong> · {t("Level 3 Bard, AC 14")}. <span className="text-ink-soft">{t("Hit points, spell slots and limited uses come back after a long rest.")}</span>
          </p>
        </div>
      )}
    </section>
  );
}
