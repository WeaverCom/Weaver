/**
 * Shared interface pieces. Every screen builds from these so buttons, fields, notices and menus look
 * and behave the same everywhere. They wrap shadcn/ui components (src/components/ui), whose colors
 * come from the Weaver palette in index.css.
 */
import { Children, useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Info, TriangleAlert, X } from "lucide-react";
import { Button as UIButton } from "@/components/ui/button";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs as UITabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { t } from "@/i18n";
import { RollText } from "./rollable";

/** Joins class names; later Tailwind classes win over earlier ones of the same kind (w-auto over w-full). */
export const cx = (...parts: (string | false | null | undefined)[]) => twMerge(parts.filter(Boolean).join(" "));

type Variant = "primary" | "secondary" | "quiet" | "danger" | "gold";
const VARIANTS = { primary: "default", secondary: "outline", quiet: "ghost", danger: "danger", gold: "gold" } as const;

export function Button({ variant = "secondary", size = "md", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg" }) {
  return <UIButton type="button" variant={VARIANTS[variant]} size={size === "md" ? "default" : size} {...rest} />;
}

/** A button standing on a character's panel: in the panel's own ink. */
export const ON_PANEL = "border-current/45 bg-transparent text-current hover:border-current hover:bg-transparent hover:text-current";

/** The chosen place in a phone's bottom bar: underlined, as beside a character on a computer. */
export const CHOSEN_ON_BAR = "font-bold underline decoration-2 underline-offset-[7px]";

/** Class names for native inputs and textareas, matching the shadcn/ui fields. */
export const inputClass =
  "w-full min-w-0 rounded-lg border border-input bg-card px-3 py-1.5 text-[0.95rem] text-ink shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive";

/** A labelled field. `hint` explains what the value does, in one short sentence. */
export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx("flex min-w-0 flex-col gap-1.5", className)}>
      <span className="text-sm font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="text-sm text-ink-soft">{hint}</span>}
    </label>
  );
}

export interface SelectOption {
  value: string;
  label: ReactNode;
  disabled?: boolean;
}
/** Radix can't hold "" as a value; options meaning "none" use this instead. */
const NONE = "__none__";

/**
 * A dropdown (shadcn/ui Select). Takes plain options, or groups of options with a heading. An option
 * whose value is "" works ("All saves", "None").
 */
export function SelectBox({
  value,
  onValueChange,
  options = [],
  groups,
  placeholder,
  className,
  size = "default",
  disabled,
  ...aria
}: {
  value: string;
  onValueChange: (value: string) => void;
  options?: SelectOption[];
  groups?: { label: string; options: SelectOption[] }[];
  placeholder?: string;
  className?: string;
  size?: "sm" | "default";
  disabled?: boolean;
  "aria-label"?: string;
  id?: string;
}) {
  const item = (o: SelectOption) => (
    <SelectItem key={o.value || NONE} value={o.value || NONE} disabled={o.disabled}>
      {o.label}
    </SelectItem>
  );
  return (
    <Select value={value === "" && !placeholder ? NONE : value} onValueChange={(v) => onValueChange(v === NONE ? "" : v)} disabled={disabled}>
      <SelectTrigger size={size} {...aria} className={cx("w-full bg-card text-[0.95rem] text-ink shadow-xs data-[size=default]:h-9", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent position="popper" className="max-h-[min(20rem,var(--radix-select-content-available-height))]">
        {options.map(item)}
        {groups?.map((g) => (
          <SelectGroup key={g.label}>
            <SelectLabel>{g.label}</SelectLabel>
            {g.options.map(item)}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}

type Tone = "info" | "warn" | "error" | "ok";
const TONES: Record<Tone, string> = {
  info: "border-indigo/30 bg-indigo-wash text-ink [&>svg]:text-indigo",
  warn: "border-gold/50 bg-gold-wash text-ink [&>svg]:text-gold",
  error: "border-madder/40 bg-madder-wash text-ink [&>svg]:text-madder",
  ok: "border-moss/40 bg-moss-wash text-ink [&>svg]:text-moss",
};
const TONE_ICONS: Record<Tone, typeof Info> = { info: Info, warn: TriangleAlert, error: CircleAlert, ok: CircleCheck };

/** A notice. Errors say what happened and how to fix it. */
export function Note({
  tone = "info",
  title,
  children,
  onDismiss,
  slim,
  className,
  ...rest
}: {
  "data-notice"?: boolean;
  /** On phones, one line: the title and what to press, side by side. */
  slim?: boolean;
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  onDismiss?: () => void;
  className?: string;
}) {
  const Icon = TONE_ICONS[tone];
  return (
    <div
      {...rest}
      role={tone === "error" ? "alert" : "status"}
      className={cx("flex items-start gap-3 rounded-lg border px-3.5 py-2.5", slim && "max-md:items-center max-md:gap-2 max-md:py-1.5 max-md:pl-3", TONES[tone], className)}
    >
      <Icon aria-hidden className={cx("mt-[0.2rem] size-[1.05rem] shrink-0", slim && "max-md:hidden")} />
      <div className={cx("min-w-0 flex-1", slim && "max-md:flex max-md:flex-wrap max-md:items-center max-md:justify-between max-md:gap-x-3 max-md:gap-y-1")}>
        {title && <p className={cx("font-bold", slim && "max-md:min-w-0 max-md:flex-1 max-md:text-sm max-md:leading-tight")}>{title}</p>}
        {children}
      </div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} aria-label={t("Dismiss")} className={cx("-mr-1 rounded p-1 text-ink-soft hover:bg-ink/5 hover:text-ink", slim && "max-md:p-2")}>
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

const BADGES: Record<string, string> = {
  official: "border-indigo/40 bg-indigo-wash/60 text-indigo",
  private: "border-gold/50 bg-gold-wash/70 text-gold",
  community: "border-madder/40 bg-madder-wash/60 text-madder",
  yours: "border-moss/40 bg-moss-wash/70 text-moss",
  neutral: "border-line text-ink-soft",
};
export function Badge({ tone = "neutral", children, title }: { tone?: keyof typeof BADGES; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={cx("inline-flex h-5 items-center rounded-md border px-1.5 text-xs font-medium whitespace-nowrap", BADGES[tone])}>
      {children}
    </span>
  );
}

/** Segmented control for switching between views of the same thing (shadcn/ui Tabs). */
export function Tabs<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
  stretch,
  scroll,
  column,
}: {
  value: T;
  options: [T, ReactNode][];
  onChange: (v: T) => void;
  label: string;
  className?: string;
  /** Fill the width, every tab the same size (the phone's bottom bar). */
  stretch?: boolean;
  /** Phones too: one row that scrolls sideways, instead of wrapping onto more lines. */
  scroll?: boolean;
  /** One under the other, large, in the ink of the panel they stand on. */
  column?: boolean;
}) {
  const list = useRef<HTMLDivElement>(null);
  /** Which sides have tabs hidden past the edge: that side fades, a hint that the row scrolls. */
  const [more, setMore] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    const el = list.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
  }, []);
  /** Brings the chosen tab into view when the row is wider than its space (on a change, and when the row resizes). */
  const center = useCallback((smooth: boolean) => {
    const el = list.current;
    const active = el?.querySelector<HTMLElement>('[data-state="active"]');
    if (!el || !active) return;
    if (el.scrollWidth <= el.clientWidth) {
      el.scrollLeft = 0;
      return;
    }
    // Measured against the row itself (offsetLeft would be against the nearest positioned ancestor).
    const offset = active.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft;
    const left = Math.max(0, offset - (el.clientWidth - active.offsetWidth) / 2);
    el.scrollTo({ left, behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" });
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs again when the chosen tab changes; it reads it from the DOM
  useEffect(() => {
    center(true);
    measure();
  }, [value, center, measure]);
  useEffect(() => {
    const el = list.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      center(false);
      measure();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [center, measure]);
  const fade =
    more.left && more.right
      ? "[mask-image:linear-gradient(to_right,transparent,black_2rem,black_calc(100%-2rem),transparent)]"
      : more.right
        ? "[mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)]"
        : more.left
          ? "[mask-image:linear-gradient(to_left,black_calc(100%-2.5rem),transparent)]"
          : undefined;
  return (
    // Phones: the tabs wrap onto more lines, so none hides past the edge (`scroll` keeps one row instead). Wider screens: one row, which
    // scrolls sideways inside itself (with a fade on the hidden side) rather than widening the page.
    // `stretch` (the phone's bottom bar): equal buttons, in the ink of the panel they stand on.
    <UITabs value={value} onValueChange={(v) => onChange(v as T)} orientation={column ? "vertical" : "horizontal"} className={cx("max-w-full min-w-0", stretch && "w-full", className)}>
      <TabsList
        ref={list}
        onScroll={measure}
        aria-label={label}
        className={cx(
          column
            ? "w-full items-start justify-start overflow-visible bg-transparent p-0 text-current"
            : "h-10 max-w-full justify-start gap-x-5 overflow-x-auto bg-transparent p-0 [scrollbar-width:none] group-data-horizontal/tabs:h-10",
          column ? "" : stretch ? "w-full gap-x-0 text-current group-data-horizontal/tabs:h-auto" : !scroll && "max-sm:flex-wrap max-sm:overflow-visible max-sm:group-data-horizontal/tabs:h-auto",
          !column && !stretch && !scroll && "max-sm:[mask-image:none]",
          !column && fade,
        )}
      >
        {options.map(([v, text]) => (
          <TabsTrigger
            key={v}
            value={v}
            // A view switch, not tabs with panels: don't point screen readers at panels that don't exist.
            aria-controls={undefined}
            className={cx(
              // Words, not buttons in a box: the chosen one is darker, heavier and underlined with a thread.
              "border-0 bg-transparent px-0 text-ink-soft shadow-none! after:bg-current group-data-horizontal/tabs:after:bottom-0.5 hover:text-ink data-active:bg-transparent data-active:font-bold data-active:text-ink data-active:after:opacity-100 dark:data-active:bg-transparent dark:data-active:text-ink",
              column
                ? "h-9 flex-none text-lg text-current group-data-vertical/tabs:w-auto hover:text-current hover:underline hover:underline-offset-4 data-active:text-current data-active:no-underline group-data-vertical/tabs:after:inset-x-0 group-data-vertical/tabs:after:inset-y-auto group-data-vertical/tabs:after:right-0 group-data-vertical/tabs:after:bottom-0.5 group-data-vertical/tabs:after:h-0.5 group-data-vertical/tabs:after:w-auto dark:text-current dark:hover:text-current dark:data-active:text-current"
                : stretch
                  ? "h-12 min-w-0 flex-1 px-1 text-[min(1rem,4.2vw)] leading-tight text-current after:hidden hover:text-current data-active:text-current data-active:underline data-active:decoration-2 data-active:underline-offset-[7px] dark:text-current dark:hover:text-current dark:data-active:text-current"
                  : cx("h-full flex-none text-[1.02rem]", !scroll && "max-sm:h-8"),
            )}
          >
            {text}
          </TabsTrigger>
        ))}
      </TabsList>
    </UITabs>
  );
}

/** One number with its label (AC, speed...). `hint` says where the number comes from. */
export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="flex min-w-[7.5rem] flex-col rounded-lg border border-line bg-surface px-3 py-2 print:min-w-0 print:break-inside-avoid">
      <span className="font-serif text-2xl leading-tight font-bold">{value}</span>
      <span className="text-sm text-ink-soft">{label}</span>
      {hint && <span className="mt-0.5 text-xs text-ink-soft/90">{hint}</span>}
    </div>
  );
}

/** **bold** spans inside a line of pack text. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <RollText key={i} text={part} />));
}

/**
 * Long rules text from packs, which converters write as lines with light markup: paragraphs,
 * "- " list items, **bold** run-in headings and "| a | b |" tables. Rendered as real paragraphs,
 * lists and tables, never as HTML from the pack.
 */
export function RulesText({ children, className }: { children: ReactNode; className?: string }) {
  if (typeof children !== "string") {
    return <div className={cx("max-w-[72ch] font-serif text-[1.02rem] leading-relaxed whitespace-pre-line text-ink", className)}>{children}</div>;
  }
  const lines = children
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const blocks: ReactNode[] = [];
  for (let i = 0; i < lines.length; ) {
    if (lines[i].startsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].startsWith("|")) {
        const cells = lines[i]
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((c) => c.trim());
        if (!cells.every((c) => /^-+$/.test(c))) rows.push(cells);
        i++;
      }
      const [head, ...body] = rows;
      blocks.push(
        <div key={blocks.length} className="overflow-x-auto">
          <table className="my-1 min-w-[50%] border-collapse font-sans text-sm">
            <thead>
              <tr>
                {head.map((h, k) => (
                  <th key={k} className="border-b border-ink/30 px-2 py-1 text-left font-bold">
                    {inline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, k) => (
                <tr key={k} className="odd:bg-sunken/60">
                  {r.map((c, m) => (
                    <td key={m} className="px-2 py-0.5 align-top">
                      {inline(c)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
    } else if (lines[i].startsWith("- ")) {
      const items: string[] = [];
      while (i < lines.length && lines[i].startsWith("- ")) items.push(lines[i++].slice(2));
      blocks.push(
        <ul key={blocks.length} className="list-disc space-y-1 pl-5 marker:text-ink-soft">
          {items.map((it, k) => (
            <li key={k}>{inline(it)}</li>
          ))}
        </ul>,
      );
    } else {
      blocks.push(<p key={blocks.length}>{inline(lines[i++])}</p>);
    }
  }
  return <div className={cx("max-w-[72ch] space-y-2 font-serif text-[1.02rem] leading-relaxed text-ink", className)}>{blocks}</div>;
}

/** Collapsible detail with a consistent marker. */
export function Disclosure({ summary, children, className, open, onToggle }: { summary: ReactNode; children: ReactNode; className?: string; open?: boolean; onToggle?: (open: boolean) => void }) {
  return (
    <details open={open} className={cx("group", className)} onToggle={onToggle && ((e) => onToggle(e.currentTarget.open))}>
      <summary className="flex list-none items-start gap-1.5 rounded-md py-1 marker:content-none [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="size-4 shrink-0 translate-y-[0.2rem] text-ink-soft transition-transform group-open:rotate-90" />
        <span className="min-w-0 flex-1">{summary}</span>
      </summary>
      <div className="pb-2 pl-[1.375rem]">{children}</div>
    </details>
  );
}

/** "Cantrip" or "Level 3", for spell levels. */
export const spellLevelName = (n: number) => (n === 0 ? t("Cantrip") : t("Level {n}", { n }));

export const fmtMod = (n: number) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

/** A toggle in a set of options (skills, conditions...). */
export function Chip({ on, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { on: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      {...rest}
      className={cx(
        "inline-flex h-8 items-center gap-1 rounded-md border px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        on ? "border-indigo bg-indigo text-on-indigo shadow-xs" : "border-input bg-card hover:border-indigo/60 hover:bg-indigo-wash/60 hover:text-indigo",
        className,
      )}
    />
  );
}

/** "2 of 3 chosen": gold while picks are left, plain when complete. */
export function Count({ have, of, noun }: { have: number; of: number; noun?: string }) {
  const left = have < of;
  return (
    <span className={cx("rounded-md px-1.5 py-px text-xs font-medium whitespace-nowrap", left ? "bg-gold-fill text-on-gold" : "text-ink-soft")}>
      {noun ? t("{have} of {of} {noun}", { have, of, noun }) : t("{have} of {of} chosen", { have, of })}
    </span>
  );
}

/**
 * One option in a list the player chooses from: name and short facts on the line, full rules text
 * when opened, and the action button always visible.
 */
export function OptionRow({
  name,
  meta,
  blurb,
  action,
  children,
  muted,
}: {
  name: ReactNode;
  meta?: ReactNode;
  /** One line saying what it is, visible without opening. */
  blurb?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  muted?: boolean;
}) {
  return (
    <li className={cx("flex items-start gap-3 px-3 py-1", muted && "opacity-60")}>
      <Disclosure
        className="min-w-0 flex-1"
        summary={
          <span className="flex flex-col">
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-medium">{name}</span>
              {meta && <span className="text-sm text-ink-soft">{meta}</span>}
            </span>
            {blurb && (
              <span className="line-clamp-2 text-sm leading-snug text-ink-soft" title={typeof blurb === "string" ? blurb : undefined}>
                {blurb}
              </span>
            )}
          </span>
        }
      >
        {children}
      </Disclosure>
      {action && <div className="shrink-0 pt-0.5">{action}</div>}
    </li>
  );
}

/** A bordered list of OptionRows, in pages so it never runs long. `pageKey` (the search) goes back to page one. */
export function OptionList({ children, empty, pageKey }: { children: ReactNode; empty?: boolean; pageKey?: unknown }) {
  const { shown, pager } = usePaged(Children.toArray(children), OPTIONS_PER_PAGE, { key: pageKey });
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface">
      <ul className="divide-y divide-line">{empty ? <li className="px-3 py-2 text-ink-soft">{t("Nothing matches. Clear the search, or turn on more packs in Packs.")}</li> : shown}</ul>
      {!empty && pager}
    </div>
  );
}
const OPTIONS_PER_PAGE = 8;

/** Rules text that shows its first lines right away, with "Read more" when it's long. */

export function Clamp({ text, lines = 4, className }: { text: string; lines?: 2 | 3 | 4 | 6; className?: string }) {
  const [open, setOpen] = useState(false);
  // Measured, so any text cut short offers "Read more" (and none that fits whole does).
  const box = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: new text may fit or not, so measure again
  useEffect(() => {
    const el = box.current?.firstElementChild as HTMLElement | null | undefined;
    if (!el || open) return;
    const check = () => setLong(el.scrollHeight > el.clientHeight + 1);
    check();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, text]);
  const clamp = { 2: "line-clamp-2", 3: "line-clamp-3", 4: "line-clamp-4", 6: "line-clamp-6" }[lines];
  return (
    <div ref={box} className={className}>
      <RulesText className={cx("text-[0.95rem]", !open && clamp)}>{text}</RulesText>
      {(long || open) && (
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="mt-0.5 text-sm font-medium text-indigo hover:underline">
          {open ? t("Show less") : t("Read more")}
        </button>
      )}
    </div>
  );
}

/** One of a few alternatives ("pick one"): a card with what it takes, and what clicking does. */
export function ChoiceCard({ title, lines, cta, recommended, onClick }: { title: string; lines: string[]; cta: string; recommended?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        "flex flex-1 flex-col gap-1.5 rounded-lg border border-line bg-surface p-4 text-left transition-colors hover:border-indigo hover:bg-indigo-wash/40",
        recommended && "border-indigo/60",
      )}
    >
      <span className="flex flex-wrap items-center gap-2 font-serif text-lg font-bold">
        {title}
        {recommended && <span className="rounded-md bg-indigo px-2 py-0.5 font-sans text-xs font-medium text-on-indigo">{t("Recommended")}</span>}
      </span>
      <ul className="list-disc space-y-0.5 pl-5 text-sm text-ink-soft">
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <span className="mt-auto pt-1 text-sm font-medium text-indigo">{cta}</span>
    </button>
  );
}

/** Previous / next controls under a long list. Renders nothing when everything fits on one page. */
export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (n: number) => void }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label={t("Pages")} className="flex items-center justify-between border-t border-line px-3 py-2 text-sm">
      <Button variant="quiet" size="sm" disabled={page <= 0} onClick={() => onPage(page - 1)} aria-label={t("Previous page")}>
        <ChevronLeft aria-hidden className="size-4" />
      </Button>
      <span className="text-ink-soft" aria-live="polite">
        {t("Page {n} of {total}", { n: page + 1, total: pages })}
      </span>
      <Button variant="quiet" size="sm" disabled={page >= pages - 1} onClick={() => onPage(page + 1)} aria-label={t("Next page")}>
        <ChevronRight aria-hidden className="size-4" />
      </Button>
    </nav>
  );
}

/**
 * Splits a long list into pages, with the Pager to put under it. The page goes back to the first when `key`
 * changes (a new search), and turns to the page holding `selected` whenever that changes (something picked
 * elsewhere), so the chosen item is always in view.
 */
export function usePaged<T>(items: readonly T[], size: number, opts: { key?: unknown; selected?: number } = {}) {
  const [state, setState] = useState<{ key: unknown; page: number; selected?: number }>({ key: opts.key, page: 0, selected: opts.selected });
  const pages = Math.ceil(items.length / size);
  let page = state.key === opts.key ? state.page : 0;
  if (opts.selected !== undefined && opts.selected >= 0 && opts.selected !== state.selected) page = Math.floor(opts.selected / size);
  if (state.key !== opts.key || state.page !== page || state.selected !== opts.selected) setState({ key: opts.key, page, selected: opts.selected });
  page = Math.min(page, Math.max(0, pages - 1));
  return {
    shown: items.slice(page * size, (page + 1) * size),
    pages,
    pager: <Pager page={page} pages={pages} onPage={(n) => setState((s) => ({ ...s, page: n }))} />,
  };
}

/** A list in pages, for lists drawn in a loop where a hook can't go: `children` draws the items on the page. */
export function Paged<T>({ items, size, pageKey, children }: { items: readonly T[]; size: number; pageKey?: unknown; children: (shown: T[]) => ReactNode }) {
  const p = usePaged(items, size, { key: pageKey });
  return (
    <>
      {children(p.shown)}
      {p.pager}
    </>
  );
}
