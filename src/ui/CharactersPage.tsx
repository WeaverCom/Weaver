import { useRef } from "react";
import { Ellipsis } from "lucide-react";
import type { Character } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import type { RulesetDef } from "../core/rulesets";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { t } from "@/i18n";
import { Creature, creatureOf } from "./Creature";
import { Button, cx, ON_PANEL, SelectBox } from "./kit";
import { characterLook, PageHeader, SOLID_ON_PANEL } from "./panels";
import { Portrait } from "./Portrait";

interface Props {
  characters: Character[];
  registryOf: (c: Character) => ContentRegistry;
  /** Level, class and where they play, in a line. */
  lineOf: (c: Character) => string;
  onOpen: (id: string) => void;
  /** The rules a new character uses; asked only when there's more than one. */
  rulesets: RulesetDef[];
  ruleset: string;
  onRuleset: (id: string) => void;
  onNew: () => void;
  onImport: (file: File) => void;
  onExportAll: () => void;
}

/** Everyone the player has, each in their own colour, and the way to make another. */
export function CharactersPage({ characters, registryOf, lineOf, onOpen, rulesets, ruleset, onRuleset, onNew, onImport, onExportAll }: Props) {
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-6 px-4 pt-4 pb-4 md:h-full md:min-h-0 md:px-6 md:pt-6">
      <PageHeader page="characters" title={t("Characters")}>
        {(band) => (
          <div className="flex flex-wrap items-center gap-2">
            {rulesets.length > 1 && (
              <SelectBox
                aria-label={t("Rules for a new character")}
                value={ruleset}
                onValueChange={onRuleset}
                options={rulesets.map((r) => ({ value: r.id, label: t(r.name) }))}
                className={cx("w-auto max-md:order-last", band ? cx(ON_PANEL, "dark:bg-transparent [&_svg]:text-current!") : "h-11!")}
              />
            )}
            <Button size={band ? "md" : "lg"} variant="primary" className={cx(band && SOLID_ON_PANEL)} onClick={onNew}>
              {t("New character")}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size={band ? "md" : "lg"} aria-label={t("More actions")} className={cx("px-2.5", band && ON_PANEL)}>
                  <Ellipsis />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-auto min-w-44">
                <DropdownMenuItem onSelect={() => file.current?.click()}>{t("Import file")}</DropdownMenuItem>
                <DropdownMenuItem onSelect={onExportAll}>{t("Export all")}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </PageHeader>
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        aria-label={t("Import file")}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onImport(f);
        }}
      />
      {/* Below the title, only the list scrolls; the page itself stays put. */}
      <ul className="border-t border-line md:-mx-1 md:min-h-0 md:flex-1 md:overflow-y-auto md:px-1">
        {characters.map((c) => (
          <li key={c.id} className="border-b border-line">
            <button type="button" onClick={() => onOpen(c.id)} className="group/character flex w-full items-center gap-6 py-4 text-left max-md:gap-4">
              <span {...characterLook(c, registryOf(c))} className="panel grid h-28 w-36 shrink-0 place-items-center p-2.5 max-md:h-20 max-md:w-20 max-md:p-1.5">
                {c.appearance.portrait ? <Portrait look={c.appearance} size="md" /> : <Creature name={creatureOf(c)} className="size-full" />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="font-serif text-3xl leading-tight font-bold underline-offset-4 [overflow-wrap:anywhere] group-hover/character:underline max-md:text-2xl">{c.name}</span>
                <span className="text-ink-soft">{lineOf(c)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
