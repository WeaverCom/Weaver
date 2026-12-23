import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Copy } from "lucide-react";
import type { Campaign } from "../core/campaign";
import { isPublicKey, makeTransfer, stepDown, type TransferMode } from "../core/handover";
import { getIdentity } from "../platform/identityStore";
import { saveShared } from "./filePassword";
import { Button, cx, Field, inputClass, Note, SelectBox } from "./kit";
import { ask } from "./confirm";
import { t } from "@/i18n";

/** Your public key: what another GM needs from you before they can take over or co-run a campaign. */
export function MyPublicKey() {
  const [key, setKey] = useState("");
  useEffect(() => {
    void getIdentity().then((i) => setKey(i.signing.publicKey));
  }, []);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 flex-1 rounded-md border border-line bg-sunken px-2 py-1 text-xs break-all">{key || "…"}</code>
      <Button size="sm" disabled={!key} onClick={() => navigator.clipboard?.writeText(key).then(() => toast.success(t("Copied.")))}>
        <Copy /> {t("Copy")}
      </Button>
    </div>
  );
}

/** GM only: pass the campaign to another GM, or add a co-GM. Makes a transfer file for them. */
export function HandoverPanel({ campaign: c, onSave }: { campaign: Campaign; onSave: (c: Campaign) => void | Promise<void> }) {
  const [mode, setMode] = useState<TransferMode>("handover");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = isPublicKey(key.trim().toLowerCase());
  async function make() {
    setBusy(true);
    try {
      const me = await getIdentity();
      const text = await makeTransfer(c, mode, key, me.signing);
      // Not saved: nothing to hand over, so nobody steps down.
      if (!(await saveShared(`${c.name.replace(/[^\p{L}\p{N}]+/gu, "-")}-transfer.json`, text, "weaver-transfer"))) return;
      if (mode === "handover") {
        if (
          await ask({
            title: t("Step down as GM?"),
            body: t("Once the new GM has the file, this device keeps the campaign as a player. Do it after the file reached them: your party copy and notes are removed from this device."),
            action: t("Step down"),
          })
        )
          await onSave(stepDown({ ...c, link: c.link ? { ...c.link, dmKey: key.trim().toLowerCase() } : c.link }));
      } else {
        // Remember the co-GM here too, so the rules this device publishes keep including them.
        await onSave({ ...c, link: c.link ? { ...c.link, coDmKeys: [...new Set([...(c.link.coDmKeys ?? []), key.trim().toLowerCase()])] } : c.link, updatedAt: new Date().toISOString() });
        toast.success(t("Co-GM added. Send them the file."));
      }
    } catch (e) {
      toast.error(e instanceof Error ? t(e.message) : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-line p-4">
      <h3 className="font-serif text-xl font-bold">{t("Change GM")}</h3>
      <p className="max-w-[68ch] text-sm text-ink-soft max-md:hidden">
        {t(
          "Pass the campaign to another GM, or add a co-GM who can run it from their own device. They send you their public key (Settings, or from their campaigns page); you send them the file this makes. It holds the whole campaign, including the party's encryption key, so keep it between the two of you.",
        )}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t("What should happen")} className="min-w-[min(14rem,100%)]">
          <SelectBox
            value={mode}
            onValueChange={(v) => setMode(v as TransferMode)}
            options={[
              { value: "handover", label: t("Hand over: they become the GM, I become a player") },
              { value: "co-dm", label: t("Co-GM: we both run it") },
            ]}
          />
        </Field>
        <Field label={t("Their public key")} className="min-w-[min(18rem,100%)] flex-1">
          <input className={cx(inputClass, "font-mono text-xs")} value={key} onChange={(e) => setKey(e.target.value)} placeholder="64 hex digits" aria-invalid={!!key && !valid} />
        </Field>
        <Button variant="primary" disabled={!valid || busy || c.role !== "dm"} onClick={make}>
          {t("Make the transfer file")}
        </Button>
      </div>
      {mode === "co-dm" && <Note>{t("Both devices publish to the same place, and the newest save wins: agree on who edits what.")}</Note>}
      <details>
        <summary className="cursor-pointer text-sm font-medium text-indigo">{t("My public key")}</summary>
        <div className="mt-2">
          <MyPublicKey />
        </div>
      </details>
    </section>
  );
}
