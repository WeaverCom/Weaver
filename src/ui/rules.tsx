/**
 * Rules text from packs, available anywhere in the interface. A <Term> is a word the player can click
 * to read its definition (from the packs' rules glossary, skills, actions, senses or conditions). When
 * the enabled packs don't define it, it renders as plain text: nothing here hard-codes rules.
 */
import { createContext, useContext, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ContentRegistry, IndexedEntity } from "../core/registry";
import { cx, RulesText } from "./kit";
import { t } from "@/i18n";

const RulesContext = createContext<ContentRegistry | null>(null);

export function RulesProvider({ registry, children }: { registry: ContentRegistry; children: ReactNode }) {
  return <RulesContext.Provider value={registry}>{children}</RulesContext.Provider>;
}

/** The content registry of the screen (the character's, or the compendium's), if any. */
export const useRulesRegistry = () => useContext(RulesContext);

/** Glossary-style lookup by name across rule entries and conditions, case-insensitive. */
export function useRuleLookup() {
  const reg = useContext(RulesContext);
  return (name: string): IndexedEntity | undefined => {
    if (!reg) return undefined;
    const n = name.toLowerCase();
    const rules = reg.all("rule");
    return (
      rules.find((r) => r.name.toLowerCase() === n && r.category === "glossary") ??
      rules.find((r) => r.name.toLowerCase() === n) ??
      reg.all("condition").find((c) => c.name.toLowerCase() === n) ??
      rules.find((r) => r.name.toLowerCase().replace(/ \[.*\]$/, "") === n)
    );
  };
}

/**
 * A term with its definition one click away. `rule` names the entry when it differs from the text
 * shown ("AC" -> "Armor Class"). The definition opens in a popover above the page, placed beside the
 * term and kept inside the window, so cards and scroll areas never cut it off.
 */
export function Term({ children, rule, className }: { children: ReactNode; rule?: string; className?: string }) {
  const lookup = useRuleLookup();
  const name = rule ?? (typeof children === "string" ? children : "");
  const entry = name ? lookup(name) : undefined;
  if (!entry) return <span className={className}>{children}</span>;
  return (
    <Popover>
      <PopoverTrigger
        className={cx("inline cursor-help text-left underline decoration-ink-soft/60 decoration-dotted underline-offset-[3px] hover:decoration-indigo data-[state=open]:decoration-indigo", className)}
      >
        {children}
      </PopoverTrigger>
      <PopoverContent
        aria-label={entry.name}
        collisionPadding={12}
        align="start"
        className="max-h-[min(22rem,var(--radix-popover-content-available-height))] w-[min(24rem,calc(100vw-1.5rem))] gap-1 overflow-y-auto p-3.5 text-left font-normal normal-case"
      >
        <p className="font-serif text-base font-bold">{entry.name}</p>
        <RulesText className="text-sm">{entry.description || t("No description in your packs.")}</RulesText>
      </PopoverContent>
    </Popover>
  );
}

/** "How this works" beside a section's title: opens the packs' own rule text for one or more glossary entries. */
export function RuleNote({ names, label, className }: { names: string[]; label: string; className?: string }) {
  const lookup = useRuleLookup();
  const entries = names.map(lookup).filter((e): e is IndexedEntity => !!e);
  if (entries.length === 0) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={cx("text-sm font-medium whitespace-nowrap text-indigo underline-offset-4 hover:underline", className)}>
          {label}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={label} className="max-h-[60dvh] w-[26rem] gap-3 overflow-y-auto p-4">
        {entries.map((e) => (
          <div key={e.ref}>
            <p className="font-serif text-base font-bold">{e.name}</p>
            <RulesText className="text-sm">{e.description}</RulesText>
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}
