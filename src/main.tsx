import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { getLocale, loadLocale } from "./i18n";
import { ProtectionGate } from "./ui/Protection";
import "./ui/theme";
import { isTauri } from "@tauri-apps/api/core";

// The website build registers its offline cache (sw.js exists only in that build; see vite.config.ts).
if (import.meta.env.PROD && !isTauri() && location.protocol === "https:" && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    fetch("sw.js", { method: "HEAD" })
      .then((r) => (r.ok ? navigator.serviceWorker.register("sw.js") : undefined))
      .catch(() => undefined);
  });
}

const start = () =>
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      {/* Nothing reads stored data before the gate opens: when Weaver is protected, that's after the password. */}
      <ProtectionGate>
        <App />
      </ProtectionGate>
    </React.StrictMode>,
  );

// If the language can't be fetched, Weaver opens in English rather than not at all.
void loadLocale(getLocale())
  .catch((e) => console.error("Language not loaded", e))
  .then(start);
