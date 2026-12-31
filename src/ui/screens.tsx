/**
 * The screens that aren't needed for the first page, each fetched on its own so Weaver starts sooner
 * (on phones most of all). They are fetched in the background right after the start, so opening one doesn't wait.
 */
import { Component, type ComponentProps, lazy, Suspense, type ReactNode } from "react";
import { t } from "@/i18n";
import { Button, Note } from "./kit";
import { Yarn } from "./Loading";

const load = {
  character: () => import("./CharacterView"),
  system: () => import("./SystemView"),
  compendium: () => import("./Compendium"),
  assistant: () => import("./AssistantPanel"),
  display: () => import("./DisplayScreen"),
  connect: () => import("./guide/ConnectWizard"),
  campaigns: () => import("./CampaignsView"),
  packs: () => import("./PacksView"),
  workshop: () => import("./Workshop"),
  settings: () => import("./SettingsView"),
  help: () => import("./HelpView"),
};

export const CharacterView = lazy(() => load.character().then((m) => ({ default: m.CharacterView })));
export const SystemView = lazy(() => load.system().then((m) => ({ default: m.SystemView })));
export const Compendium = lazy(() => load.compendium().then((m) => ({ default: m.Compendium })));
export const AssistantPanel = lazy(() => load.assistant().then((m) => ({ default: m.AssistantPanel })));
export const DisplayScreen = lazy(() => load.display().then((m) => ({ default: m.DisplayScreen })));
const Wizard = lazy(() => load.connect().then((m) => ({ default: m.ConnectWizard })));
/** The step-by-step guide to connecting, fetched the first time it's opened. */
export const ConnectWizard = (props: ComponentProps<typeof Wizard>) =>
  props.kind && (
    <ScreenLoader quiet>
      <Wizard {...props} />
    </ScreenLoader>
  );
export const CampaignsView = lazy(() => load.campaigns().then((m) => ({ default: m.CampaignsView })));
export const PacksView = lazy(() => load.packs().then((m) => ({ default: m.PacksView })));
export const Workshop = lazy(() => load.workshop().then((m) => ({ default: m.Workshop })));
export const SettingsView = lazy(() => load.settings().then((m) => ({ default: m.SettingsView })));
export const HelpView = lazy(() => load.help().then((m) => ({ default: m.HelpView })));

/** Fetches every screen shortly after the start. Returns a function that calls it off. */
export function preloadScreens(): () => void {
  const timer = setTimeout(() => {
    // One that fails is fetched again when it's opened.
    for (const get of Object.values(load)) get().catch(() => undefined);
  }, 1000);
  return () => clearTimeout(timer);
}

/** Shown instead of a screen that couldn't be fetched, e.g. offline, or after an update replaced the files. */
class ScreenBoundary extends Component<{ children: ReactNode }, { error?: unknown }> {
  state: { error?: unknown } = {};
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    // Only a failed download is handled here; a fault inside a screen goes on as before.
    if (!/dynamically imported module|importing a module|preload/i.test(String(this.state.error))) throw this.state.error;
    return (
      <Note tone="warn" title={t("This screen couldn't be loaded")}>
        <p>{t("Check your connection, then reload. Your characters are safe on this device.")}</p>
        <Button className="mt-2" onClick={() => location.reload()}>
          {t("Reload")}
        </Button>
      </Note>
    );
  }
}

/** `quiet`: nothing is shown while it's fetched (a dialog, or a panel beside the page). */
export function ScreenLoader({ children, quiet }: { children: ReactNode; quiet?: boolean }) {
  return (
    <ScreenBoundary>
      <Suspense
        fallback={
          quiet ? null : (
            <div role="status" className="late flex flex-col items-center gap-3 px-6 py-[22vh]">
              <Yarn className="w-52 text-indigo" />
              <p className="font-serif text-lg text-ink-soft">{t("Loading…")}</p>
            </div>
          )
        }
      >
        {children}
      </Suspense>
    </ScreenBoundary>
  );
}
