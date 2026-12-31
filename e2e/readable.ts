/**
 * Weaver's standard for text one can read at a glance, measured on the screen as it is drawn. Every screen the phone
 * tests open goes through it (docs/READING.md says how to meet it).
 */
import type { Page } from "@playwright/test";

const LIMITS = {
  /** The smallest text, in CSS pixels. */
  smallest: 12,
  /** A paragraph of Weaver's own words has no more letters than this: six or seven lines on a phone. Translations run longer. */
  paragraph: 300,
  /** Text over several lines has at least this many letters to a line, about two words... */
  narrow: 9,
  /** ...once it's this many lines long. */
  squeezed: 4,
  /** And no more than this many: past it, the eye loses the next line. */
  wide: 105,
  /** Frames around the same text. */
  frames: 2,
};

/** What is hard to read on the screen now, in words. */
export const hardToRead = (page: Page): Promise<string[]> =>
  page.evaluate((limits) => {
    const out = new Set<string>();
    const INLINE = /^(inline|contents)$/;
    const texts = new Map<HTMLElement, string>();
    const walk = document.createTreeWalker(document.querySelector("[role=dialog], [role=alertdialog]") ?? document.querySelector("main") ?? document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const text = walk.currentNode.textContent?.trim();
      let e = walk.currentNode.parentElement;
      if (!text || !e?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      // Drawings, screen readers' words, and what one types.
      if (e.closest("svg, canvas, .sr-only, [aria-hidden=true], textarea, input, select, [contenteditable=true], .print-frame")) continue;
      const size = Number.parseFloat(getComputedStyle(e).fontSize);
      if (size < limits.smallest - 0.1) out.add(`tiny (${size.toFixed(1)}px): "${text.slice(0, 50)}"`);
      while (e.parentElement && INLINE.test(getComputedStyle(e).display)) e = e.parentElement;
      texts.set(e, `${texts.get(e) ?? ""} ${text}`.trim());
    }
    for (const [e, text] of texts) {
      const range = document.createRange();
      range.selectNodeContents(e);
      const tops = new Set([...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1).map((r) => Math.round(r.bottom / 6)));
      const style = getComputedStyle(e);
      // Only for screen readers at this size, or cut short with a way to the rest.
      if (e.getBoundingClientRect().width < 3) continue;
      const cut = style.webkitLineClamp !== "none" || !!e.closest("[class*=line-clamp]");
      const height = e.getBoundingClientRect().height - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom);
      const lineHeight = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.4;
      const lines = Math.min(tops.size, Math.round(height / lineHeight));
      const said = `"${text.slice(0, 60)}"`;
      // Texts from a rule book, a world or a person are as long as their writer made them.
      if (lines > 1 && !e.closest("[data-written]"))
        for (const paragraph of (e.textContent ?? "").split("\n\n")) if (paragraph.length > limits.paragraph) out.add(`long (${paragraph.length} letters in one paragraph): ${said}`);
      if (lines > 1 && !cut && text.length / lines > limits.wide) out.add(`wide (${Math.round(text.length / lines)} letters a line): ${said}`);
      if (lines >= limits.squeezed && text.length / lines < limits.narrow) out.add(`squeezed (${Math.round(text.length / lines)} letters a line, ${lines} lines): ${said}`);
      if (lines >= 3) {
        let frames = 0;
        for (let p: HTMLElement | null = e; p && p.tagName !== "MAIN" && p.getAttribute("role") !== "dialog"; p = p.parentElement) {
          const s = getComputedStyle(p);
          if (Number.parseFloat(s.borderLeftWidth) > 0 && Number.parseFloat(s.borderRightWidth) > 0 && s.borderLeftStyle !== "none" && !/, 0\)$|transparent/.test(s.borderLeftColor)) frames++;
        }
        if (frames > limits.frames) out.add(`${frames} frames: ${said}`);
      }
    }
    return [...out];
  }, LIMITS);
