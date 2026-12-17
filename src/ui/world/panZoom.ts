/**
 * Zooming and moving around a big picture (a map, the relations graph): the mouse wheel or a pinch zooms
 * around the pointer, dragging moves. Content sits in a layer transformed by `view`.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

export interface View {
  s: number;
  x: number;
  y: number;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function usePanZoom({ min = 0.2, max = 8 }: { min?: number; max?: number } = {}) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ s: 1, x: 0, y: 0 });
  /** The scale that last showed the whole content (from `fit`): how far in the view is, compared to it. */
  const [whole, setWhole] = useState(1);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ x: number; y: number } | null>(null);
  /** True once the current press has moved far enough to be a drag; clicks check it to tell the two apart. */
  const dragged = useRef(false);

  const zoomAt = useCallback(
    (factor: number, cx: number, cy: number) =>
      setView((v) => {
        const s = clamp(v.s * factor, min, max);
        const k = s / v.s;
        return { s, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
      }),
    [min, max],
  );

  // The wheel listener can't be passive: it stops the page from scrolling while zooming.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  // A press can end outside the box (over a panel, off the window): forget it wherever it ends.
  useEffect(() => {
    const forget = (e: PointerEvent) => pointers.current.delete(e.pointerId);
    window.addEventListener("pointerup", forget);
    window.addEventListener("pointercancel", forget);
    return () => {
      window.removeEventListener("pointerup", forget);
      window.removeEventListener("pointercancel", forget);
    };
  }, []);

  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) {
      start.current = { x: e.clientX, y: e.clientY };
      dragged.current = false;
    }
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const pts = [...pointers.current.values()];
    if (pts.length === 1) {
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 4) {
        if (!dragged.current) box.current?.setPointerCapture(e.pointerId);
        dragged.current = true;
      }
      if (dragged.current) setView((v) => ({ ...v, x: v.x + e.clientX - prev.x, y: v.y + e.clientY - prev.y }));
    } else if (pts.length === 2) {
      const other = pts.find((p) => p !== prev)!;
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      const r = box.current!.getBoundingClientRect();
      dragged.current = true;
      if (before > 0) zoomAt(after / before, (e.clientX + other.x) / 2 - r.left, (e.clientY + other.y) / 2 - r.top);
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const onPointerUp = (e: ReactPointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (box.current?.hasPointerCapture(e.pointerId)) box.current.releasePointerCapture(e.pointerId);
  };

  /** Zoom in or out around the middle (the + and − buttons). */
  const zoomBy = (factor: number) => {
    const r = box.current?.getBoundingClientRect();
    zoomAt(factor, (r?.width ?? 0) / 2, (r?.height ?? 0) / 2);
  };

  /**
   * Shows the part of the content from (ox, oy), `w`×`h` big at scale 1, whole and centred, zoomed in no
   * further than `most`, leaving `right` pixels free on the right (for a panel floating there).
   */
  const fit = useCallback(
    (w: number, h: number, ox = 0, oy = 0, most = max, right = 0) => {
      const r = box.current?.getBoundingClientRect();
      if (!r || !w || !h) return;
      const room = Math.max(r.width / 2, r.width - right);
      const s = clamp(Math.min(room / w, r.height / h) * 0.95, min, Math.min(max, most));
      setWhole(s);
      setView({ s, x: (room - w * s) / 2 - ox * s, y: (r.height - h * s) / 2 - oy * s });
    },
    [min, max],
  );

  return { box, view, whole, setView, dragged, zoomBy, fit, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp } };
}
