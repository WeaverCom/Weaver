/** How the GM's window and the table's display (DisplayScreen.tsx) find and talk to each other. Apart, so that starting Weaver doesn't fetch the display. */
import { useEffect, useRef } from "react";
import { DisplayChoice } from "../core/campaign";

/** The address that opens a campaign's display in a window of its own. */
export const DISPLAY_PARAM = "display";
export const displayUrl = (campaignId: string) => {
  const u = new URL(location.href);
  u.search = "";
  u.hash = "";
  u.searchParams.set(DISPLAY_PARAM, campaignId);
  return u.toString();
};
/** The campaign this window displays, when it was opened as a display. */
export const displayedCampaign = () => (typeof location === "undefined" ? null : new URLSearchParams(location.search).get(DISPLAY_PARAM));

/** Tells display windows a campaign changed (same browser, any window). */
const channel = () => (typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel("weaver.display"));
export function announceCampaign(id: string) {
  const ch = channel();
  ch?.postMessage({ campaign: id });
  ch?.close();
}
/** Runs `onChange` when the GM's window saves this campaign. */
export function useCampaignChanges(id: string, onChange: () => void) {
  useEffect(() => {
    const ch = channel();
    if (!ch) return;
    ch.onmessage = (e) => e.data?.campaign === id && onChange();
    return () => ch.close();
  }, [id, onChange]);
}

/** Asks the GM's window to change what the display shows: it holds the campaign, so only it may save the rest. */
export function askToShow(id: string, display: DisplayChoice) {
  const ch = channel();
  ch?.postMessage({ show: id, display });
  ch?.close();
}
/** Runs `onAsk` when a display window asks to show something else. */
export function useDisplayAsks(onAsk: (id: string, display: DisplayChoice) => void) {
  const latest = useRef(onAsk);
  latest.current = onAsk;
  useEffect(() => {
    const ch = channel();
    if (!ch) return;
    ch.onmessage = (e) => {
      const asked = DisplayChoice.safeParse(e.data?.display);
      if (typeof e.data?.show === "string" && asked.success) latest.current(e.data.show, asked.data);
    };
    return () => ch.close();
  }, []);
}
