/**
 * Asking before something that can't be undone, in an in-app dialog (shadcn/ui AlertDialog) rather
 * than the browser's confirm box. `await ask({...})` resolves true when the player confirms.
 */
import { useEffect, useState, type ReactNode } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { t } from "@/i18n";

export interface AskOptions {
  title: string;
  body?: ReactNode;
  /** The confirm button says exactly what happens ("Delete character"). */
  action: string;
  cancel?: string;
  /** Destructive actions get a red button. */
  danger?: boolean;
  /** A second way to go ahead, beside the main one ("Move" beside "Make a copy"). See `choose`. */
  alternative?: string;
}

type Answer = "action" | "alternative" | null;
/** `from` is what had focus when the question was asked; it gets focus back when the dialog closes. */
type Request = AskOptions & { resolve: (answer: Answer) => void; from: Element | null };
let show: ((r: Request) => void) | null = null;

/** Asks, then says which button was pressed: the main action, the alternative, or neither (cancelled). */
export function choose(options: AskOptions & { alternative: string }): Promise<Answer> {
  if (!show) return Promise.resolve(window.confirm(options.title) ? "action" : null);
  return new Promise((resolve) => show!({ ...options, resolve, from: document.activeElement }));
}

export function ask(options: AskOptions): Promise<boolean> {
  if (!show) return Promise.resolve(window.confirm(options.title));
  return new Promise((resolve) => show!({ ...options, resolve: (a) => resolve(a === "action"), from: document.activeElement }));
}

/** Rendered once at the app root; shows the dialogs `ask` requests. */
export function AskHost() {
  const [req, setReq] = useState<Request | null>(null);
  useEffect(() => {
    show = setReq;
    return () => {
      show = null;
    };
  }, []);
  const close = (answer: Answer) => {
    req?.resolve(answer);
    setReq(null);
  };
  return (
    <AlertDialog open={!!req} onOpenChange={(o) => !o && close(null)}>
      {req && (
        <AlertDialogContent
          onCloseAutoFocus={(e) => {
            // No trigger to go back to (the dialog is opened from code): return focus to what asked, if it's
            // still there. If it's gone, focusRescue moves focus to the page's heading.
            const from = req.from;
            if (from instanceof HTMLElement && from.isConnected && from !== document.body) {
              e.preventDefault();
              from.focus();
            }
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif text-xl">{req.title}</AlertDialogTitle>
            {req.body && <AlertDialogDescription className="max-h-[50vh] overflow-y-auto text-[0.95rem] whitespace-pre-line text-ink-soft">{req.body}</AlertDialogDescription>}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => close(null)}>{req.cancel ?? t("Cancel")}</AlertDialogCancel>
            {req.alternative && (
              <AlertDialogAction variant="outline" onClick={() => close("alternative")}>
                {req.alternative}
              </AlertDialogAction>
            )}
            <AlertDialogAction onClick={() => close("action")} className={req.danger ? "bg-destructive text-primary-foreground hover:bg-destructive/90" : undefined}>
              {req.action}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  );
}
