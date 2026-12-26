/**
 * References in text (core/mentions.ts), on screen. `MentionArea` and `MentionInput` are drop-in text boxes:
 * typing `@` suggests things of the world (entries, characters), `#` rules content (spells, items...), and
 * picking one writes `@[Name]` / `#[Name]`. `MentionText` shows such text with each reference as a link
 * that opens what it points at.
 */
import { createContext, useContext, useId, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode, type TextareaHTMLAttributes } from "react";
import { BookOpen, User } from "lucide-react";
import type { IndexedEntity } from "../core/registry";
import { searchEntries, searchKey } from "../core/lore";
import { insertMention, splitMentions, typingMention, type Trigger } from "../core/mentions";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { findEntries } from "./CommandPalette";
import { EntityDetail, KIND_NAMES } from "./EntityDetail";
import { cx } from "./kit";
import { useRulesRegistry } from "./rules";
import { iconOf } from "./world/icons";
import { t } from "@/i18n";
import { txName } from "@/i18n/content";

/** Something of the world a text can point at with `@`. */
export interface WorldRef {
  id: string;
  name: string;
  /** Where it sits or what it is ("Bellhaven", "Player character"). */
  hint?: string;
  /** Its kind's icon name (world entries). */
  icon?: string;
  /** A few lines about it, shown when the reference is opened. */
  text?: string;
}

const WorldRefs = createContext<WorldRef[]>([]);

/** What `@` can point at on this screen: the campaign's world and its people. */
export function WorldRefsProvider({ refs, children }: { refs: WorldRef[]; children: ReactNode }) {
  return <WorldRefs.Provider value={refs}>{children}</WorldRefs.Provider>;
}

/** A campaign's world and people as `@` targets: its entries (with where they sit), then the party. */
export function worldRefsOf(
  campaign:
    | {
        lore: { types: { id: string; icon: string }[]; entries: { id: string; name: string; typeId: string; parentId?: string; fields: { value: string }[] }[] };
        party: { id: string; name: string }[];
      }
    | undefined,
): WorldRef[] {
  if (!campaign) return [];
  const { entries, types } = campaign.lore;
  return [
    ...entries.map((e) => ({
      id: e.id,
      name: e.name,
      hint: e.parentId ? entries.find((x) => x.id === e.parentId)?.name : undefined,
      icon: types.find((ty) => ty.id === e.typeId)?.icon,
      text: e.fields.find((f) => f.value.trim())?.value.slice(0, 600),
    })),
    ...campaign.party.map((p) => ({ id: p.id, name: p.name, hint: t("Party") })),
  ];
}

type Suggestion = { name: string; hint?: string; icon: ReactNode };

function useSuggestions(trigger: Trigger | undefined, query: string): Suggestion[] {
  const world = useContext(WorldRefs);
  const registry = useRulesRegistry();
  if (!trigger) return [];
  if (trigger === "@") {
    const list = query.trim() ? searchEntries(world, query, 6) : world.slice(0, 6);
    return list.map((w) => {
      const Icon = w.icon ? iconOf(w.icon) : User;
      return { name: w.name, hint: w.hint, icon: <Icon className="size-4 shrink-0 text-ink-soft" /> };
    });
  }
  if (!registry) return [];
  return findEntries(registry, query, 6).map((e) => ({ name: txName(e), hint: t(KIND_NAMES[e.kind]), icon: <BookOpen className="size-4 shrink-0 text-ink-soft" /> }));
}

type Field = HTMLTextAreaElement | HTMLInputElement;

const MIRRORED = [
  "boxSizing",
  "width",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "letterSpacing",
  "lineHeight",
  "textTransform",
  "wordSpacing",
  "textIndent",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
] as const;

/**
 * Where the caret is inside a text box, in pixels from the box's top left (after its own scrolling), and the
 * height of a line: a hidden copy of the box with the text up to the caret tells it.
 */
function caretPoint(el: Field, pos: number): { top: number; left: number; line: number } {
  const style = getComputedStyle(el);
  const copy = document.createElement("div");
  for (const k of MIRRORED) copy.style[k] = style[k];
  copy.style.position = "absolute";
  copy.style.visibility = "hidden";
  copy.style.whiteSpace = el instanceof HTMLTextAreaElement ? "pre-wrap" : "pre";
  copy.style.overflowWrap = "break-word";
  copy.textContent = el.value.slice(0, pos);
  const mark = document.createElement("span");
  mark.textContent = "\u200b";
  copy.appendChild(mark);
  document.body.appendChild(copy);
  const line = Number.parseFloat(style.lineHeight) || mark.offsetHeight || 20;
  const point = { top: mark.offsetTop - el.scrollTop, left: mark.offsetLeft - el.scrollLeft, line };
  copy.remove();
  return point;
}

/** Sets a text box's value as if typed, so React's onChange sees it. */
function setNativeValue(el: Field, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

function useMentionBox() {
  const ref = useRef<Field | null>(null);
  const [active, setActive] = useState<ReturnType<typeof typingMention>>();
  const [index, setIndex] = useState(0);
  /** Where the list opens: just under the caret, over the text. */
  const [at, setAt] = useState({ top: 0, left: 0 });
  const listId = useId();
  const items = useSuggestions(active?.trigger, active?.query ?? "");
  const open = !!active && items.length > 0;
  const check = (el: Field) => {
    const caret = el.selectionStart ?? el.value.length;
    const next = typingMention(el.value, caret);
    setActive(next);
    if (next) {
      const p = caretPoint(el, next.start);
      const width = Math.min(352, el.offsetWidth);
      setAt({ top: el.offsetTop + Math.min(el.offsetHeight, p.top + p.line + 4), left: el.offsetLeft + Math.max(0, Math.min(p.left, el.offsetWidth - width)) });
    }
    if (next?.query !== active?.query) setIndex(0);
  };
  const pick = (s: Suggestion) => {
    const el = ref.current;
    if (!el || !active) return;
    const caret = el.selectionStart ?? el.value.length;
    const r = insertMention(el.value, active.start, caret, active.trigger, s.name);
    setNativeValue(el, r.text);
    setActive(undefined);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(r.caret, r.caret);
    });
  };
  const onKeyDown = (e: KeyboardEvent<Field>) => {
    if (!open) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setIndex((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      pick(items[index]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setActive(undefined);
    }
  };
  const list = open && (
    <div
      id={listId}
      role="listbox"
      aria-label={active?.trigger === "@" ? t("People and places") : t("Rules")}
      style={{ top: at.top, left: at.left }}
      className="absolute z-30 w-[min(22rem,100%)] overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-lg"
    >
      {items.map((s, i) => (
        <button
          key={`${s.name}-${i}`}
          type="button"
          role="option"
          aria-selected={i === index}
          tabIndex={-1}
          // Keep the text box focused: pick on mouse down, before it would blur.
          onMouseDown={(e) => {
            e.preventDefault();
            pick(s);
          }}
          className={cx("flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm", i === index ? "bg-indigo-wash text-indigo" : "hover:bg-sunken")}
        >
          {s.icon}
          <span className="min-w-0 flex-1 truncate font-medium">{s.name}</span>
          {s.hint && <span className="shrink-0 truncate text-xs text-ink-soft">{s.hint}</span>}
        </button>
      ))}
    </div>
  );
  const fieldProps = {
    "aria-autocomplete": "list" as const,
    "aria-controls": open ? listId : undefined,
    onKeyDown,
    onKeyUp: (e: KeyboardEvent<Field>) => !["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(e.key) && check(e.currentTarget),
    onClick: (e: { currentTarget: Field }) => check(e.currentTarget),
    onBlur: () => setActive(undefined),
  };
  return { ref, list, fieldProps };
}

/** A textarea where `@` and `#` suggest references. Use it like a <textarea>. */
export function MentionArea({ className, wrapperClassName, onKeyDown, onBlur, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { wrapperClassName?: string }) {
  const box = useMentionBox();
  return (
    <div className={cx("relative", wrapperClassName)}>
      <textarea
        {...rest}
        ref={box.ref as React.RefObject<HTMLTextAreaElement>}
        className={cx("w-full", className)}
        {...box.fieldProps}
        onKeyDown={(e) => {
          box.fieldProps.onKeyDown(e);
          if (!e.defaultPrevented) onKeyDown?.(e);
        }}
        onBlur={(e) => {
          box.fieldProps.onBlur();
          onBlur?.(e);
        }}
      />
      {box.list}
    </div>
  );
}

/** A one-line text box where `@` and `#` suggest references. Use it like an <input>. */
export function MentionInput({ className, wrapperClassName, onKeyDown, onBlur, ...rest }: InputHTMLAttributes<HTMLInputElement> & { wrapperClassName?: string }) {
  const box = useMentionBox();
  return (
    <div className={cx("relative", wrapperClassName)}>
      <input
        {...rest}
        ref={box.ref as React.RefObject<HTMLInputElement>}
        className={cx("w-full", className)}
        {...box.fieldProps}
        onKeyDown={(e) => {
          box.fieldProps.onKeyDown(e);
          if (!e.defaultPrevented) onKeyDown?.(e);
        }}
        onBlur={(e) => {
          box.fieldProps.onBlur();
          onBlur?.(e);
        }}
      />
      {box.list}
    </div>
  );
}

/** Text with its references shown as links: `@` opens what the world says about it, `#` the rules. */
export function MentionText({ text, className }: { text: string; className?: string }) {
  return <span className={cx("whitespace-pre-line", className)}>{splitMentions(text).map((p, i) => (typeof p === "string" ? p : <MentionLink key={i} trigger={p.trigger} name={p.name} />))}</span>;
}

function MentionLink({ trigger, name }: { trigger: Trigger; name: string }) {
  const world = useContext(WorldRefs);
  const registry = useRulesRegistry();
  const key = searchKey(name);
  const ref = trigger === "@" ? world.find((w) => searchKey(w.name) === key) : undefined;
  const entity: IndexedEntity | undefined = trigger === "#" && registry ? findEntries(registry, name, 20).find((e) => searchKey(e.name) === key || searchKey(txName(e)) === key) : undefined;
  if (!ref && !entity) return <span className="font-medium">{name}</span>;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="font-medium text-indigo underline decoration-indigo/40 underline-offset-2 hover:decoration-indigo">
          {name}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-[min(26rem,var(--radix-popover-content-available-height))] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto text-sm">
        {ref ? (
          <div className="flex flex-col gap-1">
            <p className="font-serif text-lg font-bold">{ref.name}</p>
            {ref.hint && <p className="text-xs text-ink-soft">{ref.hint}</p>}
            {ref.text && <p className="whitespace-pre-line">{ref.text}</p>}
          </div>
        ) : entity && registry ? (
          <EntityDetail e={entity} registry={registry} compact />
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
