/** Reading codes with this device's camera. The pictures are looked at on this device and never kept or sent. */
import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { Button, cx, Note } from "../kit";
import { Yarn } from "../Loading";
import { t } from "@/i18n";

const canFilm = () => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
const EVERY_MS = 150;
/** Wide enough for a code across half the picture, small enough to look through many times a second. */
const WIDTH = 720;

/** Whether the person already said yes to the camera, so it can open without another question. */
export async function cameraAllowed(): Promise<boolean> {
  if (!canFilm()) return false;
  try {
    return (await navigator.permissions.query({ name: "camera" as PermissionName })).state === "granted";
  } catch {
    return false;
  }
}

/**
 * The camera's picture, read until `onCode` gets something. `front`: the camera to try first is the one facing the
 * person (a laptop's); phones use the one at the back. `onReady`: the camera opened, or it can't.
 */
export function Scanner({ onCode, onReady, className }: { onCode: (text: string) => void; onReady?: (on: boolean) => void; className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"opening" | "on" | "off">("opening");
  const [tries, setTries] = useState(0);
  const latest = useRef({ onCode, onReady });
  latest.current = { onCode, onReady };

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tries` opens it again
  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gone = false;
    setState("opening");
    void (async () => {
      try {
        if (!canFilm()) throw new Error("no camera");
        // The part that reads codes comes only when it's needed.
        const [found, decode] = await Promise.all([
          navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false }),
          import("qr/decode.js").then((m) => m.default),
        ]);
        stream = found;
        const v = video.current;
        if (gone || !v) return stream.getTracks().forEach((x) => void x.stop());
        v.srcObject = stream;
        await v.play().catch(() => undefined);
        setState("on");
        latest.current.onReady?.(true);
        const canvas = document.createElement("canvas");
        const pen = canvas.getContext("2d", { willReadFrequently: true })!;
        const look = () => {
          if (gone) return;
          if (v.videoWidth && document.visibilityState === "visible") {
            const scale = Math.min(1, WIDTH / v.videoWidth);
            canvas.width = Math.round(v.videoWidth * scale);
            canvas.height = Math.round(v.videoHeight * scale);
            pen.drawImage(v, 0, 0, canvas.width, canvas.height);
            try {
              const text = decode(pen.getImageData(0, 0, canvas.width, canvas.height));
              if (text) latest.current.onCode(text);
            } catch {
              // No code in this picture.
            }
          }
          timer = setTimeout(look, EVERY_MS);
        };
        look();
      } catch {
        if (gone) return;
        setState("off");
        latest.current.onReady?.(false);
      }
    })();
    return () => {
      gone = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((x) => void x.stop());
    };
  }, [tries]);

  if (state === "off")
    return (
      <Note tone="info" className={className}>
        <p>{canFilm() ? t("The camera isn't available. Allow it in the browser's address bar, or paste the code instead.") : t("This device has no camera Weaver can use. Paste the code instead.")}</p>
        {canFilm() && (
          <Button size="sm" className="mt-2" onClick={() => setTries(tries + 1)}>
            <Camera /> {t("Try again")}
          </Button>
        )}
      </Note>
    );
  return (
    <div className={cx("relative overflow-hidden rounded-lg bg-rail", className)}>
      <video ref={video} playsInline muted aria-label={t("Your camera")} className="size-full object-cover" />
      {state === "opening" && <Yarn short behind="var(--rail)" className="absolute inset-0 m-auto w-28 text-rail-ink" />}
      {/* Where to hold the code: four sewn corners. */}
      <span aria-hidden className="pointer-events-none absolute inset-0 m-auto aspect-square h-3/4 border-2 border-dashed border-rail-ink/80" />
    </div>
  );
}
