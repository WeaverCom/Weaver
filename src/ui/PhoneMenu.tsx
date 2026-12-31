/**
 * Getting around on phones, where a side list doesn't fit: a bar at the bottom with the main places and "More"
 * (`PhoneBar`), or a button that says where you are and that there's more (`PhoneMenu`). Both open the same panel,
 * with every place in it.
 */
import { type ReactNode, useState } from "react";
import { Check, ChevronUp } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { t } from "@/i18n";
import { CHOSEN_ON_BAR, cx } from "./kit";
import type { Look } from "./panels";

export interface MenuPlace<T extends string = string> {
  id: T;
  label: string;
  /** Shown before the name (a step's number or tick). */
  mark?: ReactNode;
  /** A word about it, after the name ("to do", "Connected"). */
  note?: string;
  disabled?: boolean;
  /** Starts a new group: a line above it. */
  apart?: boolean;
}

/** Every place, one under the other; `tiles`: in two columns. */
function Places<T extends string>({
  title,
  places,
  value,
  onPick,
  open,
  onClose,
  tiles,
}: {
  tiles?: boolean;
  title: string;
  places: MenuPlace<T>[];
  value: T;
  onPick: (id: T) => void;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="max-h-[85dvh] gap-3 rounded-t-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <SheetTitle className="pr-10 font-serif text-xl font-bold">{title}</SheetTitle>
        <SheetDescription className="sr-only">{t("Choose where to go")}</SheetDescription>
        <ul className={cx("-mx-1 min-h-0 overflow-y-auto p-1", tiles ? "grid grid-cols-2 gap-x-4" : "flex flex-col gap-1")}>
          {places.map(({ id, label, mark, note, disabled, apart }) => {
            const on = id === value;
            return (
              <li key={id} className={cx("min-w-0", apart && "mt-1 border-t-2 border-dashed border-line pt-2")}>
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
                    "flex min-h-12 w-full items-center gap-3 border-l-4 py-2 pl-3 text-left text-lg leading-tight [overflow-wrap:anywhere] disabled:opacity-50",
                    on ? "border-ink font-bold" : "border-transparent",
                  )}
                >
                  {mark}
                  <span className={"min-w-0 flex-1"}>{label}</span>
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
        className={cx("flex min-h-12 w-full flex-wrap items-center gap-x-2.5 border-b-2 border-ink py-1.5 text-left text-ink", className)}
      >
        <span className="sr-only">{label}: </span>
        {here?.mark}
        <span className="min-w-0 flex-1 basis-36 leading-tight font-semibold [overflow-wrap:anywhere]">
          {here?.label} {here?.note && <span className="text-xs font-normal text-ink-soft">{here.note}</span>}
        </span>
        <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-sm font-medium">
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
  look,
}: {
  /** The colour of the page it belongs to. */
  look: Look;
  label: string;
  all: string;
  places: MenuPlace<T>[];
  main: { id: T; short?: string }[];
  value: T;
  onPick: (id: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const button = (on: boolean) => cx("flex h-12 w-full items-center justify-center px-0.5 text-[min(1rem,4.1vw)] leading-tight", on && CHOSEN_ON_BAR);
  const elsewhere = !main.some((m) => m.id === value);
  return (
    <nav {...look} data-foot aria-label={label} className="panel no-print fixed inset-x-0 bottom-0 z-30 px-2 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
      <ul className="grid auto-cols-fr grid-flow-col gap-1">
        {main.map(({ id, short }) => {
          const p = places.find((x) => x.id === id);
          if (!p) return null;
          return (
            <li key={id} className="min-w-0">
              <button type="button" aria-current={id === value ? "page" : undefined} onClick={() => onPick(id)} className={button(id === value)}>
                <span className="max-w-full truncate py-2.5">{short ?? p.label}</span>
              </button>
            </li>
          );
        })}
        <li className="min-w-0">
          <button type="button" data-places aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} className={button(elsewhere)}>
            <span className="max-w-full truncate py-2.5">{t("More")}</span>
          </button>
        </li>
      </ul>
      <Places tiles title={all} places={places} value={value} onPick={onPick} open={open} onClose={() => setOpen(false)} />
    </nav>
  );
}
