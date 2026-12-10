/** What Settings shows for each provider, without loading any SDK. */
import type { AssistantProvider, ProviderSettings } from "../types";

type Meta = Pick<AssistantProvider, "id" | "label" | "defaultModel" | "keyHint" | "supportsBaseURL">;

export const PROVIDER_META: Record<ProviderSettings["provider"], Meta> = {
  anthropic: { id: "anthropic", label: "Anthropic (Claude)", defaultModel: "claude-opus-5-5", keyHint: "Create a key at console.anthropic.com.", supportsBaseURL: false },
  openai: {
    id: "openai",
    label: "OpenAI-compatible (OpenAI, OpenRouter, local servers)",
    defaultModel: "",
    keyHint: "Your key for the server below. For a local server, any non-empty value usually works.",
    supportsBaseURL: true,
  },
  gemini: { id: "gemini", label: "Google (Gemini)", defaultModel: "", keyHint: "Create a key at aistudio.google.com. Free keys work with Flash models.", supportsBaseURL: false },
};
