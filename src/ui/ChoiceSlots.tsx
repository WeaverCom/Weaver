/** Choices of several entries from a list (languages, weapons to master): a tab for each choice, what's picked, and the list. */
import { useState, type ReactNode } from "react";
import type { ContentRegistry, IndexedEntity } from "../core/registry";
import { Chip, Count, cx, Tabs } from "./kit";
import { Picker } from "./Picker";
import { Taken } from "./Spells";

export interface ChoiceSlot {
  source: string;
  label: string;
  count: number;
  /** By name. */
  picked: string[];
  options: IndexedEntity[];
  /** Names on offer that no pack describes. */
  named?: string[];
}

interface Props<S extends ChoiceSlot> {
  slots: S[];
  /** Names the tabs. */
  label: string;
  /** One of what's chosen ("language"). */
  noun: string;
  registry: ContentRegistry;
  /** Picks still to make in a choice. */
  left: (s: S) => number;
  nameOf?: (name: string) => string;
  meta?: (e: IndexedEntity) => string | undefined;
  /** A line under a choice's name. */
  about?: (s: S) => ReactNode;
  /** Shown when a choice isn't full and nothing is left to pick. */
  empty?: string;
  onPick: (source: string, name: string) => void;
  onUnpick: (source: string, name: string) => void;
}

export function ChoiceSlots<S extends ChoiceSlot>({ slots, label, noun, registry, left, nameOf = (n) => n, meta, about, empty, onPick, onUnpick }: Props<S>) {
  const [tab, setTab] = useState<string>();
  // The tab picked, else the first choice with something left.
  const open = slots.find((s) => s.source === tab) ?? slots.find((s) => left(s) > 0) ?? slots[0];
  if (!open) return null;
  const line = about?.(open);
  const named = open.named ?? [];
  return (
    <>
      {slots.length > 1 && (
        <Tabs
          scroll
          label={label}
          value={open.source}
          onChange={setTab}
          options={slots.map((s) => [
            s.source,
            <span key={s.source} className="inline-flex items-center gap-1.5">
              {s.label}
              <span className={cx("rounded-full px-1.5 text-xs font-medium", left(s) > 0 ? "bg-gold-wash text-ink" : "text-ink-soft")}>
                {s.picked.length}/{s.count}
              </span>
            </span>,
          ])}
        />
      )}
      <div className="flex flex-col gap-2 lg:min-h-0 lg:flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {slots.length === 1 && <strong className="font-serif text-lg">{open.label}</strong>}
          <Count have={open.picked.length} of={open.count} />
          {open.picked.map((name) => (
            <Taken key={name} name={nameOf(name)} onRemove={() => onUnpick(open.source, name)} />
          ))}
        </div>
        {line && <p className="text-sm text-ink-soft">{line}</p>}
        {left(open) > 0 && named.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {named.map((name) => (
              <Chip key={name} on={false} onClick={() => onPick(open.source, name)}>
                {name}
              </Chip>
            ))}
          </div>
        )}
        {left(open) > 0 && open.options.length > 0 && (
          <Picker
            key={open.source}
            several
            noun={noun}
            items={open.options}
            registry={registry}
            meta={meta}
            onChoose={(ref) => {
              const e = open.options.find((x) => x.ref === ref);
              if (e) onPick(open.source, e.name);
            }}
          />
        )}
        {empty && open.picked.length < open.count && open.options.length + named.length === 0 && <p className="text-ink-soft">{empty}</p>}
      </div>
    </>
  );
}
