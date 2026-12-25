/** The keepsake book: a character's story as a small book, to print or save as a PDF. The player picks its chapters. */
import { useCallback, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { BookHeart, Printer } from "lucide-react";
import type { Campaign } from "../core/campaign";
import { type Character, totalLevel } from "../core/character";
import { type Chapter, keepsake } from "../core/keepsake";
import { nameFromRef, type ContentRegistry } from "../core/registry";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { txName } from "@/i18n/content";
import { Button } from "./kit";
import { Markdown } from "./Markdown";
import { PortraitPicture } from "./Portrait";
import { PrintFrame } from "./PrintFrame";
import { usePrintOnce } from "./printOnce";
import { t } from "@/i18n";

/** References are written `@[Name]` and `#[Name]`: in a book they're just the name. */
const plain = (text: string) => text.replace(/[@#]\[([^\]]+)\]/g, "$1");

function Book({ c, campaign, registry, chapters, portrait }: { c: Character; campaign?: Campaign; registry: ContentRegistry; chapters: Chapter[]; portrait: boolean }) {
  const name = (ref: string) => {
    const e = registry.get(ref);
    return e ? txName(e) : nameFromRef(ref);
  };
  const line = [c.speciesRef && name(c.speciesRef), ...c.classes.map((x) => `${name(x.classRef)} ${x.level}`), !c.classes.length && totalLevel(c) > 0 && t("Level {n}", { n: totalLevel(c) })]
    .filter(Boolean)
    .join(", ");
  return (
    <article className="flex flex-col gap-8 font-serif leading-relaxed">
      <header className="flex flex-col items-center gap-3 text-center">
        {portrait && c.appearance.portrait && (
          // The picture fills the box around it.
          <div className="relative size-52 shrink-0 overflow-hidden rounded-xl border border-line">
            <PortraitPicture look={c.appearance} />
          </div>
        )}
        <h1 className="text-4xl font-bold break-words">{c.name}</h1>
        {c.nickname.trim() && <p className="text-xl italic">“{c.nickname.trim()}”</p>}
        {line && <p>{line}</p>}
        {campaign && <p className="italic">{campaign.name}</p>}
      </header>
      {chapters.map((ch) => (
        <section key={ch.id} className="flex flex-col gap-3">
          <h2 className="break-after-avoid border-b border-line pb-1 text-2xl font-bold">
            {ch.under && <span className="block text-sm font-normal text-ink-soft">{ch.under}</span>}
            {ch.title || t("Untitled")}
          </h2>
          {ch.parts.map((p, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a chapter's parts are read-only here
            <div key={i}>
              {p.title && <h3 className="break-after-avoid font-bold">{p.title}</h3>}
              <Markdown text={plain(p.text)} />
            </div>
          ))}
        </section>
      ))}
    </article>
  );
}

function PrintBook({ onDone, ...book }: Parameters<typeof Book>[0] & { onDone: () => void }) {
  // Long enough for the dialog it was opened from to be gone from the page.
  usePrintOnce(onDone, 400);
  return createPortal(
    <div className="classic-sheet">
      <PrintFrame>
        <Book {...book} />
      </PrintFrame>
    </div>,
    document.body,
  );
}

export function KeepsakeButton({ character: c, campaign, registry }: { character: Character; campaign?: Campaign; registry: ContentRegistry }) {
  const [open, setOpen] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const all = useMemo(() => (open || printing ? keepsake(c, campaign) : []), [c, campaign, open, printing]);
  const done = useCallback(() => setPrinting(false), []);
  const book = { c, campaign, registry, chapters: all.filter((x) => !left.has(x.id)), portrait: !left.has("portrait") };
  const toggle = (id: string) => setLeft((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));
  const choices = [...(c.appearance.portrait ? [{ id: "portrait", title: t("Portrait") }] : []), ...all];
  return (
    <>
      <Button size="sm" variant="quiet" onClick={() => setOpen(true)}>
        <BookHeart /> {t("Keepsake book")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-3xl">
          <DialogTitle className="font-serif text-2xl font-bold">{t("Keepsake book")}</DialogTitle>
          <DialogDescription className="text-ink-soft">{t("The story of {name}, to print or save as a PDF.", { name: c.name })}</DialogDescription>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {choices.map((x) => (
              <label key={x.id} className="flex items-center gap-1.5 text-sm">
                <input type="checkbox" className="size-4" checked={!left.has(x.id)} onChange={() => toggle(x.id)} />
                {x.title || t("Untitled")}
              </label>
            ))}
            <Button
              variant="primary"
              className="ml-auto"
              onClick={() => {
                setOpen(false);
                setPrinting(true);
              }}
            >
              <Printer /> {t("Print or save as PDF")}
            </Button>
          </div>
          <div className="min-h-0 overflow-y-auto rounded-lg border border-line bg-surface p-6 max-md:p-4">
            <Book {...book} />
            {all.length === 0 && <p className="mt-6 text-center text-ink-soft">{t("Nothing written yet: the book fills in from the Story page and the notebook.")}</p>}
          </div>
        </DialogContent>
      </Dialog>
      {printing && <PrintBook {...book} onDone={done} />}
    </>
  );
}
