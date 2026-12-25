/**
 * Search everything from anywhere (Ctrl+K / Cmd+K): jump to a page, a character or a place in a campaign's world, or look up any
 * rule, spell, item or option in the enabled packs and read it without leaving the current screen.
 */
import { useEffect, useMemo, useState } from "react";
import { BookOpen, Globe, Hammer, LifeBuoy, Map as MapIcon, Package, Settings, Users, type LucideIcon } from "lucide-react";
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { Character } from "../core/character";
import type { Campaign } from "../core/campaign";
import { findInWorlds } from "../core/worldSearch";
import type { ContentRegistry, IndexedEntity } from "../core/registry";
import type { EntityKind } from "../core/schema";
import { EntityDetail, KIND_NAMES } from "./EntityDetail";
import { Sigil } from "./Sigil";
import { msg, t } from "@/i18n";
import { txName } from "@/i18n/content";

export type Page = "character" | "campaigns" | "compendium" | "packs" | "workshop" | "settings" | "help";
export const PAGES: [Page, string, string, LucideIcon][] = [
  ["character", msg("Characters"), msg("Build, view and play your characters"), Users],
  ["campaigns", msg("Campaigns"), msg("Run or join a game: rules, party and sessions"), MapIcon],
  ["compendium", msg("Compendium"), msg("Browse everything in your packs"), BookOpen],
  ["packs", msg("Packs"), msg("Add, update and turn content on or off"), Package],
  ["workshop", msg("Workshop"), msg("Make your own content pack"), Hammer],
  ["settings", msg("Settings"), msg("Appearance, language and the assistant"), Settings],
  ["help", msg("Help"), msg("How things work, and what to do when they don't"), LifeBuoy],
];

const SEARCHED: EntityKind[] = ["rule", "condition", "spell", "item", "class", "subclass", "species", "background", "feat", "optional-feature", "language", "creature", "table"];

/** Best name matches first: exact, then starts with, then contains. */
export function findEntries(registry: ContentRegistry, query: string, limit = 30, kinds: EntityKind[] = SEARCHED): IndexedEntity[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const scored: [number, IndexedEntity][] = [];
  for (const kind of kinds) {
    for (const e of registry.all(kind)) {
      // Match the pack's name and its translation; the better match counts.
      const score = (n: string) => {
        const at = n.indexOf(q);
        return at < 0 ? 9 : n === q ? 0 : at === 0 ? 1 : n.includes(` ${q}`) ? 2 : 3;
      };
      let best = Math.min(score(e.name.toLowerCase()), score(txName(e).toLowerCase()));
      // No name match: look in the tags and the text, after every name match.
      if (best === 9 && q.length >= 3 && `${e.tags.join(" ")} ${e.description}`.toLowerCase().includes(q)) best = 5;
      if (best < 9) scored.push([best, e]);
    }
  }
  const seen = new Set<string>();
  return scored
    .sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length || a[1].name.localeCompare(b[1].name))
    .map(([, e]) => e)
    .filter((e) => {
      // Bonus tiers ("+1 Moon Sickle", "+2 ...") show once, as the lowest tier.
      const key = `${e.kind}:${e.name.toLowerCase().replace(/^\+\d+\s+/, "")}`;
      return seen.has(key) ? false : (seen.add(key), true);
    })
    .slice(0, limit);
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  registry: ContentRegistry;
  characters: Character[];
  campaigns: Campaign[];
  characterLabel: (c: Character) => string;
  onPage: (p: Page) => void;
  onCharacter: (id: string) => void;
  /** Opens a campaign, at one of its world's entries when one is given. */
  onCampaign: (id: string, entryId?: string) => void;
}

export function CommandPalette({ open, onOpenChange, registry, characters, campaigns, characterLabel, onPage, onCharacter, onCampaign }: Props) {
  const [query, setQuery] = useState("");
  const [reading, setReading] = useState<IndexedEntity | null>(null);
  const entries = useMemo(() => findEntries(registry, query), [registry, query]);
  const q = query.trim().toLowerCase();
  const pages = PAGES.filter(([, label, hint]) => !q || `${label} ${hint} ${t(label)} ${t(hint)}`.toLowerCase().includes(q));
  const people = characters.filter((c) => !q || c.name.toLowerCase().includes(q)).slice(0, 8);
  const games = q.length < 2 ? [] : campaigns.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 5);
  const world = useMemo(() => (open ? findInWorlds(campaigns, characters, query) : []), [open, campaigns, characters, query]);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const go = (fn: () => void) => {
    onOpenChange(false);
    fn();
  };

  return (
    <>
      <CommandDialog open={open} onOpenChange={onOpenChange} title={t("Search Weaver")} description={t("Find a page, a character, or any rule, spell or item in your packs.")}>
        <Command shouldFilter={false} className="[&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-bold">
          <CommandInput value={query} onValueChange={setQuery} placeholder={t("Search rules, spells, items, characters…")} className="text-base" />
          <CommandList className="max-h-[min(26rem,60vh)]">
            <CommandEmpty>{q.length < 2 ? t("Type at least two letters.") : t("Nothing in your packs is called “{query}”.", { query: query.trim() })}</CommandEmpty>
            {pages.length > 0 && (
              <CommandGroup heading={t("Go to")}>
                {pages.map(([id, label, hint, Icon]) => (
                  <CommandItem key={id} value={`page:${id}`} onSelect={() => go(() => onPage(id))}>
                    <Icon className="text-ink-soft" />
                    <span>{t(label)}</span>
                    <CommandShortcut className="truncate tracking-normal">{t(hint)}</CommandShortcut>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {people.length > 0 && (
              <CommandGroup heading={t("Characters")}>
                {people.map((c) => (
                  <CommandItem key={c.id} value={`char:${c.id}`} onSelect={() => go(() => onCharacter(c.id))}>
                    <Sigil character={c} registry={registry} size="sm" />
                    <span className="font-medium">{c.name}</span>
                    <CommandShortcut className="truncate tracking-normal">{characterLabel(c)}</CommandShortcut>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {games.length + world.length > 0 && (
              <CommandGroup heading={t("Campaigns")}>
                {games.map((c) => (
                  <CommandItem key={c.id} value={`campaign:${c.id}`} onSelect={() => go(() => onCampaign(c.id))}>
                    <MapIcon className="text-ink-soft" />
                    <span className="font-medium">{c.name}</span>
                  </CommandItem>
                ))}
                {world.map((x) => (
                  <CommandItem key={`${x.campaignId}:${x.entryId}`} value={`world:${x.campaignId}:${x.entryId}`} onSelect={() => go(() => onCampaign(x.campaignId, x.entryId))}>
                    <Globe className="text-ink-soft" />
                    <span className="min-w-0 truncate">{x.name}</span>
                    <CommandShortcut className="shrink-0 tracking-normal">{x.campaign}</CommandShortcut>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {entries.length > 0 && (
              <CommandGroup heading={t("In your packs")}>
                {entries.map((e) => (
                  <CommandItem key={e.ref} value={`entry:${e.ref}`} onSelect={() => go(() => setReading(e))}>
                    <span className="min-w-0 truncate">{txName(e)}</span>
                    <CommandShortcut className="shrink-0 tracking-normal">{t(KIND_NAMES[e.kind])}</CommandShortcut>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </CommandDialog>

      <Dialog open={!!reading} onOpenChange={(o) => !o && setReading(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogTitle className="sr-only">{reading && txName(reading)}</DialogTitle>
          <DialogDescription className="sr-only">{t("Rules text from {source}.", { source: reading ? registry.packName(reading.packId) : t("your packs") })}</DialogDescription>
          {reading && <EntityDetail e={reading} registry={registry} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
