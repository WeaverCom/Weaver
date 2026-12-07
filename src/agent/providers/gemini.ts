/**
 * Gemini adapter. Uses Google's official SDK (@google/genai) from the webview with the user's own
 * key: the key lives only on this device and requests go straight to the Gemini API.
 * Same shared tools and system prompt as every other adapter; the tool loop is ours because the
 * SDK has no browser tool runner.
 */
import { ApiError, GoogleGenAI, type Content, type FunctionCall, type Part } from "@google/genai";
import { z } from "zod";
import { SYSTEM_PROMPT } from "../prompt";
import { assistantTools } from "../tools";
import type { AssistantContext, AssistantProvider, AssistantSession, ProviderSettings } from "../types";

const MAX_TOOL_ROUNDS = 12;

function errorMessage(err: unknown): string {
  if (err instanceof Error && err.name === "AbortError") return "Stopped.";
  if (err instanceof ApiError) {
    if (err.status === 400 && /api key/i.test(err.message)) return "The API key was rejected. Check it in Settings.";
    if (err.status === 401 || err.status === 403) return "The API key was rejected or cannot use this model. Check it in Settings.";
    if (err.status === 404) return "Model not found. In Settings, use \"Load models\" and pick one from the list.";
    if (err.status === 429) return "Rate limited by the provider. Wait a moment and try again.";
    return `Provider error ${err.status ?? ""}: ${err.message}`;
  }
  if (err instanceof TypeError) return "Could not reach the Gemini API. Check your connection.";
  return err instanceof Error ? err.message : String(err);
}

/** Runs one shared tool; invalid arguments go back to the model as an error it can fix. */
function runTool(call: FunctionCall, ctx: AssistantContext): Record<string, unknown> {
  const tool = assistantTools.find((t) => t.name === call.name);
  if (!tool) return { error: `unknown tool ${call.name}` };
  const parsed = tool.inputSchema.safeParse(call.args ?? {});
  if (!parsed.success) return { error: `invalid arguments: ${parsed.error.message}` };
  const out = tool.run(parsed.data as never, ctx);
  try {
    const json = JSON.parse(out);
    // Gemini wants an object; wrap arrays and scalars.
    return json && typeof json === "object" && !Array.isArray(json) ? json : { output: json };
  } catch {
    return { output: out };
  }
}

class GeminiSession implements AssistantSession {
  private client: GoogleGenAI;
  private contents: Content[];

  constructor(
    private settings: ProviderSettings,
    private ctx: AssistantContext,
    saved?: unknown,
    fetchImpl?: typeof fetch,
  ) {
    this.client = new GoogleGenAI({ apiKey: settings.apiKey, ...(fetchImpl ? { httpOptions: { fetch: fetchImpl } } : {}) });
    this.contents = Array.isArray(saved) ? (saved as Content[]) : [];
  }

  history(): unknown {
    return this.contents;
  }

  async ask(text: string, onEvent?: Parameters<AssistantSession["ask"]>[1], signal?: AbortSignal): Promise<string> {
    const functionDeclarations = assistantTools.map((t) => ({
      name: t.name,
      description: t.description,
      // Drop the "$schema" header; the rest is plain JSON Schema the API accepts.
      parametersJsonSchema: (({ $schema: _s, ...rest }) => rest)(z.toJSONSchema(t.inputSchema) as Record<string, unknown>),
    }));
    const contents: Content[] = [...this.contents, { role: "user", parts: [{ text }] }];
    let reply = "";
    try {
      for (let round = 0; ; round++) {
        if (round >= MAX_TOOL_ROUNDS) throw new Error("The assistant used too many lookups for one answer. Try a narrower question.");
        const stream = await this.client.models.generateContentStream({
          model: this.settings.model,
          contents,
          config: { systemInstruction: SYSTEM_PROMPT, tools: [{ functionDeclarations }], abortSignal: signal },
        });
        // Keep every part exactly as returned (thought signatures must go back unchanged).
        const parts: Part[] = [];
        let finish: string | undefined;
        for await (const chunk of stream) {
          const cand = chunk.candidates?.[0];
          if (cand?.finishReason) finish = cand.finishReason;
          for (const part of cand?.content?.parts ?? []) {
            parts.push(part);
            if (part.text && !part.thought) onEvent?.({ type: "delta", text: part.text });
          }
        }
        if (signal?.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
        contents.push({ role: "model", parts });
        const calls = parts.filter((p) => p.functionCall).map((p) => p.functionCall!);
        onEvent?.({ type: "turn-end" });
        if (!calls.length) {
          reply = parts.filter((p) => p.text && !p.thought).map((p) => p.text).join("").trim();
          if (finish === "SAFETY" || finish === "PROHIBITED_CONTENT") reply = reply || "The model declined to answer this request.";
          if (finish === "MAX_TOKENS") reply = `${reply}\n\n(The answer was cut off. Ask me to continue.)`;
          break;
        }
        for (const call of calls) onEvent?.({ type: "tool", name: call.name ?? "" });
        contents.push({
          role: "user",
          parts: calls.map((call) => ({ functionResponse: { id: call.id, name: call.name, response: runTool(call, this.ctx) } })),
        });
      }
    } catch (err) {
      throw new Error(errorMessage(err));
    }
    this.contents = contents;
    return reply || "(no text reply)";
  }
}

export const geminiProvider: AssistantProvider = {
  id: "gemini",
  label: "Google (Gemini)",
  // No default: Google renames and retires models often. The player picks one from "Load models".
  defaultModel: "",
  keyHint: "Create a key at aistudio.google.com. Free keys work with Flash models.",
  supportsBaseURL: false,
  createSession: (settings, ctx, saved, fetchImpl) => new GeminiSession(settings, ctx, saved, fetchImpl),
  async listModels({ apiKey }, fetchImpl) {
    const client = new GoogleGenAI({ apiKey, ...(fetchImpl ? { httpOptions: { fetch: fetchImpl } } : {}) });
    const ids: string[] = [];
    try {
      for await (const m of await client.models.list()) {
        if (m.name && (m.supportedActions ?? []).includes("generateContent")) ids.push(m.name.replace(/^models\//, ""));
      }
    } catch (err) {
      throw new Error(errorMessage(err));
    }
    return ids.filter((id) => id.startsWith("gemini")).sort();
  },
};
