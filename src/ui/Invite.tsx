/** Inviting players with a link or a QR code, and joining with one. */
import { useEffect, useMemo, useState } from "react";
import { Copy, QrCode, Share2, UserPlus } from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import { toast } from "sonner";
import { encode } from "uqr";
import type { Campaign } from "../core/campaign";
import { holdsInvite, InviteError, inviteLink, invitedCampaign, readInvite, WEBSITE, type Invite } from "../core/invite";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { t } from "@/i18n";
import { rememberName, syncCampaignsNow } from "./campaignSync";
import { Button, Field, inputClass } from "./kit";

/** This website's own address, so a copy of Weaver served elsewhere invites to itself. */
const here = () => (!isTauri() && location.protocol.startsWith("http") ? location.origin + location.pathname : WEBSITE);

/** Always dark on light, whatever the theme: some cameras can't read the opposite. */
function Qr({ text }: { text: string }) {
  const { data, size } = useMemo(() => encode(text, { ecc: "M", border: 4 }), [text]);
  const path = data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={t("QR code of the link")} shapeRendering="crispEdges" className="mx-auto aspect-square w-full max-w-72 rounded-lg border border-line">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#1f2130" />
    </svg>
  );
}

/** GM: the link and its QR code. Nothing while the campaign isn't connected online. */
export function InviteButton({ campaign, size }: { campaign: Campaign; size?: "sm" }) {
  const [open, setOpen] = useState(false);
  const link = inviteLink(campaign, here());
  if (!link) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t("Link copied. Send it to your players."));
    } catch {
      toast.error(t("Couldn't copy the link."));
    }
  };
  return (
    <>
      <Button size={size} variant="primary" onClick={() => setOpen(true)}>
        <QrCode /> {t("Invite players")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogTitle className="font-serif text-2xl font-bold">{t("Invite players")}</DialogTitle>
          <DialogDescription className="text-ink-soft">{t("They scan this with their phone's camera, or open the link. You approve each device before it sees anything.")}</DialogDescription>
          <Qr text={link} />
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="primary" onClick={() => void copy()}>
              <Copy /> {t("Copy the link")}
            </Button>
            {typeof navigator.share === "function" && (
              <Button onClick={() => void navigator.share({ title: campaign.name, url: link }).catch(() => undefined)}>
                <Share2 /> {t("Send…")}
              </Button>
            )}
          </div>
          <p className="text-sm text-ink-soft">{t("Send it only to your players: it holds the campaign's key.")}</p>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The invitation in the page's address, once. It's taken out right away, so the key isn't left in the history. */
function takeFromAddress(): string | undefined {
  if (!holdsInvite(location.hash)) return undefined;
  const text = location.hash;
  history.replaceState(history.state, "", location.pathname + location.search);
  return text;
}

/** Rendered once at the app root: opens when Weaver is opened with an invitation. */
export function InviteHost({ ready, ...props }: Omit<JoinProps, "text" | "onClose"> & { ready: boolean }) {
  const [text, setText] = useState<string>();
  useEffect(() => {
    const look = () => {
      const found = takeFromAddress();
      if (found) setText(found);
    };
    look();
    window.addEventListener("hashchange", look);
    return () => window.removeEventListener("hashchange", look);
  }, []);
  return ready && text !== undefined ? <JoinDialog {...props} text={text} onClose={() => setText(undefined)} /> : null;
}

interface JoinProps {
  campaigns: Campaign[];
  /** The invitation to read; empty to ask for one. */
  text: string;
  onSave: (c: Campaign) => Promise<void>;
  /** Open the campaign's page. */
  onJoined: (id: string) => void;
  onClose: () => void;
}

/** Player: who's inviting, their name, and on to the campaign. */
export function JoinDialog({ campaigns, text: given, onSave, onJoined, onClose }: JoinProps) {
  const [text, setText] = useState(given);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  let invite: Invite | undefined;
  let wrong = "";
  if (text.trim()) {
    try {
      invite = readInvite(text);
    } catch (e) {
      wrong = e instanceof InviteError ? t(e.message) : String(e);
    }
  }
  const known = invite && campaigns.find((c) => c.id === invite.id);
  const go = async () => {
    if (!invite) return;
    setBusy(true);
    try {
      // Already here: its own copy knows more than the link does.
      if (!known) {
        rememberName(invite.id, name);
        await onSave(invitedCampaign(invite));
        void syncCampaignsNow(invite.id);
      }
      onClose();
      onJoined(invite.id);
    } catch (e) {
      toast.error(String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogTitle className="font-serif text-2xl font-bold">{invite ? t("Join {name}", { name: invite.name }) : t("Join with a link")}</DialogTitle>
        <DialogDescription className="text-ink-soft">
          {known
            ? known.role === "dm"
              ? t("This is your own campaign.")
              : t("You're already in this campaign.")
            : invite
              ? t("Your GM sees your name and lets you in. Only join campaigns of people you know.")
              : t("Paste the link your GM sent you.")}
        </DialogDescription>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void go();
          }}
        >
          {(!given || wrong) && (
            <Field label={t("Link")}>
              <input className={inputClass} autoComplete="off" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
            </Field>
          )}
          {wrong && (
            <p role="alert" className="text-sm text-madder">
              {wrong}
            </p>
          )}
          {invite && !known && (
            <Field label={t("Your name")}>
              <input className={inputClass} autoComplete="nickname" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={onClose}>
              {t("Cancel")}
            </Button>
            <Button type="submit" variant="primary" disabled={!invite || busy || (!known && !name.trim())}>
              <UserPlus /> {known ? t("Open it") : t("Ask to join")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
