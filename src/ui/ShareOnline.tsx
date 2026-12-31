/** The last step before a campaign or a pack is online: what goes, who will see it, and handing it in on GitHub. */
import { useMemo, useState } from "react";
import { Download, ExternalLink } from "lucide-react";
import { isAdventurePack } from "../core/packRole";
import type { Pack } from "../core/schema";
import { MAX_SUBMISSION, packsAlong, submissionFile, submissionLink } from "../core/shareCampaign";
import { saveBytes } from "../platform/files";
import type { StoredPack } from "../storage/db";
import { Button, Note } from "./kit";
import { Button as UIButton } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getLocale, list as listed, t } from "@/i18n";

export const size = (bytes: number) => new Intl.NumberFormat(getLocale(), { style: "unit", unit: "megabyte", maximumFractionDigits: 1 }).format(bytes / 1024 / 1024);

export function ShareOnline({
  pack,
  heroes = [],
  packs,
  onSaved,
  onBack,
  onClose,
}: {
  pack: Pack;
  /** Heroes that go along with a campaign, by name. */
  heroes?: string[];
  packs: StoredPack[];
  onSaved?: () => Promise<void>;
  onBack?: () => void;
  onClose: () => void;
}) {
  const [saved, setSaved] = useState(false);
  const { name, id, version, license, dependencies } = pack.manifest;
  const campaign = isAdventurePack(pack);
  const { own, stuck } = useMemo(() => packsAlong(dependencies, packs), [dependencies, packs]);
  const file = useMemo(() => submissionFile([pack, ...own]), [pack, own]);
  const tooBig = file.byteLength > MAX_SUBMISSION;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl">{t("Share {name} online", { name })}</DialogTitle>
          <DialogDescription>
            {campaign ? t("Someone from Weaver looks at it first. Then every GM can find it in New campaign.") : t("Someone from Weaver looks at it first. Then everyone can find it in Packs.")}
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5">
          <dt className="text-ink-soft">{t("Version")}</dt>
          <dd>{version}</dd>
          {campaign ? (
            <>
              <dt className="text-ink-soft">{t("Heroes")}</dt>
              <dd className="[overflow-wrap:anywhere]">{heroes.length ? listed(heroes) : t("None, only the world")}</dd>
            </>
          ) : (
            <>
              <dt className="text-ink-soft">{t("License")}</dt>
              <dd className="[overflow-wrap:anywhere]">{t(license)}</dd>
            </>
          )}
          {own.length > 0 && (
            <>
              <dt className="text-ink-soft">{campaign ? t("Your packs") : t("Also yours")}</dt>
              <dd className="[overflow-wrap:anywhere]">{listed(own.map((p) => `${p.manifest.name} (${t(p.manifest.license)})`))}</dd>
            </>
          )}
        </dl>
        {!campaign && <p className="text-sm text-ink-soft">{t("Shared it before? Give it a higher version first.")}</p>}
        {stuck.length > 0 ? (
          <Note tone="error" title={t("It needs packs others can't get")}>
            {t("{packs}: made by someone else and not in Weaver's list. Take out what comes from there, or ask the author to share it.", { packs: listed(stuck) })}
          </Note>
        ) : tooBig ? (
          <Note tone="error" title={t("Too big to share")}>
            {t("It takes {size}, and GitHub takes up to {max}. Smaller pictures bring it down.", { size: size(file.byteLength), max: size(MAX_SUBMISSION) })}
          </Note>
        ) : (
          <>
            <Note tone="warn" title={t("Everyone can see it")}>
              {t("The file and your GitHub name are public as soon as you send the form. Weaver sends nothing by itself.")}
            </Note>
            <ol className="flex flex-col gap-3">
              <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <Button
                  variant={saved ? "secondary" : "primary"}
                  onClick={async () => {
                    if (!(await saveBytes(`${id}-${version}.zip`, new Blob([file], { type: "application/zip" }), { name: campaign ? "Weaver campaign" : "Weaver pack", ext: "zip" }))) return;
                    // A campaign is kept here too: sharing it again later makes the next version of it.
                    await onSaved?.();
                    setSaved(true);
                  }}
                >
                  <Download /> {t("1. Save the file")}
                </Button>
                {saved && (
                  <span role="status" className="text-sm text-moss">
                    {t("Saved")}
                  </span>
                )}
              </li>
              <li className="flex flex-col items-start gap-1.5">
                <UIButton asChild variant={saved ? "default" : "outline"}>
                  <a href={submissionLink(pack)} target="_blank" rel="noreferrer">
                    <ExternalLink /> {t("2. Open the form on GitHub")}
                  </a>
                </UIButton>
                <p className="text-sm text-ink-soft">{t("Add the file there and send it. You need a GitHub account.")}</p>
              </li>
            </ol>
          </>
        )}
        <DialogFooter>
          {onBack && <Button onClick={onBack}>{t("Back")}</Button>}
          <Button onClick={onClose}>{t("Close")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
