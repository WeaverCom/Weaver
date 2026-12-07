/**
 * Provider registry. To add another provider (a local OpenAI-compatible server, another API…), write an adapter in
 * its own file that implements AssistantProvider using that provider's official SDK, reuse `assistantTools` and
 * `SYSTEM_PROMPT`, add its details to PROVIDER_META and a loader below.
 *
 * The SDKs are large and most people never turn the assistant on, so each adapter (with its SDK) is loaded only
 * when it's first used: listing models in Settings, or the first message to the assistant.
 */
import type { AssistantContext, AssistantProvider, AssistantSession, ProviderSettings } from "../types";
import { PROVIDER_META } from "./meta";

const loaders: Record<ProviderSettings["provider"], () => Promise<AssistantProvider>> = {
  anthropic: () => import("./anthropic").then((m) => m.anthropicProvider),
  openai: () => import("./openai").then((m) => m.openaiProvider),
  gemini: () => import("./gemini").then((m) => m.geminiProvider),
};

/** A session that loads its provider on the first message; until then its history is what it was given. */
class LazySession implements AssistantSession {
  private real?: AssistantSession;
  private loading?: Promise<AssistantSession>;
  constructor(
    private id: ProviderSettings["provider"],
    private args: [ProviderSettings, AssistantContext, unknown, (typeof fetch)?],
  ) {}
  private load() {
    this.loading ??= loaders[this.id]().then((p) => (this.real = p.createSession(...this.args)));
    return this.loading;
  }
  async ask(...a: Parameters<AssistantSession["ask"]>) {
    return (await this.load()).ask(...a);
  }
  history() {
    return this.real ? this.real.history() : this.args[2];
  }
}

const lazy = (id: ProviderSettings["provider"]): AssistantProvider => ({
  ...PROVIDER_META[id],
  createSession: (settings, ctx, saved, fetchImpl) => new LazySession(id, [settings, ctx, saved, fetchImpl]),
  listModels: async (settings, fetchImpl) => (await loaders[id]()).listModels(settings, fetchImpl),
});

export const providers: Record<ProviderSettings["provider"], AssistantProvider> = {
  anthropic: lazy("anthropic"),
  openai: lazy("openai"),
  gemini: lazy("gemini"),
};
