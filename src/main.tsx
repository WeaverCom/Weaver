import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { getLocale, loadLocale } from "./i18n";
import { listenForInstall } from "./platform/install";
import { startWebsiteUpdates } from "./platform/websiteUpdates";
import { ProtectionGate } from "./ui/Protection";
import "./ui/theme";

startWebsiteUpdates();
listenForInstall();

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
