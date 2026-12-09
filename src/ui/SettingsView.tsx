import { useState } from "react";
import { providers } from "../agent/providers";
import type { ProviderSettings } from "../agent/types";
import { db } from "../storage/db";
import { Button, Field, inputClass, Note, SelectBox } from "./kit";
import { AppearanceSettings } from "./AppearanceSettings";
import { IdentitySettings, SyncSettings } from "./sync";
import { LanguageSettings } from "./LanguageSettings";
import { BackupSettings } from "./BackupSettings";
import { ContentTranslation } from "./ContentTranslation";
import type { StoredPack } from "../storage/db";
import { t } from "@/i18n";

interface Props {
  settings: ProviderSettings | undefined;
  onChange: (s: ProviderSettings) => void;
  /** Installed packs, for translating their content. */
  packs: StoredPack[];
}

export function SettingsView({ settings, onChange, packs }: Props) {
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

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <header>
        <h2 className="font-serif text-3xl font-bold">{t("Settings")}</h2>
      </header>
      <AppearanceSettings />
      <LanguageSettings />
      <SyncSettings />
      <IdentitySettings />
      <BackupSettings />
      <ContentTranslation packs={packs} assistant={settings} />
      <section className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 shadow-xs">
        <div>
          <h3 className="font-serif text-xl font-bold">{t("Assistant")}</h3>
          <p className="mt-1 text-ink-soft">
            {t(
              "The assistant explains rules and recommends choices for your characters. It's optional. You use your own API key: Weaver has no shared key and no server. The key stays on this device, requests go straight from this app to the provider, and usage is billed to your account. Leave the key empty to turn the assistant off.",
            )}
          </p>
        </div>
        <p className="text-sm text-ink-soft">
          {t(
            "Replies come from the AI model you choose. They can be wrong or unsuitable, and Weaver doesn't filter them: your provider's terms and usage policies apply, and you're responsible for how you use your key.",
          )}
        </p>
        <Note tone="warn">
          {t(
            "Watch your AI costs. Every message can make several requests to the provider (one per lookup), and long conversations resend the whole chat each time, so costs add up quickly. Set a spending limit in your provider's dashboard, clear old chats, and prefer cheaper or free-tier models when you can.",
          )}
        </Note>
        <Field label={t("Provider")} hint={t("Claude, Gemini, or any server that speaks the OpenAI format (OpenRouter, a local model, and so on).")}>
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
        {saved === "app-storage" && <Note tone="warn">{t("Saved. No system keychain was available, so the key is in Weaver's own storage on this device.")}</Note>}
        {saved === "none" && <Note tone="ok">{t("Saved. The assistant is off.")}</Note>}
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5 shadow-xs">
        <h3 className="font-serif text-xl font-bold">{t("About and legal")}</h3>
        <p className="text-sm">
          {t("Weaver version {version}", { version: __APP_VERSION__ })} ·{" "}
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
      </section>
    </div>
  );
}
