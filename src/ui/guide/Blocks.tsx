/** Renders guide text (guide/types.ts) in the app's look. */
import { useState, type ReactNode } from "react";
import { Lightbulb, TriangleAlert } from "lucide-react";
import { t, useLocale, type Locale } from "@/i18n";
import { cx, Tabs } from "../kit";
import { Fold, TextTable } from "../reading";
import type { ActionKey, Block, GuideText } from "./types";
import en from "./en";
import pt from "./pt";
import es from "./es";

const GUIDES: Record<Locale, GuideText> = { en, pt, es };
export const useGuide = (): GuideText => GUIDES[useLocale()] ?? en;

/** **bold** → <strong>. The ">" of a path ("Campaigns > New campaign") never starts or ends a line alone. */
export function Inline({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <strong key={i} className="font-semibold text-ink">
            {p.replaceAll(" > ", "\u00a0> ")}
          </strong>
        ) : (
          p
        ),
      )}
    </>
  );
}

const SERVICES = [
  ["gdrive", "Google Drive"],
  ["dropbox", "Dropbox"],
  ["onedrive", "OneDrive"],
] as const;

function Services({ steps }: { steps: Record<(typeof SERVICES)[number][0], string[]> }) {
  const [which, setWhich] = useState<(typeof SERVICES)[number][0]>("gdrive");
  return (
    <div className="flex flex-col gap-3">
      <Tabs label={t("Cloud service")} value={which} onChange={setWhich} options={SERVICES.map(([k, name]) => [k, name])} />
      <ol className="list-decimal space-y-1.5 pl-6">
        {steps[which].map((s, i) => (
          <li key={i}>
            <Inline text={s} />
          </li>
        ))}
      </ol>
    </div>
  );
}

export function Blocks({ blocks, action }: { blocks: Block[]; action?: (k: ActionKey) => ReactNode }) {
  return (
    <div className="flex max-w-(--measure) flex-col gap-3 text-[1.02rem] leading-relaxed">
      {blocks.map((b, i) => {
        if ("p" in b)
          return (
            <p key={i}>
              <Inline text={b.p} />
            </p>
          );
        if ("h" in b)
          return (
            <h4 key={i} className="mt-4 font-serif text-xl font-bold first:mt-0">
              <Inline text={b.h} />
            </h4>
          );
        if ("ol" in b || "ul" in b) {
          const items = "ol" in b ? b.ol : b.ul;
          const List = "ol" in b ? "ol" : "ul";
          return (
            <List key={i} className={cx("space-y-2 pl-6 marker:text-ink-soft", "ol" in b ? "list-decimal" : "list-disc")}>
              {items.map((s, j) => (
                <li key={j}>
                  <Inline text={s} />
                </li>
              ))}
            </List>
          );
        }
        if ("tip" in b || "warn" in b) {
          const warn = "warn" in b;
          return (
            <div key={i} className={cx("flex gap-2.5 rounded-lg border p-3 text-[0.97rem]", warn ? "border-madder/50 bg-madder/5" : "border-gold/60 bg-gold-wash/50")}>
              {warn ? <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-madder" /> : <Lightbulb aria-hidden className="mt-0.5 size-4 shrink-0 text-gold" />}
              <p>
                <Inline text={warn ? b.warn : b.tip} />
              </p>
            </div>
          );
        }
        if ("fold" in b)
          return (
            <Fold key={i} title={b.fold}>
              <Blocks blocks={b.body} action={action} />
            </Fold>
          );
        if ("table" in b) return <TextTable key={i} {...b.table} cell={(text) => <Inline text={text} />} />;
        if ("services" in b) return <Services key={i} steps={b.services} />;
        if ("action" in b) return <div key={i}>{action?.(b.action)}</div>;
        return null;
      })}
    </div>
  );
}
