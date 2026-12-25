/**
 * Getting around on phones, where a side list doesn't fit: a bar at the bottom with the main places and "More"
 * (`PhoneBar`), or a button that says where you are and that there's more (`PhoneMenu`). Both open the same panel,
 * with every place in it.
 */
import { type ReactNode, useState } from "react";
import { Check, ChevronUp, Ellipsis, type LucideIcon } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { t } from "@/i18n";
import { cx } from "./kit";

export interface MenuPlace<T extends string = string> {
  id: T;
  label: string;
  icon?: LucideIcon;
  /** Shown before the name instead of an icon (a step's number or tick). */
  mark?: ReactNode;
  /** A word about it, after the name ("to do", "Connected"). */
  note?: string;
  disabled?: boolean;
}

/** Every place: big icon buttons when they have icons, else one under the other. */
function Places<T extends string>({ title, places, value, onPick, open, onClose }: { title: string; places: MenuPlace<T>[]; value: T; onPick: (id: T) => void; open: boolean; onClose: () => void }) {
  const tiles = places.every((p) => p.icon);
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="max-h-[85dvh] gap-3 rounded-t-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <SheetTitle className="pr-10 font-serif text-xl font-bold">{title}</SheetTitle>
        <SheetDescription className="sr-only">{t("Choose where to go")}</SheetDescription>
        <ul className={cx("-mx-1 min-h-0 overflow-y-auto p-1", tiles ? "grid grid-cols-3 gap-2" : "flex flex-col gap-1")}>
          {places.map(({ id, label, icon: Icon, mark, note, disabled }) => {
            const on = id === value;
            return (
              <li key={id} className="min-w-0">
                <button
                  type="button"
                  data-place={id}
                  aria-current={on ? "page" : undefined}
                  disabled={disabled}
                  onClick={() => {
                    onPick(id);
                    onClose();
                  }}
                  className={cx(
                    "w-full rounded-lg border font-medium disabled:opacity-50",
                    tiles
                      ? "flex h-full min-h-20 flex-col items-center justify-center gap-1.5 px-1 py-2 text-center text-[min(0.875rem,3.7vw)] leading-tight [overflow-wrap:anywhere]"
                      : "flex min-h-11 items-center gap-3 px-3 py-2 text-left text-base",
                    on ? "border-indigo bg-indigo-wash text-indigo" : tiles ? "border-line bg-surface hover:bg-sunken" : "border-transparent hover:bg-sunken",
                  )}
                >
                  {Icon && <Icon className="size-6 shrink-0" aria-hidden />}
                  {mark}
                  <span className={cx("min-w-0", !tiles && "flex-1")}>{label}</span>
                  {note && <span className="shrink-0 text-xs font-normal text-ink-soft">{note}</span>}
                  {on && !tiles && <Check className="size-4 shrink-0" aria-hidden />}
                </button>
              </li>
            );
          })}
        </ul>
      </SheetContent>
    </Sheet>
  );
}

/** Where you are, and a button's words saying there's more ("All steps"). `label` names it for screen readers. */
export function PhoneMenu<T extends string>({
  label,
  all,
  places,
  value,
  onPick,
  className,
}: {
  label: string;
  all: string;
  places: MenuPlace<T>[];
  value: T;
  onPick: (id: T) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const here = places.find((p) => p.id === value);
  return (
    <>
      <button
        type="button"
        data-places
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={cx("flex min-h-12 w-full items-center gap-2.5 rounded-xl bg-indigo-wash px-3 py-1.5 text-left text-ink", className)}
      >
        <span className="sr-only">{label}: </span>
        {here?.mark}
        <span className="min-w-0 flex-1 leading-tight font-semibold [overflow-wrap:anywhere]">
          {here?.label} {here?.note && <span className="text-xs font-normal text-ink-soft">{here.note}</span>}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo px-2.5 py-1.5 text-sm font-medium text-on-indigo">
          {all} <ChevronUp className="size-4" aria-hidden />
        </span>
      </button>
      <Places title={all} places={places} value={value} onPick={onPick} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** The bar at the bottom: the `main` places (ids, with a shorter name when theirs is long), then "More". */
export function PhoneBar<T extends string>({
  label,
  all,
  places,
  main,
  value,
  onPick,
}: {
  label: string;
  all: string;
  places: MenuPlace<T>[];
  main: { id: T; short?: string }[];
  value: T;
  onPick: (id: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const button = (on: boolean) =>
    cx(
      "flex min-h-12 w-full flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 py-1 text-[min(0.75rem,3.1vw)] leading-tight font-medium",
      on ? "bg-indigo-wash text-indigo" : "text-ink-soft hover:bg-sunken hover:text-ink",
    );
  const elsewhere = !main.some((m) => m.id === value);
  return (
    <nav
      aria-label={label}
      className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] shadow-[0_-6px_20px_-12px_rgb(0_0_0/0.25)] backdrop-blur"
    >
      <ul className="grid auto-cols-fr grid-flow-col gap-1">
        {main.map(({ id, short }) => {
          const p = places.find((x) => x.id === id);
          if (!p) return null;
          const Icon = p.icon;
          return (
            <li key={id} className="min-w-0">
              <button type="button" aria-current={id === value ? "page" : undefined} onClick={() => onPick(id)} className={button(id === value)}>
                {Icon && <Icon className="size-5" aria-hidden />}
                <span className="max-w-full truncate">{short ?? p.label}</span>
              </button>
            </li>
          );
        })}
        <li className="min-w-0">
          <button type="button" data-places aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} className={button(elsewhere)}>
            <Ellipsis className="size-5" aria-hidden />
            <span className="max-w-full truncate">{t("More")}</span>
          </button>
        </li>
      </ul>
      <Places title={all} places={places} value={value} onPick={onPick} open={open} onClose={() => setOpen(false)} />
    </nav>
  );
}
