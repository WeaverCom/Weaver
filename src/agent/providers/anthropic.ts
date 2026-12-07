/**
 * Claude adapter. Uses the official SDK from the webview with the user's
 * own key (`dangerouslyAllowBrowser`): the key lives only on this device and
 * requests go straight to api.anthropic.com. There is no Weaver server.
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { SYSTEM_PROMPT } from "../prompt";
import { assistantTools } from "../tools";
import type { AssistantContext, AssistantProvider, AssistantSession, ProviderSettings } from "../types";

const MAX_TOOL_ITERATIONS = 12;

function errorMessage(err: unknown): string {
  if (err instanceof Anthropic.APIUserAbortError) return "Stopped.";
  if (err instanceof Anthropic.AuthenticationError) return "The API key was rejected. Check it in Settings.";
  if (err instanceof Anthropic.PermissionDeniedError) return "This API key cannot use the selected model.";
  if (err instanceof Anthropic.NotFoundError) return "Model not found. Check the model name in Settings.";
  if (err instanceof Anthropic.RateLimitError) return "Rate limited by the provider. Wait a moment and try again.";
  if (err instanceof Anthropic.APIConnectionError) return "Could not reach api.anthropic.com. Check your connection.";
  if (err instanceof Anthropic.APIError) return `Provider error ${err.status ?? ""}: ${err.message}`;
  return err instanceof Error ? err.message : String(err);
}

class AnthropicSession implements AssistantSession {
  private client: Anthropic;
  private messages: Anthropic.Beta.BetaMessageParam[];

  constructor(
    private settings: ProviderSettings,
    private ctx: AssistantContext,
    saved?: unknown,
    fetchImpl?: typeof fetch,
  ) {
    this.client = new Anthropic({ apiKey: settings.apiKey, dangerouslyAllowBrowser: true, ...(fetchImpl ? { fetch: fetchImpl } : {}) });
    this.messages = Array.isArray(saved) ? (saved as Anthropic.Beta.BetaMessageParam[]) : [];
  }

  history(): unknown {
    return this.messages;
  }

  async ask(text: string, onEvent?: Parameters<AssistantSession["ask"]>[1], signal?: AbortSignal): Promise<string> {
    // The Zod tool runner validates each (eagerly streamed) tool input before running it.
    const tools = assistantTools.map((t) =>
      betaZodTool({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
        eager_input_streaming: true,
        run: (input) => t.run(input as never, this.ctx),
      }),
    );

    const runner = this.client.beta.messages.toolRunner(
      {
        model: this.settings.model,
        max_tokens: 64000,
        max_iterations: MAX_TOOL_ITERATIONS,
        output_config: { effort: "medium" },
        cache_control: { type: "ephemeral" },
        // Server-side refusal fallback: on a policy decline the API re-runs the turn on a fallback model.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: SYSTEM_PROMPT,
        tools,
        messages: [...this.messages, { role: "user", content: text }],
        stream: true,
      },
      { signal },
    );

    let last: Anthropic.Beta.BetaMessage | undefined;
    try {
      for await (const stream of runner) {
        stream.on("text", (delta) => onEvent?.({ type: "delta", text: delta }));
        last = await stream.finalMessage();
        for (const block of last.content) if (block.type === "tool_use") onEvent?.({ type: "tool", name: block.name });
        onEvent?.({ type: "turn-end" });
      }
    } catch (err) {
      throw new Error(errorMessage(err));
    }
    if (!last) throw new Error("No response from the model.");

    // Keep the full native history (tool calls included) for the next turn and for saving.
    const messages = [...runner.params.messages];
    if (messages.at(-1)?.role !== "assistant") messages.push({ role: "assistant", content: last.content });
    this.messages = messages;

    if (last.stop_reason === "refusal") return "The model declined to answer this request.";
    const reply = last.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (last.stop_reason === "max_tokens") return `${reply}\n\n(The answer was cut off. Ask me to continue.)`;
    return reply || "(no text reply)";
  }
}

export const anthropicProvider: AssistantProvider = {
  id: "anthropic",
  label: "Anthropic (Claude)",
  defaultModel: "claude-opus-5-5",
  keyHint: "Create a key at console.anthropic.com.",
  supportsBaseURL: false,
  createSession: (settings, ctx, saved, fetchImpl) => new AnthropicSession(settings, ctx, saved, fetchImpl),
  async listModels({ apiKey }, fetchImpl) {
    const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, ...(fetchImpl ? { fetch: fetchImpl } : {}) });
    const ids: string[] = [];
    try {
      for await (const m of client.models.list()) ids.push(m.id);
    } catch (err) {
      throw new Error(errorMessage(err));
    }
    return ids;
  },
};
