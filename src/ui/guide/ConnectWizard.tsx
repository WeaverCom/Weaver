/**
 * The step-by-step assistant a GM follows to connect their party: one small task per screen, with the
 * button for that task right in the step (choose the folder, copy the rules, paste the settings, save
 * the campaign file). Text per language in guide/en|pt|es.ts.
 */
import { useState, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight, Copy, Download, ExternalLink, FolderSync, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Progress } from "@/components/ui/progress";
import { Button, cx, inputClass } from "../kit";
import type { Campaign } from "../../core/campaign";
import { InviteButton } from "../Invite";
import { FIRESTORE_RULES } from "../../platform/firebase";
import { t } from "@/i18n";
import { Blocks, useGuide } from "./Blocks";
import type { ActionKey } from "./types";

export type WizardKind = "folder" | "firebase" | "personal";

interface Props {
  kind: WizardKind | null;
  onClose: () => void;
  /** Opens the folder picker and links it; resolves true when linked. */
  onChooseFolder: () => Promise<boolean>;
  /** Connects with the pasted Firebase settings; resolves true when connected. */
  onConnectFirebase: (config: string) => Promise<boolean>;
  onShareFile: () => Promise<void>;
  /** The campaign being connected, to invite its players at the end. */
  campaign?: Campaign;
}

export function ConnectWizard({ kind, onClose, onChooseFolder, onConnectFirebase, onShareFile, campaign }: Props) {
  const guide = useGuide();
  const [step, setStep] = useState(0);
  const [done, setDone] = useState<Partial<Record<ActionKey, boolean>>>({});
  const [config, setConfig] = useState("");
  const [busy, setBusy] = useState(false);
  const steps = kind ? guide[kind] : [];
  const s = steps[Math.min(step, steps.length - 1)];
  const last = step >= steps.length - 1;
  /** Steps whose task must be done before moving on. */
  const gate: ActionKey | undefined = s?.body.some((b) => "action" in b && b.action === "choose-folder")
    ? "choose-folder"
    : s?.body.some((b) => "action" in b && b.action === "paste-config")
      ? "paste-config"
      : undefined;

  const close = () => {
    setStep(0);
    setDone({});
    setConfig("");
    onClose();
  };

  // biome-ignore lint/suspicious/noConfusingVoidType: actions may return nothing
  async function run(k: ActionKey, fn: () => Promise<boolean | void>) {
    setBusy(true);
    try {
      const ok = await fn();
      if (ok !== false) {
        setDone((d) => ({ ...d, [k]: true }));
        if (k === "choose-folder" || k === "paste-config") setStep((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  }

  const doneMark = (k: ActionKey) =>
    done[k] ? (
      <span className="inline-flex items-center gap-1 text-sm font-medium text-indigo">
        <Check className="size-4" /> {t("Done")}
      </span>
    ) : null;

  const action = (k: ActionKey): ReactNode => {
    if (k === "choose-folder")
      return (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" size="lg" disabled={busy} onClick={() => run(k, onChooseFolder)}>
            <FolderSync /> {t("Choose the folder…")}
          </Button>
          {doneMark(k)}
        </div>
      );
    if (k === "open-firebase")
      return (
        <Button variant="primary" size="lg" onClick={() => window.open("https://console.firebase.google.com/", "_blank", "noopener")}>
          <ExternalLink /> {t("Open the Firebase website")}
        </Button>
      );
    if (k === "copy-rules")
      return (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              size="lg"
              onClick={() =>
                run(k, async () => {
                  try {
                    await navigator.clipboard.writeText(FIRESTORE_RULES);
                    toast.success(t("Rules copied. Now paste them in Firebase."));
                    return true;
                  } catch {
                    toast.error(t("Couldn't copy. Select the text below and copy it by hand."));
                    return false;
                  }
                })
              }
            >
              <Copy /> {t("Copy the rules")}
            </Button>
            {doneMark(k)}
          </div>
          <details className="text-sm">
            <summary className="cursor-pointer text-ink-soft">{t("Show the rules")}</summary>
            <pre className="mt-2 rounded-md bg-sunken p-2 text-xs whitespace-pre-wrap">{FIRESTORE_RULES}</pre>
          </details>
        </div>
      );
    if (k === "paste-config")
      return (
        <div className="flex flex-col gap-2">
          <textarea
            rows={7}
            aria-label={t("Firebase settings")}
            className={cx(inputClass, "font-mono text-xs")}
            placeholder={'const firebaseConfig = {\n  apiKey: "…",\n  projectId: "…",\n  …\n};'}
            value={config}
            onChange={(e) => setConfig(e.target.value)}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" size="lg" disabled={!config.trim() || busy} onClick={() => run(k, () => onConnectFirebase(config))}>
              {busy ? <RefreshCw className="animate-spin" /> : <Check />} {t("Connect")}
            </Button>
            {doneMark(k)}
          </div>
        </div>
      );
    if (k === "invite") return campaign ? <InviteButton campaign={campaign} /> : null;
    if (k === "share-file")
      return (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" size="lg" onClick={() => run(k, onShareFile)}>
            <Download /> {t("Save the campaign file")}
          </Button>
          {doneMark(k)}
        </div>
      );
    return null;
  };

  return (
    <Sheet open={!!kind} onOpenChange={(o) => !o && close()}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-xl">
        <div className="border-b border-line p-5">
          <p className="text-sm text-ink-soft">
            {kind === "folder" ? t("Connect with a shared folder") : t("Connect with your own Firebase")}: {t("Step {n} of {total}", { n: step + 1, total: steps.length })}
          </p>
          <SheetTitle className="font-serif text-3xl font-bold">{s?.title}</SheetTitle>
          <SheetDescription className="sr-only">{t("Step-by-step setup")}</SheetDescription>
          <Progress value={((step + 1) / Math.max(1, steps.length)) * 100} aria-label={t("Progress")} className="mt-3 h-1.5 bg-sunken [&>div]:bg-indigo" />
        </div>
        <div className="flex-1 p-5">{s && <Blocks blocks={s.body} action={action} />}</div>
        <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-line bg-surface p-4">
          {step > 0 ? (
            <Button onClick={() => setStep(step - 1)}>
              <ChevronLeft /> {t("Back")}
            </Button>
          ) : (
            <span />
          )}
          {last ? (
            <Button variant="primary" onClick={close}>
              <Check /> {t("Finish")}
            </Button>
          ) : (
            <Button
              variant={gate && !done[gate] ? "secondary" : "primary"}
              disabled={!!gate && !done[gate]}
              title={gate && !done[gate] ? t("Do the step above first") : undefined}
              onClick={() => setStep(step + 1)}
            >
              {t("Next")} <ChevronRight />
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
