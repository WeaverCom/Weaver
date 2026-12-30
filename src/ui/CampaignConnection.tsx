/**
 * Tells people in a connected campaign when changes can't travel: a message that stays until it's closed or
 * the connection is back, and a line on the campaign's page for as long as it lasts.
 */
import { useEffect, useRef } from "react";
import { WifiOff } from "lucide-react";
import { toast } from "sonner";
import { linkedOnline, type Campaign } from "../core/campaign";
import { Note } from "./kit";
import { useCampaignConnection } from "./campaignSync";
import { getLocale, t } from "@/i18n";

const ID = "campaign-connection";
const title = (state: "offline" | "unreachable") => (state === "offline" ? t("You're offline") : t("Can't reach your campaign"));
const effect = (names: string[]) =>
  t("You won't receive updates from {names} until you're connected again. What you change is kept and sent then.", { names: new Intl.ListFormat(getLocale()).format(names) });

/** Rendered once at the app root. */
export function CampaignConnectionHost({ campaigns }: { campaigns: Campaign[] }) {
  const state = useCampaignConnection();
  const linked = campaigns.filter((c) => linkedOnline(c.link)).map((c) => c.name);
  const names = useRef(linked);
  names.current = linked;
  const any = linked.length > 0;
  const told = useRef(false);
  useEffect(() => {
    if (state !== "ok" && any) {
      told.current = true;
      toast.warning(title(state), { id: ID, description: effect(names.current), duration: Number.POSITIVE_INFINITY, icon: <WifiOff className="size-4" /> });
    } else if (told.current) {
      told.current = false;
      toast.dismiss(ID);
      if (any) toast.success(t("Connected again. Campaign updates are on their way."));
    }
  }, [state, any]);
  return null;
}

/** On a connected campaign's page, while it can't get updates. */
export function CampaignConnectionNote({ campaign: c }: { campaign: Campaign }) {
  const state = useCampaignConnection();
  if (state === "ok" || !linkedOnline(c.link)) return null;
  return <Note tone="warn">{state === "offline" ? t("You're offline: no updates from this campaign for now.") : t("Can't reach this campaign: no updates for now.")}</Note>;
}
