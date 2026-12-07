/**
 * Provider registry. To add another provider (OpenAI, Gemini, a local
 * OpenAI-compatible server...), write an adapter in its own file that
 * implements AssistantProvider using that provider's official SDK, reuse
 * `assistantTools` and `SYSTEM_PROMPT`, and register it here.
 */
import type { AssistantProvider, ProviderSettings } from "../types";
import { anthropicProvider } from "./anthropic";
import { openaiProvider } from "./openai";
import { geminiProvider } from "./gemini";

export const providers: Record<ProviderSettings["provider"], AssistantProvider> = {
  anthropic: anthropicProvider,
  openai: openaiProvider,
  gemini: geminiProvider,
};
