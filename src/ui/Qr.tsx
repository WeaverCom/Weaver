/** A QR code of any text. */
import { useMemo } from "react";
import { encode } from "uqr";
import { cx } from "./kit";

/** Always dark on light, whatever the theme: some cameras can't read the opposite. */
export function Qr({ text, label, className }: { text: string; label: string; className?: string }) {
  const { data, size } = useMemo(() => encode(text, { ecc: "M", border: 4 }), [text]);
  const path = data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges" className={cx("mx-auto aspect-square w-full max-w-72 rounded-lg border border-line", className)}>
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#1f2130" />
    </svg>
  );
}
