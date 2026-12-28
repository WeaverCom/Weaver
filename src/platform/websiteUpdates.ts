/**
 * The website's updates. Every launch loads the newest version (sw.js, see vite.config.ts), but a page that stays
 * open doesn't, and phones bring an installed Weaver back from the background without loading it again. So Weaver
 * looks for a new version when it comes back to the front or online, and every hour while open, and then offers to reload.
 * It never reloads by itself.
 */
import { isTauri } from "@tauri-apps/api/core";
import { useSyncExternalStore } from "react";
import { noteWebsiteCheck } from "./updates";

/** Coming back to the front checks at most this often. */
const CHECK_EVERY_MS = 10 * 60 * 1000;

/** A new version that didn't arrive whole is fetched again after this long, then twice as long, and so on. */
const RETRY_AFTER_MS = 2000;
const RETRIES = 5;

let ready = false;
const listeners = new Set<() => void>();

/** Whether a newer version is on the site than the one this page runs. */
export function useWebsiteUpdate(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => ready,
  );
}

export const reloadToUpdate = () => location.reload();

const isFont = (url: URL) => url.origin === location.origin && url.pathname.endsWith(".woff2");

/** Fonts that arrive later, as in Safari, which says they're all ready before it asks for the last ones. */
function keepLaterFonts() {
  new PerformanceObserver((list) => {
    const fonts = list
      .getEntries()
      .map((r) => new URL(r.name))
      .filter(isFont)
      .map((url) => url.pathname);
    if (fonts.length) navigator.serviceWorker.controller?.postMessage({ type: "weaver-fonts", fonts });
  }).observe({ type: "resource", buffered: true });
}

/** Asks an offline worker whether this page is of its build. If so, it also takes over, keeps the page's fonts and clears what older builds left. */
async function isWorkersBuild(worker: ServiceWorker): Promise<boolean> {
  await document.fonts.ready;
  const fonts = performance
    .getEntriesByType("resource")
    .map((r) => new URL(r.name))
    .filter(isFont)
    .map((url) => url.pathname);
  const files = [...document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>('script[src], link[rel="stylesheet"]')]
    .map((el) => new URL("src" in el ? el.src : el.href))
    .filter((url) => url.origin === location.origin)
    .map((url) => url.pathname);
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (e) => {
      port1.close();
      resolve(e.data === true);
    };
    worker.postMessage({ type: "weaver-build", files, fonts }, [port2]);
  });
}

async function register() {
  const container = navigator.serviceWorker;
  // A new worker is here: a new version is out, unless this page was already loaded from it.
  const offer = async (worker: ServiceWorker) => {
    ready = !(await isWorkersBuild(worker));
    for (const l of listeners) l();
  };
  if (container.controller) keepLaterFonts();
  else container.addEventListener("controllerchange", keepLaterFonts, { once: true });
  container.addEventListener("controllerchange", () => {
    if (container.controller) void offer(container.controller);
  });
  // sw.js exists only in the website build. Opened without internet, the worker from last time is used.
  const found = await fetch("sw.js", { method: "HEAD", cache: "no-store" }).catch(() => null);
  if (found && !found.ok) return;
  const registration = found ? await container.register("sw.js") : await container.getRegistration();
  if (!registration) return;
  noteWebsiteCheck(!!found);

  let last = Date.now();
  const check = () => {
    last = Date.now();
    registration.update().then(
      () => noteWebsiteCheck(true),
      () => noteWebsiteCheck(false),
    );
  };
  const checkIfDue = () => {
    if (document.visibilityState === "visible" && Date.now() - last >= CHECK_EVERY_MS) check();
  };
  document.addEventListener("visibilitychange", checkIfDue);
  setInterval(checkIfDue, 60 * 60 * 1000);
  window.addEventListener("online", check);
  let retries = 0;
  registration.addEventListener("updatefound", () => {
    const worker = registration.installing;
    worker?.addEventListener("statechange", function changed() {
      worker.removeEventListener("statechange", changed);
      if (worker.state !== "redundant") {
        retries = 0;
        // Everything is downloaded. It waits until a page of its build is loaded (see the worker in vite.config.ts).
        void offer(worker);
      } else if (retries < RETRIES) {
        // One file that doesn't arrive and the browser drops the whole new version, without a word: look again soon.
        setTimeout(check, RETRY_AFTER_MS * 2 ** retries++);
      }
    });
  });
  // Reloaded into a new version: its worker is still waiting for this.
  if (registration.waiting) void isWorkersBuild(registration.waiting);
  // Opened after an update: lets the worker clear the older build's files. The answer doesn't matter here,
  // because a page can also be newer than the worker for a moment.
  if (container.controller) void isWorkersBuild(container.controller);
}

export function startWebsiteUpdates() {
  if (!import.meta.env.PROD || isTauri() || !window.isSecureContext || !location.protocol.startsWith("http") || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => void register().catch(() => undefined));
}
