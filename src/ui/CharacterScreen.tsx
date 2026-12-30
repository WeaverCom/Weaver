import type { ComponentProps, ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { t } from "@/i18n";
import { accentProps } from "../core/layout";
import { findSystem } from "../core/system";
import { CharacterView, ScreenLoader, SystemView } from "./screens";

/**
 * Opens a character in the right view: a character of a homebrew game system (its packs define a `system`)
 * gets the system's own sheet; everything else gets the 5e builder and Play screens.
 */
export function CharacterScreen({
  onStory,
  ...props
}: ComponentProps<typeof CharacterView> & { /** Back to the story they're in, when their campaign is played without a GM. */ onStory?: () => void }) {
  const system = findSystem(props.registry, props.character.ruleset);
  /** The character's accent colour tints everything inside. */
  const wrap = (node: ReactNode) => (
    <div {...accentProps(props.character.accent)} className="flex flex-col md:h-full md:min-h-0">
      {onStory && (
        <button type="button" onClick={onStory} className="no-print flex min-w-0 shrink-0 items-center gap-1 self-start px-4 py-2 text-sm text-ink-soft hover:text-ink md:px-6">
          <ChevronLeft className="size-4 shrink-0" /> <span className="truncate">{t("Back to {name}", { name: props.campaign?.name ?? "" })}</span>
        </button>
      )}
      <div className="md:min-h-0 md:flex-1">
        <ScreenLoader>{node}</ScreenLoader>
      </div>
    </div>
  );
  if (system) {
    return wrap(
      <SystemView
        character={props.character}
        registry={props.registry}
        system={system}
        onChange={props.onChange}
        onDelete={props.onDelete}
        onExport={props.onExport}
        assistantOpen={props.assistantOpen}
        onToggleAssistant={props.onToggleAssistant}
        campaign={props.campaign}
      />,
    );
  }
  return wrap(<CharacterView {...props} />);
}
