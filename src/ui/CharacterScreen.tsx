import type { ComponentProps, ReactNode } from "react";
import { accentProps } from "../core/layout";
import { findSystem } from "../core/system";
import { CharacterView, ScreenLoader, SystemView } from "./screens";

/**
 * Opens a character in the right view: a character of a homebrew game system (its packs define a `system`)
 * gets the system's own sheet; everything else gets the 5e builder and Play screens.
 */
export function CharacterScreen(props: ComponentProps<typeof CharacterView>) {
  const system = findSystem(props.registry, props.character.ruleset);
  /** The character's accent colour tints everything inside. */
  const wrap = (node: ReactNode) => (
    <div {...accentProps(props.character.accent)} className="md:h-full md:min-h-0">
      <ScreenLoader>{node}</ScreenLoader>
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
