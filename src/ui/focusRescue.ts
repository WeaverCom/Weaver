/**
 * Keeps keyboard and screen-reader users from getting lost. When the focused control disappears (a dialog
 * closes and the page it was opened from is replaced, a list item is removed, a view switches) or turns
 * disabled (a button that needs an amount, once the amount is used up), the browser drops focus to the page
 * itself: the next Tab starts again from the top and a screen reader announces nothing. Here, focus goes
 * instead to the nearest control before a disabled one, or to the main heading of what is now on screen.
 */
const FOCUSABLE = "a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex='-1']), [contenteditable='true']";

/** The closest enabled, visible control before `el` in the page. */
function previousFocusable(doc: Document, el: Element): HTMLElement | undefined {
  const all = [...doc.querySelectorAll<HTMLElement>(FOCUSABLE)];
  const at = all.indexOf(el as HTMLElement);
  for (let i = at - 1; i >= 0; i--) {
    const c = all[i];
    // Focus alone opens a tab, so only the open one will do.
    if (!c.matches(":disabled, [role=tab]:not([aria-selected=true])") && c.getClientRects().length > 0) return c;
  }
  return undefined;
}

export function installFocusRescue(doc: Document = document): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last: Element | null = null;
  const onFocusIn = (e: FocusEvent) => {
    last = e.target instanceof Element ? e.target : null;
  };
  const onFocusOut = (e: FocusEvent) => {
    // Focus moved somewhere: nothing to do.
    if (!e.relatedTarget) rescue(e.target);
  };
  // Safari and Firefox say nothing when the focused control is taken off the page: seen from what's missing.
  const removed = new MutationObserver(() => {
    if (!last || last.isConnected) return;
    const gone = last;
    last = null;
    rescue(gone);
  });
  const rescue = (gone: EventTarget | null) => {
    clearTimeout(timer);
    // Let the view finish changing (and a closing dialog try to give focus back) before deciding.
    timer = setTimeout(() => {
      if (doc.activeElement && doc.activeElement !== doc.body) return;
      if (!(gone instanceof Element)) return;
      if (gone.isConnected) {
        // Still there and usable: the person clicked somewhere empty, or switched windows. Leave it.
        if (!gone.matches(":disabled")) return;
        previousFocusable(doc, gone)?.focus();
        return;
      }
      const main = doc.querySelector("main");
      const target = main?.querySelector<HTMLElement>("h1, h2") ?? main;
      if (!target) return;
      if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: true });
    }, 50);
  };
  doc.addEventListener("focusin", onFocusIn, true);
  doc.addEventListener("focusout", onFocusOut, true);
  removed.observe(doc.body, { childList: true, subtree: true });
  return () => {
    clearTimeout(timer);
    removed.disconnect();
    doc.removeEventListener("focusin", onFocusIn, true);
    doc.removeEventListener("focusout", onFocusOut, true);
  };
}
