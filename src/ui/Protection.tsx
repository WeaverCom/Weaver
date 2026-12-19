/**
 * Password protection on screen: the gate in front of the app (a lock screen while Weaver is protected and
 * locked, with the recovery code for a forgotten password), and the Settings section to turn it on (backup
 * first, then the password, then the recovery code), change the password, get a new code, lock, or turn it
 * off. See storage/protection.ts.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Copy, Download, KeyRound, Lock, LockOpen, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { MIN_PASSWORD, newRecoveryCode, WrongPassword } from "../core/vault";
import {
  changePassword,
  disableProtection,
  enableProtection,
  loadProtection,
  lockNow,
  replaceRecoveryCode,
  setPasswordAfterRecovery,
  unlock,
  unlockWithCode,
  useProtection,
} from "../storage/protection";
import { saveTextFile } from "../platform/files";
import { saveBackup } from "./BackupSettings";
import { passwordStrength, WeakPassword, type Strength } from "../core/passwordStrength";
import { db } from "../storage/db";
import { Button, cx, Field, inputClass, Note } from "./kit";
import { ask, AskHost } from "./confirm";
import { getLocale, msg, t } from "@/i18n";

const failText = (e: unknown) =>
  e instanceof WrongPassword ? t("That password isn't right.") : e instanceof WeakPassword ? t("That password is too easy to guess.") : e instanceof Error ? e.message : String(e);

/** Renders the app only once it may read its data: right away when unprotected, after the password otherwise. */
export function ProtectionGate({ children }: { children: ReactNode }) {
  const status = useProtection();
  useEffect(() => {
    void loadProtection();
  }, []);
  if (status === "loading") return null;
  if (status === "locked")
    return (
      <>
        <LockScreen />
        <AskHost />
      </>
    );
  return (
    <>
      {children}
      {status === "recovered" && <NewPasswordAfterRecovery />}
    </>
  );
}

/** Opened with the recovery code: a new password before anything else. */
function NewPasswordAfterRecovery() {
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const strength = useStrength(next);
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="recovered-title" className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4">
      <form
        className="stitched flex max-h-[90dvh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-xl border border-line bg-surface p-6 shadow-lg"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await setPasswordAfterRecovery(next);
            toast.success(t("New password set. Your recovery code still works."));
          } catch (err) {
            setError(failText(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2 id="recovered-title" className="font-serif text-2xl font-bold">
          {t("Choose a new password")}
        </h2>
        <p className="text-ink-soft">{t("You opened Weaver with your recovery code. Pick a new password to use from now on.")}</p>
        <NewPasswordFields next={next} again={again} setNext={setNext} setAgain={setAgain} strength={strength} />
        {error && (
          <p role="alert" className="text-sm text-madder">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" disabled={busy || !strength?.ok || next !== again}>
          {busy ? t("Working…") : t("Set new password")}
        </Button>
      </form>
    </div>
  );
}

function LockScreen() {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const [lostCode, setLostCode] = useState(false);
  async function submit(e: { preventDefault: () => void }) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await (forgot ? unlockWithCode(password) : unlock(password));
    } catch (err) {
      setError(failText(err));
      setPassword("");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="grid min-h-dvh place-items-center bg-background p-4">
      <form onSubmit={submit} className="stitched flex w-full max-w-sm flex-col gap-4 rounded-xl border border-line bg-surface p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <Lock aria-hidden className="size-6 text-indigo" />
          <h1 className="font-serif text-2xl font-bold">{t("Weaver is locked")}</h1>
        </div>
        {forgot ? (
          <Field label={t("Recovery code")} hint={t("The code Weaver showed you when you turned protection on: five groups of five letters and numbers.")}>
            <input
              autoFocus
              key="code"
              autoComplete="off"
              spellCheck={false}
              className={cx(inputClass, "font-mono uppercase")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={!!error}
            />
          </Field>
        ) : (
          <Field label={t("Password")}>
            <input
              autoFocus
              key="password"
              type="password"
              autoComplete="current-password"
              className={inputClass}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={!!error}
            />
          </Field>
        )}
        {error && (
          <p role="alert" className="text-sm text-madder">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" disabled={!password || busy}>
          {busy ? t("Opening…") : t("Unlock")}
        </Button>
        <button
          type="button"
          className="self-start text-sm text-ink-soft hover:text-indigo hover:underline"
          onClick={() => {
            setForgot(!forgot);
            setPassword("");
            setError(null);
          }}
        >
          {forgot ? t("Use your password instead") : t("Forgot your password? Use your recovery code")}
        </button>
        {forgot && (
          <button type="button" className="self-start text-sm text-ink-soft hover:text-indigo hover:underline" onClick={() => setLostCode(!lostCode)}>
            {t("Lost the code too?")}
          </button>
        )}
        {forgot && lostCode && (
          <Note tone="warn">
            <span className="flex flex-col gap-2">
              {t(
                "Without the password or the code, nobody can open your data, not even Weaver's makers. A backup saved before you turned protection on still opens as it is. Or start over on this device: that erases everything Weaver keeps here (characters, campaigns, packs). Backups and other devices aren't touched.",
              )}
              <Button size="sm" variant="danger" className="self-start" onClick={() => void eraseEverything()}>
                {t("Erase and start over")}
              </Button>
            </span>
          </Note>
        )}
      </form>
    </main>
  );
}

/** Deletes every Weaver database on this device, after asking twice. */
async function eraseEverything() {
  if (
    !(await ask({
      title: t("Erase everything on this device?"),
      body: t("All characters, campaigns, packs and settings Weaver keeps on this device are deleted for good."),
      action: t("Erase everything"),
      danger: true,
    }))
  )
    return;
  const names = (await indexedDB.databases?.())?.map((d) => d.name).filter((n): n is string => !!n?.startsWith("weaver-")) ?? [];
  await Promise.all(
    names.map(
      (n) =>
        new Promise<void>((done) => {
          const r = indexedDB.deleteDatabase(n);
          r.onsuccess = r.onerror = r.onblocked = () => done();
        }),
    ),
  );
  location.reload();
}

/** Checks the password as it's typed (a moment after typing stops). Undefined while checking. */
function useStrength(password: string): Strength | undefined {
  const [result, setResult] = useState<{ for: string; strength: Strength }>();
  const [related, setRelated] = useState<string[]>([]);
  // The person's characters' names: the first thing someone who knows them would try.
  useEffect(() => {
    db.listCharacters()
      .then((cs) => setRelated(cs.flatMap((c) => c.name.split(/\s+/)).filter((w) => w.length > 2)))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!password) return;
    let live = true;
    const id = setTimeout(() => {
      void passwordStrength(password, related, getLocale()).then((strength) => live && setResult({ for: password, strength }));
    }, 250);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [password, related]);
  return result?.for === password ? result.strength : undefined;
}

const STRENGTH_LABELS = [msg("Very easy to guess"), msg("Very easy to guess"), msg("Easy to guess"), msg("Almost there"), msg("Strong")];

function StrengthMeter({ strength }: { strength?: Strength }) {
  if (!strength) return <p className="text-sm text-ink-soft">{t("Checking…")}</p>;
  const { score, ok } = strength;
  return (
    <div className="flex flex-col gap-1" aria-live="polite">
      <div className="flex gap-1" aria-hidden>
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={cx("h-1.5 flex-1 rounded-full", n <= Math.max(1, score) ? (ok ? "bg-indigo" : score >= 3 ? "bg-gold" : "bg-madder") : "bg-sunken")} />
        ))}
      </div>
      <p className={cx("text-sm", ok ? "text-indigo" : "text-ink-soft")}>
        <strong>{t(STRENGTH_LABELS[score])}.</strong> {strength.warning ?? ""} {ok ? "" : (strength.suggestions[0] ?? t("Add another unrelated word."))}
      </p>
    </div>
  );
}

/** The new password, typed twice, with how strong it is and the warning not to reuse an important one. */
function NewPasswordFields({ next, again, setNext, setAgain, strength }: { next: string; again: string; setNext: (v: string) => void; setAgain: (v: string) => void; strength?: Strength }) {
  return (
    <>
      <Note tone="warn" title={t("Use a password only for Weaver")}>
        {t(
          "Never one you use for your email, bank, work or anything else that matters. Anyone who copies your Weaver files (a backup, the sync folder) can try passwords on their own computer for as long as they like: if they ever found it, it mustn't open anything else.",
        )}
      </Note>
      <Field label={t("New password")} hint={t("Four or more unrelated words are easy to remember and very hard to guess. At least {n} characters.", { n: MIN_PASSWORD })}>
        <input type="password" autoComplete="new-password" className={inputClass} value={next} onChange={(e) => setNext(e.target.value)} />
      </Field>
      {next && <StrengthMeter strength={strength} />}
      <Field label={t("Type it again")}>
        <input type="password" autoComplete="new-password" className={inputClass} value={again} onChange={(e) => setAgain(e.target.value)} aria-invalid={!!again && again !== next} />
      </Field>
      {again && again !== next && <p className="text-sm text-madder">{t("The two don't match.")}</p>}
    </>
  );
}

/** The recovery code, shown once, to copy, save or write down; "Done" only once the person says it's kept. */
function RecoveryCodeCard({ code, busy, action, onDone }: { code: string; busy?: boolean; action: string; onDone: () => void }) {
  const [kept, setKept] = useState(false);
  const fileText = () => [t("Weaver recovery code"), "", code, "", t("It opens your Weaver data if you forget your password. Keep it somewhere safe and private, away from this device.")].join("\n");
  return (
    <div className="flex flex-col gap-3">
      <Note tone="warn" title={t("Your recovery code")}>
        {t(
          "If you ever forget your password, this code opens your data instead. Keep it somewhere safe and private: on paper, or in a password manager. Anyone with it can open your data. It's shown only now.",
        )}
      </Note>
      <input
        readOnly
        aria-label={t("Recovery code")}
        value={code}
        onFocus={(e) => e.currentTarget.select()}
        className="w-full rounded-lg border border-line bg-sunken px-4 py-3 text-center font-mono text-lg font-semibold tracking-wider"
      />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => navigator.clipboard?.writeText(code).then(() => toast.success(t("Copied.")))}>
          <Copy /> {t("Copy")}
        </Button>
        <Button size="sm" onClick={() => void saveTextFile("weaver-recovery-code.txt", fileText(), { name: t("Recovery code"), ext: "txt", mime: "text/plain" })}>
          <Download /> {t("Save as a file")}
        </Button>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={kept} onChange={(e) => setKept(e.target.checked)} />
        {t("I've kept the code somewhere safe, away from this device.")}
      </label>
      <Button variant="primary" className="self-start" disabled={!kept || busy} onClick={onDone}>
        {busy ? t("Working…") : action}
      </Button>
    </div>
  );
}

/** Settings: protect Weaver with a password. */
export function ProtectionSettings() {
  const status = useProtection();
  const on = status === "open" || status === "recovered";
  /** Turning on goes backup → password → code; "code" alone is a new code for an existing vault. */
  const [mode, setMode] = useState<"idle" | "backup" | "enable" | "enable-code" | "change" | "disable" | "new-code" | "show-code">("idle");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reset = () => {
    setMode("idle");
    setCurrent("");
    setNext("");
    setAgain("");
    setCode("");
    setError(null);
  };
  const strength = useStrength(next);
  const newOk = !!strength?.ok && next === again;
  async function run(work: () => Promise<void>, done?: string) {
    setBusy(true);
    setError(null);
    try {
      await work();
      if (done) toast.success(done);
      return true;
    } catch (e) {
      setError(failText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const currentField = (
    <Field label={t("Current password")}>
      <input type="password" autoComplete="current-password" className={inputClass} value={current} onChange={(e) => setCurrent(e.target.value)} />
    </Field>
  );
  const errorLine = error && (
    <p role="alert" className="text-sm text-madder">
      {error}
    </p>
  );
  const cancel = (
    <Button type="button" variant="quiet" onClick={reset} disabled={busy}>
      {t("Cancel")}
    </Button>
  );
  return (
    <section className="flex max-w-2xl flex-col gap-3">
      <h3 className="flex items-center gap-2 font-serif text-xl font-bold">
        {on ? <ShieldCheck aria-hidden className="size-5 text-indigo" /> : <LockOpen aria-hidden className="size-5 text-ink-soft" />}
        {t("Password protection")}
      </h3>
      <p className="text-ink-soft">
        {on
          ? t("On. Your characters, campaigns, notes, chats, your own packs and your identity are stored encrypted. Weaver asks for the password each time it opens.")
          : t("Off. Turn it on to store your characters, campaigns, notes, chats, your own packs and your identity encrypted on this device, opened only with your password.")}
      </p>
      <Note tone="info">
        {t(
          "It keeps your data safe from someone who gets your files, a backup or this device while Weaver is closed. It can't help against harmful software running on the device while Weaver is open. Your sync folder and backups are sealed with the same password.",
        )}
      </Note>
      {mode === "idle" &&
        (on ? (
          <div className="flex flex-wrap gap-2">
            <Button onClick={lockNow}>
              <Lock /> {t("Lock now")}
            </Button>
            <Button onClick={() => setMode("change")}>{t("Change password")}</Button>
            <Button onClick={() => setMode("new-code")}>
              <KeyRound /> {t("New recovery code")}
            </Button>
            <Button variant="danger" onClick={() => setMode("disable")}>
              {t("Turn off")}
            </Button>
          </div>
        ) : (
          <Button variant="primary" className="self-start" onClick={() => setMode("backup")}>
            <ShieldCheck /> {t("Protect with a password")}
          </Button>
        ))}

      {mode === "backup" && (
        <div className="flex flex-col gap-3 rounded-lg border border-line p-4">
          <p className="font-medium">{t("Step 1 of 3: save a backup first")}</p>
          <p className="text-sm text-ink-soft">
            {t("A copy of everything as it is now, before it's encrypted. If you ever lose both the password and the recovery code, this file still opens. Keep it somewhere private.")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={busy} onClick={() => void run(async () => void ((await saveBackup()) && setMode("enable")))}>
              <Download /> {t("Save a backup and continue")}
            </Button>
            <Button onClick={() => setMode("enable")}>{t("Skip")}</Button>
            {cancel}
          </div>
          {errorLine}
        </div>
      )}

      {mode === "enable" && (
        <form
          className="flex flex-col gap-3 rounded-lg border border-line p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newOk) return;
            setCode(newRecoveryCode());
            setMode("enable-code");
          }}
        >
          <p className="font-medium">{t("Step 2 of 3: choose a password")}</p>
          <NewPasswordFields next={next} again={again} setNext={setNext} setAgain={setAgain} strength={strength} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary" disabled={!newOk}>
              {t("Continue")}
            </Button>
            {cancel}
          </div>
        </form>
      )}

      {mode === "enable-code" && (
        <div className="flex flex-col gap-3 rounded-lg border border-line p-4">
          <p className="font-medium">{t("Step 3 of 3: keep your recovery code")}</p>
          <RecoveryCodeCard
            code={code}
            busy={busy}
            action={t("Protect")}
            onDone={() => void run(() => enableProtection(next, code), t("Weaver is protected with your password.")).then((ok) => ok && reset())}
          />
          {errorLine}
          {cancel}
        </div>
      )}

      {(mode === "change" || mode === "disable" || mode === "new-code") && (
        <form
          className="flex flex-col gap-3 rounded-lg border border-line p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (mode === "change" && newOk && current) void run(() => changePassword(current, next), t("Password changed.")).then((ok) => ok && reset());
            if (mode === "disable" && current) void run(() => disableProtection(current), t("Password protection is off.")).then((ok) => ok && reset());
            if (mode === "new-code" && current)
              void run(async () => {
                setCode(await replaceRecoveryCode(current));
                setMode("show-code");
              });
          }}
        >
          {mode === "disable" && (
            <Note tone="warn">
              {t("Your data will be stored unencrypted on this device. A sync folder protected with this password stays protected: this device will need the password again to keep syncing.")}
            </Note>
          )}
          {mode === "new-code" && (
            <p className="text-sm text-ink-soft">{t("A new recovery code replaces the old one, which stops working. Use it if the old code was lost or someone else may have seen it.")}</p>
          )}
          {mode === "change" && <p className="text-sm text-ink-soft">{t("Your recovery code keeps working with the new password.")}</p>}
          {currentField}
          {mode === "change" && <NewPasswordFields next={next} again={again} setNext={setNext} setAgain={setAgain} strength={strength} />}
          {errorLine}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant={mode === "disable" ? "danger" : "primary"} disabled={busy || !current || (mode === "change" && !newOk)}>
              {busy ? t("Working…") : mode === "change" ? t("Change password") : mode === "new-code" ? t("Make a new code") : t("Turn off")}
            </Button>
            {cancel}
          </div>
        </form>
      )}

      {mode === "show-code" && (
        <div className="flex flex-col gap-3 rounded-lg border border-line p-4">
          <RecoveryCodeCard
            code={code}
            action={t("Done")}
            onDone={() => {
              toast.success(t("New recovery code saved. The old one no longer works."));
              reset();
            }}
          />
        </div>
      )}
    </section>
  );
}
