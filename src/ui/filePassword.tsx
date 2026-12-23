/**
 * Files that leave this device, with or without a password. `saveShared` asks which each time a file is
 * saved, and `openShared` asks for the password when a chosen file has one. Each file gets its own random
 * key and vault (core/vault.ts), never the ones protecting this device's data.
 */
import { useEffect, useRef, useState } from "react";
import { Lock, LockOpen } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { isSealedFile, openFile, sealWithPassword, WrongPassword, type SealedFile } from "../core/vault";
import { saveTextFile } from "../platform/files";
import { StrengthMeter, useStrength } from "./Strength";
import { Button, cx, Field, inputClass } from "./kit";
import { t } from "@/i18n";

type Request =
  | { ask: "save"; name: string; kind: string; text: string; resolve: (text: string | null) => void; from: Element | null }
  | { ask: "open"; name: string; file: SealedFile; resolve: (text: string | null) => void; from: Element | null };
let show: ((r: Request) => void) | null = null;

/** Asks "with or without a password?", then saves the file. False when cancelled. `kind` says what's inside. */
export async function saveShared(name: string, text: string, kind: string, type?: Parameters<typeof saveTextFile>[2]): Promise<boolean> {
  const out = await new Promise<string | null>((resolve) => (show ? show({ ask: "save", name, kind, text, resolve, from: document.activeElement }) : resolve(null)));
  return out !== null && saveTextFile(name, out, type);
}

/** The chosen file ready to read: as it is, or opened with the password it asks for. Null when cancelled. */
export async function openShared(file: File): Promise<File | null> {
  // The marker comes first in the file, so big plain files and zips aren't read twice.
  if (!/"weaver-sealed-file"/.test(await file.slice(0, 4096).text())) return file;
  let sealed: unknown;
  try {
    sealed = JSON.parse(await file.text());
  } catch {
    return file; // damaged: the reader of this kind of file says so
  }
  if (!isSealedFile(sealed)) return file;
  const inside = sealed;
  const text = await new Promise<string | null>((resolve) => (show ? show({ ask: "open", name: file.name, file: inside, resolve, from: document.activeElement }) : resolve(null)));
  return text === null ? null : new File([text], file.name, { type: file.type });
}

/** Rendered once at the app root; shows the dialogs above. */
export function FilePasswordHost() {
  const [req, setReq] = useState<Request | null>(null);
  /** Counts the questions, so the next file (when several are opened at once) starts with an empty form. */
  const asked = useRef(0);
  useEffect(() => {
    show = (r) => {
      asked.current++;
      setReq(r);
    };
    return () => {
      show = null;
    };
  }, []);
  const close = (text: string | null) => {
    req?.resolve(text);
    setReq(null);
  };
  return (
    <Dialog open={!!req} onOpenChange={(o) => !o && close(null)}>
      {req && (
        <DialogContent
          className="max-h-[90dvh] overflow-y-auto p-5 sm:max-w-md"
          showCloseButton={false}
          onCloseAutoFocus={(e) => {
            // Opened from code, so there's no trigger to go back to: return focus to what asked.
            if (req.from instanceof HTMLElement && req.from.isConnected && req.from !== document.body) {
              e.preventDefault();
              req.from.focus();
            }
          }}
        >
          {req.ask === "save" ? <SaveForm key={asked.current} req={req} onDone={close} /> : <OpenForm key={asked.current} req={req} onDone={close} />}
        </DialogContent>
      )}
    </Dialog>
  );
}

function SaveForm({ req, onDone }: { req: Extract<Request, { ask: "save" }>; onDone: (text: string | null) => void }) {
  const [locked, setLocked] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const strength = useStrength(locked ? password : "");
  const options = [
    { on: false, icon: LockOpen, label: t("Without a password"), hint: t("Anyone with the file can open it.") },
    { on: true, icon: Lock, label: t("With a password"), hint: t("Encrypted: it opens only with the password.") },
  ];
  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!locked) return onDone(req.text);
        if (busy || !strength?.ok) return;
        setBusy(true);
        setError(null);
        try {
          onDone(JSON.stringify(await sealWithPassword(req.kind, req.text, password)));
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
          setBusy(false);
        }
      }}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <DialogTitle className="font-serif text-xl font-bold">{t("Save this file with a password?")}</DialogTitle>
        <DialogDescription className="break-all">{req.name}</DialogDescription>
      </div>
      <fieldset className="grid gap-2 sm:grid-cols-2" disabled={busy}>
        <legend className="sr-only">{t("Save this file with a password?")}</legend>
        {options.map(({ on, icon: Icon, label, hint }) => (
          <label
            key={label}
            className={cx(
              "flex cursor-pointer flex-col gap-1 rounded-lg border p-3 has-focus-visible:ring-3 has-focus-visible:ring-ring/25",
              locked === on ? "border-indigo bg-indigo-wash" : "border-line hover:bg-sunken",
            )}
          >
            <input type="radio" name="file-password" className="sr-only" aria-label={label} checked={locked === on} onChange={() => setLocked(on)} />
            <span className="inline-flex items-center gap-2 font-semibold">
              <Icon aria-hidden className="size-4 shrink-0" /> {label}
            </span>
            <span className="text-sm text-ink-soft">{hint}</span>
          </label>
        ))}
      </fieldset>
      {locked && (
        <>
          <Field label={t("Password for this file")} hint={t("Use one you don't use anywhere else, and send it apart from the file. Nobody can recover it.")}>
            {/* Shown as typed: it's meant to be passed on, and a typo would lock the file for good. */}
            <input
              autoFocus
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              disabled={busy}
              className={cx(inputClass, "font-mono")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          {password && <StrengthMeter strength={strength} />}
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-madder">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button onClick={() => onDone(null)}>{t("Cancel")}</Button>
        <Button type="submit" variant="primary" disabled={busy || (locked && !strength?.ok)}>
          {busy ? t("Working…") : t("Save file")}
        </Button>
      </div>
    </form>
  );
}

function OpenForm({ req, onDone }: { req: Extract<Request, { ask: "open" }>; onDone: (text: string | null) => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !password) return;
        setBusy(true);
        setError(null);
        try {
          onDone(await openFile(req.file, password));
        } catch (err) {
          setError(err instanceof WrongPassword ? t("That password isn't right.") : t("This file is damaged and can't be opened."));
          setBusy(false);
        }
      }}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <DialogTitle className="font-serif text-xl font-bold">{t("This file has a password")}</DialogTitle>
        <DialogDescription className="break-all">{req.name}</DialogDescription>
      </div>
      <Field label={t("Password")}>
        <input
          autoFocus
          type="password"
          autoComplete="off"
          className={inputClass}
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setError(null);
          }}
          aria-invalid={!!error}
        />
      </Field>
      {error && (
        <p role="alert" className="text-sm text-madder">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button onClick={() => onDone(null)}>{t("Cancel")}</Button>
        <Button type="submit" variant="primary" disabled={!password || busy}>
          {busy ? t("Opening…") : t("Open file")}
        </Button>
      </div>
    </form>
  );
}
