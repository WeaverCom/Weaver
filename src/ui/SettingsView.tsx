import { licensesText } from "../platform/licenses";
import { versionLabel } from "../platform/updates";
import { useState, type ReactNode } from "react";
import { PhoneMenu } from "./PhoneMenu";
import { providers } from "../agent/providers";
import type { ProviderSettings } from "../agent/types";
import { db } from "../storage/db";
import { Button, cx, Field, inputClass, Note, SelectBox, Tabs } from "./kit";
import { AppearanceSettings } from "./AppearanceSettings";
import { DecorationSettings } from "./DecorationSettings";
import { IdentitySettings, SyncSettings } from "./sync";
import { LanguageSettings } from "./LanguageSettings";
import { BackupSettings } from "./BackupSettings";
import { ProtectionSettings } from "./Protection";
import { NotificationSettings } from "./notifications";
import { UpdateSettings } from "./updates";
import { ContentTranslation } from "./ContentTranslation";
import type { StoredPack } from "../storage/db";
import { t } from "@/i18n";
import { PageTitle } from "./Embroidery";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

interface Props {
  settings: ProviderSettings | undefined;
  onChange: (s: ProviderSettings) => void;
  /** Installed packs, for translating their content. */
  packs: StoredPack[];
  /** The section to open on (e.g. Backup, from the website's data notice). */
  start?: SettingsSection;
}

const PRIVACY_URL = "https://github.com/WeaverCom/Weaver/blob/main/PRIVACY.md";
const NOTICES_URL = "https://github.com/WeaverCom/Weaver/blob/main/THIRD_PARTY_NOTICES.md";
const DONATE_URL = "https://ko-fi.com/superbgpr";

export type SettingsSection = "appearance" | "decoration" | "reading" | "notifications" | "language" | "assistant" | "privacy" | "sync" | "backup" | "updates" | "about";

export function SettingsView({ settings, onChange, packs, start }: Props) {
  const [notices, setNotices] = useState<string>();
  const [section, setSection] = useState<SettingsSection>(start ?? "appearance");
  const [providerId, setProviderId] = useState<ProviderSettings["provider"]>(settings?.provider ?? "anthropic");
  const provider = providers[providerId];
  const sameProvider = settings?.provider === providerId;
  const [apiKey, setApiKey] = useState(sameProvider ? (settings?.apiKey ?? "") : "");
  const [model, setModel] = useState(sameProvider ? (settings?.model ?? provider.defaultModel) : provider.defaultModel);
  const [baseURL, setBaseURL] = useState(sameProvider ? (settings?.baseURL ?? "") : "");
  const [saved, setSaved] = useState<"keychain" | "app-storage" | "none" | null>(null);
  const [models, setModels] = useState<string[] | null>(null);
  const [modelsBusy, setModelsBusy] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);

  async function loadModels() {
    setModelsBusy(true);
    setModelsError(null);
    try {
      const ids = await provider.listModels({ apiKey: apiKey.trim(), ...(provider.supportsBaseURL && baseURL.trim() ? { baseURL: baseURL.trim() } : {}) });
      setModels(ids);
      if (!ids.length) setModelsError(t("The provider returned no models for this key."));
    } catch (e) {
      setModels(null);
      setModelsError(e instanceof Error ? e.message : String(e));
    } finally {
      setModelsBusy(false);
    }
  }
  const urlOk = !baseURL.trim() || /^https?:\/\//.test(baseURL.trim());

  function pick(id: ProviderSettings["provider"]) {
    setProviderId(id);
    const keep = settings?.provider === id;
    setApiKey(keep ? (settings?.apiKey ?? "") : "");
    setModel(keep ? (settings?.model ?? providers[id].defaultModel) : providers[id].defaultModel);
    setBaseURL(keep ? (settings?.baseURL ?? "") : "");
    setSaved(null);
    setModels(null);
    setModelsError(null);
  }

  async function save() {
    const next: ProviderSettings = {
      provider: providerId,
      apiKey: apiKey.trim(),
      model: model.trim() || provider.defaultModel,
      ...(provider.supportsBaseURL && baseURL.trim() ? { baseURL: baseURL.trim() } : {}),
    };
    setSaved(await db.saveAssistantSettings(next));
    onChange(next);
  }

  const assistantSection = (
    <section className="flex flex-col gap-4 stitched rounded-xl border border-line bg-surface p-5 shadow-xs">
      <div>
        <h3 className="font-serif text-xl font-bold">{t("Assistant")}</h3>
        <p className="mt-1 text-ink-soft">
          {t("Optional. Explains rules and suggests choices, using your own API key, billed to you. The key stays on this device. Leave it empty to turn the assistant off.")}
        </p>
      </div>
      <p className="text-sm text-ink-soft">
        {t(
          "Replies come from the AI model you choose. They can be wrong or unsuitable, and Weaver doesn't filter them: your provider's terms and usage policies apply, and you're responsible for how you use your key.",
        )}
      </p>
      <Note tone="warn">{t("Costs add up fast: each message can make several requests and resends the chat. Set a spending limit with your provider.")}</Note>
      <Field label={t("Provider")} hint={t("Claude, Gemini, or any OpenAI-compatible server.")}>
        <SelectBox value={providerId} onValueChange={(v) => pick(v as ProviderSettings["provider"])} options={Object.values(providers).map((p) => ({ value: p.id, label: p.label }))} />
      </Field>
      {provider.supportsBaseURL && (
        <Field label={t("Server address")} hint={urlOk ? t("Leave empty to use OpenAI itself.") : <span className="text-madder">{t("The address must start with http:// or https://")}</span>}>
          <input
            className={inputClass}
            placeholder="https://openrouter.ai/api/v1 or http://localhost:1234/v1"
            value={baseURL}
            onChange={(e) => {
              setBaseURL(e.target.value);
              setSaved(null);
            }}
          />
        </Field>
      )}
      <Field label={t("API key")} hint={provider.keyHint}>
        <input
          className={inputClass}
          type="password"
          autoComplete="off"
          value={apiKey}
          onChange={(e) => {
            setApiKey(e.target.value);
            setSaved(null);
          }}
        />
      </Field>
      <Field label={t("Model")} hint={t('The model name from your provider. Use "Load models" to see the ones your key can use.')}>
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <input
              className={inputClass}
              placeholder={provider.defaultModel || t("model name from your provider")}
              value={model}
              onChange={(e) => {
                setModel(e.target.value);
                setSaved(null);
              }}
            />
            <Button onClick={loadModels} disabled={!apiKey.trim() || !urlOk || modelsBusy}>
              {modelsBusy ? t("Loading…") : t("Load models")}
            </Button>
          </div>
          {models && models.length > 0 && (
            <SelectBox
              value={models.includes(model) ? model : ""}
              placeholder={t("Pick a model")}
              onValueChange={(v) => {
                setModel(v);
                setSaved(null);
              }}
              options={models.map((id) => ({ value: id, label: id }))}
            />
          )}
          {modelsError && <Note tone="error">{modelsError}</Note>}
        </div>
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" onClick={save} disabled={!urlOk || (!!apiKey.trim() && !(model.trim() || provider.defaultModel))}>
          {t("Save assistant settings")}
        </Button>
      </div>
      {saved === "keychain" && <Note tone="ok">{t("Saved. Your key is in your system keychain.")}</Note>}
      {saved === "app-storage" && <Note tone="warn">{t("Saved in Weaver's storage (no system keychain found).")}</Note>}
      {saved === "none" && <Note tone="ok">{t("Saved. The assistant is off.")}</Note>}
    </section>
  );
  const aboutSection = (
    <section className="flex flex-col gap-3 stitched rounded-xl border border-line bg-surface p-5 shadow-xs">
      <h3 className="font-serif text-xl font-bold">{t("About and legal")}</h3>
      <p className="text-sm">
        {t("Weaver version {version}", { version: versionLabel() })} ·{" "}
        <a
          className="text-indigo underline"
          href="https://github.com/WeaverCom/Weaver"
          target="_blank"
          rel="noreferrer"
          onClick={(e) => {
            e.preventDefault();
            window.open("https://github.com/WeaverCom/Weaver", "_blank", "noopener");
          }}
        >
          github.com/WeaverCom/Weaver
        </a>{" "}
        ·{" "}
        <a
          className="text-indigo underline"
          href={PRIVACY_URL}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => {
            e.preventDefault();
            window.open(PRIVACY_URL, "_blank", "noopener");
          }}
        >
          {t("Privacy policy")}
        </a>{" "}
        ·{" "}
        <a
          className="text-indigo underline"
          href={NOTICES_URL}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => {
            e.preventDefault();
            // The copy that came with the app, so it can be read offline; the repository's if there is none.
            void licensesText().then((text) => (text ? setNotices(text) : window.open(NOTICES_URL, "_blank", "noopener")));
          }}
        >
          {t("Third-party notices")}
        </a>{" "}
        ·{" "}
        <a
          className="text-indigo underline"
          href={DONATE_URL}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => {
            e.preventDefault();
            window.open(DONATE_URL, "_blank", "noopener");
          }}
        >
          {t("Buy me a Dice Set")}
        </a>
      </p>
      <p className="max-w-[72ch] text-sm">
        {t("Weaver is an independent, open-source project. It is not affiliated with, endorsed or sponsored by Wizards of the Coast, D&D Beyond or any publisher of the games it can be used with.")}
      </p>
      <p className="max-w-[72ch] text-sm text-ink-soft">
        {t(
          "Weaver is free software under the GNU AGPL-3.0: you may use, change and share it, and its full source code is at the link above. It collects nothing and has no server; the assistant and shared campaign storage only talk to the services you set up yourself, with your own keys.",
        )}
      </p>
      <Note tone="warn" title={t("Made with AI help")}>
        <p className="max-w-[72ch] text-sm">
          {t(
            "Much of Weaver was written with the help of AI coding tools and then reviewed. It can contain mistakes, including in how rules are applied: if a number looks wrong, trust the rulebook and report it. Nothing is sent to an AI unless you turn on the assistant or AI translation with your own key; then the character, its story and your messages go to the provider you chose.",
          )}
        </p>
      </Note>
      {packs
        .filter((p) => p.pack.manifest.attribution && !p.private)
        .map((p) => (
          <p key={p.pack.manifest.id} className="max-w-[72ch] text-xs text-ink-soft">
            {p.pack.manifest.attribution}
          </p>
        ))}
      <p className="max-w-[72ch] text-sm text-ink-soft">
        {t("You're responsible for the content of the packs you create, import or share. To report content or ask for something to be removed, see SECURITY.md in the project repository.")}
      </p>
      <Dialog open={!!notices} onOpenChange={() => setNotices(undefined)}>
        <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-3xl" aria-describedby={undefined}>
          <DialogTitle className="font-serif text-2xl">{t("Third-party notices")}</DialogTitle>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls must be reachable by keyboard */}
          <pre tabIndex={0} role="region" aria-label={t("Third-party notices")} lang="en" className="min-h-0 overflow-y-auto font-mono text-xs break-words whitespace-pre-wrap">
            {notices}
          </pre>
        </DialogContent>
      </Dialog>
    </section>
  );
  // One section at a time, picked from a list (a row of tabs on phones), so the page never runs long.
  const sections: [SettingsSection, string, ReactNode][] = [
    ["appearance", t("Appearance"), <AppearanceSettings key="a" />],
    ["decoration", t("Decoration"), <DecorationSettings key="d" />],
    ["reading", t("Reading comfort"), <AppearanceSettings key="r" part="reading" />],
    ["notifications", t("Notifications"), <NotificationSettings key="n" />],
    ["language", t("Language"), [<LanguageSettings key="l" />, <ContentTranslation key="c" packs={packs} assistant={settings} />]],
    ["assistant", t("Assistant"), assistantSection],
    ["privacy", t("Password"), <ProtectionSettings key="p" />],
    ["sync", t("Sync between devices"), [<SyncSettings key="s" />, <IdentitySettings key="i" />]],
    ["backup", t("Backup"), <BackupSettings key="b" />],
    ["updates", t("Updates"), <UpdateSettings key="u" />],
    ["about", t("About and legal"), aboutSection],
  ];
  const shown = sections.find(([id]) => id === section) ?? sections[0];

  return (
    <div className="flex w-full flex-col gap-5 md:h-full md:min-h-0">
      <header className="selvedge">
        <PageTitle emblem="spool">{t("Settings")}</PageTitle>
      </header>
      {/* Below the title, only this part scrolls; the page itself stays put. */}
      <div className="relative flex flex-col gap-5 md:-mx-1 md:min-h-0 md:flex-1 md:overflow-y-auto md:px-1 md:pb-4">
        {/* Phones: one button; tablets: a row of tabs; computers: the list on the left. */}
        <PhoneMenu className="md:hidden" label={t("Settings")} all={t("All settings")} value={shown[0]} onPick={setSection} places={sections.map(([id, label]) => ({ id, label }))} />
        <div className="max-md:hidden lg:hidden">
          <Tabs label={t("Settings")} value={shown[0]} onChange={setSection} options={sections.map(([id, label]) => [id, label])} />
        </div>
        <div className="grid items-start gap-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
          <nav aria-label={t("Settings")} className="hidden flex-col gap-1 lg:sticky lg:top-4 lg:flex">
            {sections.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-current={id === shown[0] ? "page" : undefined}
                onClick={() => setSection(id)}
                className={cx(
                  "rounded-lg border-l-[3px] px-3 py-2 text-left font-medium transition-colors",
                  id === shown[0] ? "border-gold-fill bg-indigo-wash text-indigo" : "border-transparent hover:bg-sunken/70",
                )}
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="flex min-w-0 flex-col gap-6">{shown[2]}</div>
        </div>
      </div>
    </div>
  );
}
