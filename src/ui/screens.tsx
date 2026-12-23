/**
 * The screens that aren't needed to open a character, each fetched on its own so Weaver starts sooner
 * (on phones most of all). They are fetched in the background right after the start, so opening one doesn't wait.
 */
import { Component, lazy, Suspense, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { t } from "@/i18n";
import { Button, Note } from "./kit";

const load = {
  campaigns: () => import("./CampaignsView"),
  packs: () => import("./PacksView"),
  workshop: () => import("./Workshop"),
  settings: () => import("./SettingsView"),
  help: () => import("./HelpView"),
};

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

export function ScreenLoader({ children }: { children: ReactNode }) {
  return (
    <ScreenBoundary>
      <Suspense
        fallback={
          <p role="status" className="flex items-center gap-2 p-6 text-ink-soft">
            <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden /> {t("Loading…")}
          </p>
        }
      >
        {children}
      </Suspense>
    </ScreenBoundary>
  );
}
