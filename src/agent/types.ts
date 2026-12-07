/**
 * Provider-neutral assistant contracts.
 *
 * The assistant is OPTIONAL. Users bring their own API key; requests go
 * straight from this app to the provider. Each provider adapter owns its
 * native message history and its own tool-use loop. The tools themselves
 * (tools.ts) are shared and read-only.
 */
import type { z } from "zod";
import type { Character } from "../core/character";
import type { ContentRegistry } from "../core/registry";
import type { Proposal } from "./apply";

export interface AssistantContext {
  /** Latest character state. A getter so tools always read fresh data. */
  getCharacter: () => Character;
  registry: ContentRegistry;
  /** Called when the model proposes a choice; the UI shows it with an Apply button. */
  propose?: (p: Proposal) => void;
}

export interface AssistantTool<S extends z.ZodType = z.ZodType> {
  name: string;
  description: string;
  inputSchema: S;
  run: (input: z.infer<S>, ctx: AssistantContext) => string;
}

export type AssistantEvent =
  | { type: "tool"; name: string }
  /** Streamed reply text (append). */
  | { type: "delta"; text: string }
  /** A turn finished; the next text starts a new block. */
  | { type: "turn-end" };

export interface AssistantSession {
  /** Sends a user message, runs tools as needed, streams events, returns the final reply text. */
  ask(text: string, onEvent?: (e: AssistantEvent) => void, signal?: AbortSignal): Promise<string>;
  /** Provider-native history, to save and restore the conversation. */
  history(): unknown;
}

export interface ProviderSettings {
  provider: "anthropic" | "openai" | "gemini";
  apiKey: string;
  model: string;
  /** OpenAI-compatible servers only (OpenRouter, a local server...). Empty = the provider's default. */
  baseURL?: string;
}

export interface AssistantProvider {
  id: ProviderSettings["provider"];
  label: string;
  defaultModel: string;
  /** Shown under the key field. */
  keyHint: string;
  supportsBaseURL: boolean;
  /** `saved` = history() from an earlier session of the same provider. `fetchImpl` is for tests. */
  createSession(settings: ProviderSettings, ctx: AssistantContext, saved?: unknown, fetchImpl?: typeof fetch): AssistantSession;
  /** Chat model ids this key can use, asked from the provider (names change too often to hard-code). */
  listModels(settings: Pick<ProviderSettings, "apiKey" | "baseURL">, fetchImpl?: typeof fetch): Promise<string[]>;
}
