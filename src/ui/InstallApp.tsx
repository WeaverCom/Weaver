/** Recommends installing the website on phones and tablets, and how. */
import { useState } from "react";
import { Download } from "lucide-react";
import { t } from "@/i18n";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { install, type InstallWay, recommendInstall, useInstallWay } from "../platform/install";
import { Button, Note } from "./kit";

const HIDDEN = "weaver.installHint";

function How({ way }: { way: InstallWay }) {
  if (way === "prompt")
    return (
      <Button size="sm" variant="primary" className="mt-2" onClick={() => void install()}>
        <Download /> {t("Install Weaver")}
      </Button>
    );
  return (
    <p className="mt-1 text-sm">
      {way === "ios"
        ? t("In Safari, tap Share, then “Add to Home Screen”. The app starts empty: if you already have characters here, save a backup first and restore it there.")
        : t("Open your browser's menu and choose “Install app” or “Add to Home screen”.")}
    </p>
  );
}

const why = () => t("It works without internet and opens like any other app.");

/** The recommendation on phones and tablets, until it's installed or dismissed. */
export function useInstallHint() {
  const way = useInstallWay();
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(HIDDEN) === "dismissed";
    } catch {
      return false;
    }
  });
  if (hidden || way === "none" || !recommendInstall()) return null;
  return (
    <Note
      tone="info"
      slim
      className="no-print"
      title={t("Install Weaver on this device")}
      onDismiss={() => {
        setHidden(true);
        try {
          localStorage.setItem(HIDDEN, "dismissed");
        } catch {
          /* private mode: hidden for this session only */
        }
      }}
    >
      {/* Phones: the title says enough, and how to do it opens beside it. */}
      <div className="max-md:hidden">
        <p className="text-sm">{why()}</p>
        <How way={way} />
      </div>
      <div className="md:hidden">
        {way === "prompt" ? (
          <Button size="sm" variant="primary" className="h-8 px-2.5" onClick={() => void install()}>
            {t("Install")}
          </Button>
        ) : (
          <Popover>
            <PopoverTrigger asChild>
              <Button size="sm" className="h-8 px-2.5">
                {t("How")}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 p-4">
              <p className="text-sm">{why()}</p>
              <How way={way} />
            </PopoverContent>
          </Popover>
        )}
      </div>
    </Note>
  );
}

/** Settings > Updates: the same, always there while it isn't installed. */
export function InstallSettings() {
  const way = useInstallWay();
  if (way === "none") return null;
  return (
    <section className="stitched rounded-xl border border-line bg-surface p-5 shadow-xs">
      <h3 className="font-serif text-xl font-bold">{t("Install Weaver on this device")}</h3>
      <p className="mt-1 max-w-[72ch] text-sm text-ink-soft">{why()}</p>
      <How way={way} />
    </section>
  );
}
