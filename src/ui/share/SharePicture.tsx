/** Makes a picture of a character, a campaign or a session's recap, to save or to hand to another app. */
import { useEffect, useRef, useState } from "react";
import { Download, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { t } from "@/i18n";
import { savePicture } from "../../platform/files";
import { Button, Tabs } from "../kit";
import type { Look } from "../panels";
import { frameOf, Portrait } from "../Portrait";
import { drawPoster, type Poster, type Size, SIZES, SPILL } from "./poster";

export function SharePicture({ open, onClose, poster, look }: { open: boolean; onClose: () => void; poster: Poster; look: Look }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogTitle className="font-serif text-2xl font-bold">{t("Share a picture")}</DialogTitle>
        <DialogDescription className="text-ink-soft">{t("Made on this device. Nobody sees it until you send it.")}</DialogDescription>
        <Maker poster={poster} look={look} />
      </DialogContent>
    </Dialog>
  );
}

/** The frame's drawing as a picture of its own, with room around it for what stands out. */
function drawing(from: HTMLElement | null, { portrait }: Poster): string | undefined {
  const svg = from?.querySelector("svg")?.cloneNode(true) as SVGSVGElement | undefined;
  if (!svg || !portrait) return undefined;
  const [w, h] = frameOf(portrait.frame).box ?? [100, 100];
  const [vw, vh] = [w * (1 + 2 * SPILL), h * (1 + 2 * SPILL)];
  svg.setAttribute("viewBox", `${-w * SPILL} ${-h * SPILL} ${vw} ${vh}`);
  svg.setAttribute("width", String(vw * 8));
  svg.setAttribute("height", String(vh * 8));
  return new XMLSerializer().serializeToString(svg);
}

function Maker({ poster, look }: { poster: Poster; look: Look }) {
  const [size, setSize] = useState<Size>("post");
  const canvas = useRef<HTMLCanvasElement>(null);
  const cloth = useRef<HTMLDivElement>(null);
  /** The portrait as React draws it, for its frame. */
  const frame = useRef<HTMLDivElement>(null);
  const key = JSON.stringify(poster);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` is the poster
  useEffect(() => {
    if (!canvas.current || !cloth.current) return;
    // The colours are the panel's own, worked out by the browser.
    const { backgroundColor, color } = getComputedStyle(cloth.current);
    void drawPoster(canvas.current, poster, size, { cloth: backgroundColor, thread: color }, drawing(frame.current, poster));
  }, [key, size]);

  const file = async () => {
    const blob = await new Promise<Blob | null>((done) => canvas.current?.toBlob(done, "image/png"));
    if (!blob) throw new Error("no picture");
    const name = poster.title
      .replace(/[^\p{L}\p{N}\- ]+/gu, "")
      .trim()
      .replace(/\s+/g, "-");
    return new File([blob], `${name || "weaver"}-${size}.png`, { type: "image/png" });
  };
  const save = async () => {
    try {
      const f = await file();
      if (await savePicture(f.name, f)) toast.success(t("Picture saved."));
    } catch {
      toast.error(t("Couldn't make the picture."));
    }
  };
  const share = async () => {
    try {
      await navigator.share({ files: [await file()] });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) toast.error(t("Couldn't share it. Save it instead."));
    }
  };
  const canShare = typeof navigator.canShare === "function" && navigator.canShare({ files: [new File([""], "a.png", { type: "image/png" })] });
  const [w, h] = SIZES[size];
  return (
    <>
      <Tabs
        label={t("Size")}
        value={size}
        onChange={setSize}
        options={[
          ["post", t("Post")],
          ["story", t("Story")],
        ]}
      />
      {poster.portrait && (
        <div ref={frame} hidden>
          <Portrait look={poster.portrait} />
        </div>
      )}
      <div ref={cloth} {...look} className="panel mx-auto max-w-full transition-none!">
        <canvas
          ref={canvas}
          role="img"
          aria-label={t("Picture of {name}", { name: poster.title })}
          style={{ aspectRatio: `${w} / ${h}` }}
          className="block h-[min(28rem,52dvh)] max-w-full object-contain"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {canShare && (
          <Button variant="primary" onClick={() => void share()}>
            <Share2 /> {t("Send…")}
          </Button>
        )}
        <Button variant={canShare ? "secondary" : "primary"} onClick={() => void save()}>
          <Download /> {t("Save the picture")}
        </Button>
      </div>
    </>
  );
}
