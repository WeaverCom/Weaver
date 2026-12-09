import { useEffect, useRef } from "react";
import { cx } from "./kit";

/**
 * The assistant's face: a small hooded weaver with a gold thread scarf and a spool. Drawn from theme
 * tokens so it fits every palette.
 *
 * It moves from one animation loop with continuous state, so switching between resting and talking
 * blends instead of jumping: the breathing phase keeps running and only its speed and depth ease
 * toward the new mood. Its eyes follow the mouse or a finger, it leans toward them, and a click or
 * tap makes it hop and squint. With reduced motion it only looks toward the pointer, without easing.
 */
export function Companion({ talking, className }: { talking?: boolean; className?: string }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const bodyRef = useRef<SVGGElement>(null);
  const lidsRef = useRef<SVGGElement[]>([]);
  const pupilsRef = useRef<SVGGElement[]>([]);
  const haloRef = useRef<SVGCircleElement>(null);
  const talkingRef = useRef(!!talking);
  talkingRef.current = !!talking;
  const pokeRef = useRef<() => void>(() => {});

  useEffect(() => {
    const svg = svgRef.current!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = true;
    let frame = 0;
    let last = performance.now();

    // Continuous state. Springs: value, velocity.
    let phase = Math.random() * Math.PI * 2; // breathing
    let sway = Math.random() * Math.PI * 2; // talking sway
    let mood = talkingRef.current ? 1 : 0; // 0 resting, 1 talking
    const lookX = [0, 0],
      lookY = [0, 0],
      lean = [0, 0];
    const squash = [0, 0],
      hop = [0, 0];
    let squint = 0;
    let nextBlink = last + 1500 + Math.random() * 3000;
    let blinkStart = -1;

    const spring = (s: number[], target: number, k: number, damping: number, dt: number) => {
      const a = -k * (s[0] - target) - damping * s[1];
      s[1] += a * dt;
      s[0] += s[1] * dt;
    };

    const tick = (now: number) => {
      frame = 0;
      const dt = Math.min(0.05, (now - last) / 1000); // a long pause (hidden tab) does not jolt
      last = now;

      // Where the pointer is, relative to the face (in viewBox units: the face sits at 60,57 of 120).
      const r = svg.getBoundingClientRect();
      let tx = 0,
        ty = 0,
        tl = 0;
      if (pointer.active && r.width > 0) {
        const scale = 120 / r.width;
        const dx = (pointer.x - (r.left + r.width / 2)) * scale;
        const dy = (pointer.y - (r.top + (r.height * 57) / 120)) * scale;
        const dist = Math.hypot(dx, dy) || 1;
        const reach = Math.min(1, dist / 60); // close by, the eyes move less
        tx = (dx / dist) * 4.5 * reach;
        ty = (dy / dist) * 3.5 * reach;
        tl = Math.max(-1, Math.min(1, dx / 400)) * 5; // degrees
      }

      if (reduced.matches) {
        for (const el of pupilsRef.current) el.setAttribute("transform", `translate(${tx.toFixed(2)} ${ty.toFixed(2)})`);
        bodyRef.current?.removeAttribute("transform");
        frame = visible ? requestAnimationFrame(tick) : 0;
        return;
      }

      // Mood eases over about half a second, and the phases only ever move forward.
      mood += ((talkingRef.current ? 1 : 0) - mood) * (1 - Math.exp(-dt * 4));
      phase += dt * Math.PI * 2 * (0.22 + 0.5 * mood);
      sway += dt * Math.PI * 2 * 0.8 * mood;

      spring(lookX, tx, 120, 16, dt);
      spring(lookY, ty, 120, 16, dt);
      spring(lean, tl, 40, 9, dt);
      spring(squash, 0, 260, 12, dt);
      spring(hop, 0, 160, 10, dt);
      squint = Math.max(0, squint - dt * 2.2);

      // Blinks, now and then a double one.
      if (blinkStart < 0 && now >= nextBlink) blinkStart = now;
      let lid = 1;
      if (blinkStart >= 0) {
        const p = (now - blinkStart) / 160;
        if (p >= 1) {
          blinkStart = -1;
          nextBlink = now + (Math.random() < 0.2 ? 180 : 2200 + Math.random() * 4000);
        } else lid = 1 - Math.sin(p * Math.PI) * 0.9;
      }
      lid = Math.min(lid, 1 - squint * 0.65);

      const breathe = Math.sin(phase) * (1.2 + 1.6 * mood);
      const rock = Math.sin(sway) * 2.5 * mood;
      const sx = 1 - squash[0] * 0.5 + Math.sin(phase) * 0.012,
        sy = 1 + squash[0] - Math.sin(phase) * 0.012;
      bodyRef.current?.setAttribute(
        "transform",
        `translate(60 113) rotate(${(lean[0] + rock).toFixed(2)}) scale(${sx.toFixed(3)} ${sy.toFixed(3)}) translate(-60 -113) translate(0 ${(hop[0] - breathe).toFixed(2)})`,
      );
      for (const el of pupilsRef.current) el.setAttribute("transform", `translate(${lookX[0].toFixed(2)} ${(lookY[0] - squint * 1.5).toFixed(2)})`);
      for (const el of lidsRef.current) el.setAttribute("transform", `translate(0 57) scale(1 ${lid.toFixed(3)}) translate(0 -57)`);
      haloRef.current?.setAttribute("opacity", (0.35 + mood * (0.3 + 0.25 * Math.sin(phase * 1.3)) + squint * 0.4).toFixed(3));

      frame = visible ? requestAnimationFrame(tick) : 0;
    };

    pokeRef.current = () => {
      squash[1] -= 2.2; // a quick squash, springing back with a little overshoot
      hop[1] -= 90; // and a hop
      squint = 1;
      blinkStart = -1;
    };

    // Only animate while on screen: a long chat has one companion per run of replies.
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    });
    io.observe(svg);
    const unlisten = listenPointer();
    frame = requestAnimationFrame(tick);
    return () => {
      io.disconnect();
      unlisten();
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 120 120"
      aria-hidden
      onPointerDown={() => pokeRef.current()}
      className={cx("companion shrink-0 cursor-pointer touch-manipulation overflow-visible select-none", className)}
    >
      <defs>
        <filter id="companion-soft" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="8" />
        </filter>
      </defs>
      <circle ref={haloRef} className="fill-gold" cx="60" cy="62" r="50" opacity="0.3" filter="url(#companion-soft)" />
      <g ref={bodyRef}>
        {/* Cloak and hood, with the hood's tip folding over. */}
        <path className="fill-indigo" d="M60 12 C79 13 92 33 94 57 C96 81 103 99 108 113 L12 113 C17 99 24 81 26 57 C28 33 41 11 60 12 Z" />
        <path className="fill-indigo" d="M60 12 C70 6 84 8 90 18 C82 15 72 16 66 22 Z" />
        <path className="fill-on-indigo" opacity="0.12" d="M60 12 C47 14 36 30 33 52 C40 34 49 22 60 12 Z" />
        {/* The shadowed face and two gold eyes, which follow the pointer inside it. */}
        <ellipse className="fill-rail" cx="60" cy="57" rx="23" ry="21" />
        {[51, 69].map((ex, i) => (
          <g key={ex} ref={(el) => void (el && (pupilsRef.current[i] = el))}>
            <g ref={(el) => void (el && (lidsRef.current[i] = el))}>
              <ellipse className="fill-gold" cx={ex} cy="57" rx="3.6" ry="5.2" />
            </g>
          </g>
        ))}
        {/* Gold thread scarf, its loose end running to a spool. */}
        <path className="stroke-gold" fill="none" strokeWidth="5" strokeLinecap="round" d="M31 84 C46 91 74 91 89 84" />
        <path className="stroke-gold" fill="none" strokeWidth="2" strokeLinecap="round" d="M86 86 C93 94 92 102 98 106" />
        <g transform="translate(98 106)">
          <rect className="fill-gold" x="-6" y="-3" width="12" height="9" rx="1.5" />
          <rect className="fill-rail" x="-7.5" y="-5" width="15" height="2.5" rx="1" />
          <rect className="fill-rail" x="-7.5" y="5" width="15" height="2.5" rx="1" />
        </g>
        {/* The clasp: Weaver's eye. */}
        <circle className="fill-gold-wash stroke-gold" strokeWidth="2" cx="60" cy="96" r="5" />
        <circle className="fill-gold" cx="60" cy="96" r="1.8" />
      </g>
    </svg>
  );
}

// One shared pointer tracker for every companion on screen. Mouse moves count; a finger counts while
// it touches. After a few quiet seconds (or when the finger lifts) the eyes drift back to the middle.
const pointer = { x: 0, y: 0, active: false };
let listeners = 0;
let idle = 0;
const settle = (ms: number) => {
  clearTimeout(idle);
  idle = window.setTimeout(() => (pointer.active = false), ms);
};
const onMove = (e: PointerEvent) => {
  if (e.pointerType === "touch" && e.type === "pointermove" && !e.buttons && e.pressure === 0) return;
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  pointer.active = true;
  settle(e.pointerType === "touch" ? 1200 : 4000);
};
const onUp = (e: PointerEvent) => e.pointerType === "touch" && settle(800);
const onLeave = () => settle(300);

function listenPointer() {
  if (listeners++ === 0) {
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onMove, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
  }
  return () => {
    if (--listeners === 0) {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onMove);
      window.removeEventListener("pointerup", onUp);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      clearTimeout(idle);
    }
  };
}
