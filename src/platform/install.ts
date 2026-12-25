/**
 * Installing the website as an app (it then opens on its own, works offline and its data is safer from the
 * browser's clean-ups). Chromium browsers hand over a prompt to show; elsewhere the person uses the browser's menu.
 */
import { isTauri } from "@tauri-apps/api/core";
import { useSyncExternalStore } from "react";

interface InstallPrompt extends Event {
  prompt: () => Promise<unknown>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** How this browser can install Weaver: with a prompt, from Safari's share menu, from the browser's menu, or not. */
export type InstallWay = "prompt" | "ios" | "menu" | "none";

const touch = () => window.matchMedia("(pointer: coarse)").matches;
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const standalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

let prompt: InstallPrompt | null = null;
let installed = false;
const listeners = new Set<() => void>();
const changed = () => {
  for (const l of listeners) l();
};

function way(): InstallWay {
  // Only the website build has a manifest to install from.
  if (isTauri() || installed || standalone() || !document.querySelector('link[rel="manifest"]')) return "none";
  if (prompt) return "prompt";
  if (!touch()) return "none";
  return isIos() ? "ios" : "menu";
}

/** Called at startup: the browser offers its prompt once, possibly before the app is on screen. */
export function listenForInstall() {
  window.addEventListener("beforeinstallprompt", (e) => {
    // On phones Weaver says it itself, with why; elsewhere the browser's own button stays.
    if (touch()) e.preventDefault();
    prompt = e as InstallPrompt;
    changed();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    prompt = null;
    changed();
  });
}

export function useInstallWay(): InstallWay {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, way);
}

/** Phones and tablets are where it's recommended; computers have the desktop app. */
export const recommendInstall = touch;

export async function install() {
  const p = prompt;
  if (!p) return;
  await p.prompt();
  await p.userChoice;
  prompt = null; // a prompt works once
  changed();
}
