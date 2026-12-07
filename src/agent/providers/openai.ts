/**
 * OpenAI-compatible adapter (OpenAI, OpenRouter, LM Studio, vLLM, Ollama's OpenAI API...).
 * Uses OpenAI's official SDK from the webview with the user's own key and optional base URL.
 * Same shared read-only tools and system prompt as every other adapter.
 */
import OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { z } from "zod";
import { SYSTEM_PROMPT } from "../prompt";
import { assistantTools } from "../tools";
import type { AssistantContext, AssistantProvider, AssistantSession, ProviderSettings } from "../types";

const MAX_TOOL_ROUNDS = 12;

function errorMessage(err: unknown): string {
  if (err instanceof OpenAI.APIUserAbortError) return "Stopped.";
  if (err instanceof OpenAI.AuthenticationError) return "The API key was rejected. Check it in Settings.";
  if (err instanceof OpenAI.NotFoundError) return "Model or server not found. Check the model name and base URL in Settings.";
  if (err instanceof OpenAI.RateLimitError) return "Rate limited by the provider. Wait a moment and try again.";
  if (err instanceof OpenAI.APIConnectionError) return "Could not reach the server. Check your connection and base URL.";
  if (err instanceof OpenAI.APIError) return `Provider error ${err.status ?? ""}: ${err.message}`;
  return err instanceof Error ? err.message : String(err);
}

class OpenAISession implements AssistantSession {
  private client: OpenAI;
  private messages: ChatCompletionMessageParam[];

  constructor(
    private settings: ProviderSettings,
    private ctx: AssistantContext,
    saved?: unknown,
    fetchImpl?: typeof fetch,
  ) {
    this.client = new OpenAI({
      apiKey: settings.apiKey,
      dangerouslyAllowBrowser: true,
      ...(fetchImpl ? { fetch: fetchImpl } : {}),
      ...(settings.baseURL ? { baseURL: settings.baseURL } : {}),
    });
    this.messages = Array.isArray(saved) ? (saved as ChatCompletionMessageParam[]) : [];
  }

  history(): unknown {
    return this.messages;
  }

  async ask(text: string, onEvent?: Parameters<AssistantSession["ask"]>[1], signal?: AbortSignal): Promise<string> {
    const tools = assistantTools.map((t) => ({
      type: "function" as const,
      function: {
        name: t.name,
        description: t.description,
        parameters: z.toJSONSchema(t.inputSchema) as Record<string, unknown>,
        // Validate the model's arguments with the same schema the other adapters use.
        parse: (raw: string) => t.inputSchema.parse(JSON.parse(raw || "{}")),
        function: (input: unknown) => t.run(input as never, this.ctx),
      },
    }));
    const runner = this.client.chat.completions.runTools(
      {
        model: this.settings.model,
        stream: true,
        tools,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...this.messages, { role: "user", content: text }],
      },
      { signal, maxChatCompletions: MAX_TOOL_ROUNDS },
    );
    runner.on("content", (delta) => onEvent?.({ type: "delta", text: delta }));
    runner.on("functionToolCall", (call) => {
      onEvent?.({ type: "tool", name: call.name });
      onEvent?.({ type: "turn-end" });
    });

    let reply: string | null;
    try {
      reply = await runner.finalContent();
    } catch (err) {
      throw new Error(errorMessage(err));
    }
    // Save everything except the system prompt (it's re-added each turn).
    this.messages = runner.messages.filter((m) => m.role !== "system");
    return reply?.trim() || "(no text reply)";
  }
}

export const openaiProvider: AssistantProvider = {
  id: "openai",
  label: "OpenAI-compatible (OpenAI, OpenRouter, local servers)",
  // No default: model names differ per server and change often. The player enters the one their server lists.
  defaultModel: "",
  keyHint: "Your key for the server below. For a local server, any non-empty value usually works.",
  supportsBaseURL: true,
  createSession: (settings, ctx, saved, fetchImpl) => new OpenAISession(settings, ctx, saved, fetchImpl),
  async listModels({ apiKey, baseURL }, fetchImpl) {
    const client = new OpenAI({ apiKey, dangerouslyAllowBrowser: true, ...(fetchImpl ? { fetch: fetchImpl } : {}), ...(baseURL ? { baseURL } : {}) });
    const ids: string[] = [];
    try {
      for await (const m of client.models.list()) ids.push(m.id);
    } catch (err) {
      throw new Error(errorMessage(err));
    }
    return ids.sort();
  },
};
