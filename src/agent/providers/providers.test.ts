import { describe, expect, it } from "vitest";
import srd from "../../../packs/srd-5-2/pack.json";
import { levelUp, newCharacter } from "../../core/character";
import { ContentRegistry } from "../../core/registry";
import { Pack } from "../../core/schema";
import type { AssistantEvent } from "../types";
import { anthropicProvider } from "./anthropic";
import { openaiProvider } from "./openai";
import { geminiProvider } from "./gemini";

const reg = ContentRegistry.from([Pack.parse(srd)]);
const character = levelUp(levelUp(levelUp(newCharacter("Lyra"), "srd-5-2:bard", reg), "srd-5-2:bard", reg), "srd-5-2:bard", reg);
const sse = (events: string[]) =>
  new Response(
    new ReadableStream({
      start(c) {
        for (const e of events) c.enqueue(new TextEncoder().encode(e));
        c.close();
      },
    }),
    {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    },
  );

/** Serves scripted responses in order and records request bodies. */
function scripted(responses: (() => Response)[]) {
  const bodies: unknown[] = [];
  const fetchImpl = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body ?? "{}")));
    const next = responses.shift();
    if (!next) throw new Error("unexpected request");
    return next();
  }) as typeof fetch;
  return { fetchImpl, bodies };
}

const ant = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
const antMessage = (content: { type: string; [k: string]: unknown }[], stop: string) => [
  ant("message_start", {
    type: "message_start",
    message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 } },
  }),
  ...content.flatMap((b, i) =>
    b.type === "text"
      ? [
          ant("content_block_start", { type: "content_block_start", index: i, content_block: { type: "text", text: "" } }),
          ant("content_block_delta", { type: "content_block_delta", index: i, delta: { type: "text_delta", text: b.text } }),
          ant("content_block_stop", { type: "content_block_stop", index: i }),
        ]
      : [
          ant("content_block_start", { type: "content_block_start", index: i, content_block: { type: "tool_use", id: b.id, name: b.name, input: {} } }),
          ant("content_block_delta", { type: "content_block_delta", index: i, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.input) } }),
          ant("content_block_stop", { type: "content_block_stop", index: i }),
        ],
  ),
  ant("message_delta", { type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } }),
  ant("message_stop", { type: "message_stop" }),
];

describe("Claude adapter (scripted API)", () => {
  it("streams text, runs a tool, proposes a choice and keeps history", async () => {
    const { fetchImpl, bodies } = scripted([
      () => sse(antMessage([{ type: "tool_use", id: "t1", name: "propose_choice", input: { kind: "subclass", ref: "srd-5-2:college-of-lore", reason: "Fits a scholar." } }], "tool_use")),
      () => sse(antMessage([{ type: "text", text: "College of Lore suits you." }], "end_turn")),
    ]);
    const proposals: string[] = [];
    const events: AssistantEvent[] = [];
    const s = anthropicProvider.createSession(
      { provider: "anthropic", apiKey: "test", model: "claude-opus-5-5" },
      { getCharacter: () => character, registry: reg, propose: (p) => proposals.push((p as { ref: string }).ref) },
      undefined,
      fetchImpl,
    );
    const reply = await s.ask("Which college?", (e) => events.push(e));
    expect(reply).toBe("College of Lore suits you.");
    expect(
      events
        .filter((e) => e.type === "delta")
        .map((e) => (e as { text: string }).text)
        .join(""),
    ).toBe("College of Lore suits you.");
    expect(events.some((e) => e.type === "tool" && e.name === "propose_choice")).toBe(true);
    expect(proposals).toEqual(["srd-5-2:college-of-lore"]);
    expect((bodies[0] as { model: string; stream: boolean }).model).toBe("claude-opus-5-5");
    expect((s.history() as unknown[]).length).toBe(4); // user, tool_use, tool_result, final
    // History restores into a new session.
    const restored = anthropicProvider.createSession({ provider: "anthropic", apiKey: "t", model: "m" }, { getCharacter: () => character, registry: reg }, s.history());
    expect(restored.history()).toEqual(s.history());
  });
});

const oai = (delta: unknown, finish: string | null = null) =>
  `data: ${JSON.stringify({ id: "c", object: "chat.completion.chunk", created: 0, model: "m", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;

describe("OpenAI-compatible adapter (scripted API)", () => {
  it("streams text, runs tools with validated arguments, and keeps history without the system prompt", async () => {
    const { fetchImpl, bodies } = scripted([
      () =>
        sse([oai({ role: "assistant", tool_calls: [{ index: 0, id: "call1", type: "function", function: { name: "get_character", arguments: "{}" } }] }), oai({}, "tool_calls"), "data: [DONE]\n\n"]),
      () => sse([oai({ role: "assistant", content: "You are a " }), oai({ content: "level 3 bard." }), oai({}, "stop"), "data: [DONE]\n\n"]),
    ]);
    const events: AssistantEvent[] = [];
    const s = openaiProvider.createSession(
      { provider: "openai", apiKey: "k", model: "local-model", baseURL: "http://localhost:1234/v1" },
      { getCharacter: () => character, registry: reg },
      undefined,
      fetchImpl,
    );
    const reply = await s.ask("Who am I?", (e) => events.push(e));
    expect(reply).toBe("You are a level 3 bard.");
    expect(events.some((e) => e.type === "tool" && e.name === "get_character")).toBe(true);
    const second = bodies[1] as { messages: { role: string; content?: string }[] };
    expect(second.messages[0].role).toBe("system");
    expect(second.messages.some((m) => m.role === "tool" && String(m.content).includes("Lyra"))).toBe(true);
    expect((s.history() as { role: string }[]).every((m) => m.role !== "system")).toBe(true);
  });
});

const gem = (parts: unknown[], finishReason?: string) => `data: ${JSON.stringify({ candidates: [{ content: { role: "model", parts }, index: 0, ...(finishReason ? { finishReason } : {}) }] })}\n\n`;

describe("Gemini adapter (scripted API)", () => {
  it("streams text, runs tools, sends function responses back and keeps history", async () => {
    const { fetchImpl, bodies } = scripted([
      () => sse([gem([{ functionCall: { id: "c1", name: "propose_choice", args: { kind: "level-up", ref: "srd-5-2:bard", reason: "Next level." } }, thoughtSignature: "sig" }], "STOP")]),
      () => sse([gem([{ text: "Level 4 " }]), gem([{ text: "is ready to apply." }], "STOP")]),
    ]);
    const proposals: string[] = [];
    const events: AssistantEvent[] = [];
    const s = geminiProvider.createSession(
      { provider: "gemini", apiKey: "k", model: "gemini-flash-latest" },
      { getCharacter: () => character, registry: reg, propose: (p) => proposals.push(`${p.kind}:${(p as { ref: string }).ref}`) },
      undefined,
      fetchImpl,
    );
    const reply = await s.ask("Level me up", (e) => events.push(e));
    expect(reply).toBe("Level 4 is ready to apply.");
    expect(proposals).toEqual(["level-up:srd-5-2:bard"]);
    expect(events.some((e) => e.type === "tool" && e.name === "propose_choice")).toBe(true);
    const second = bodies[1] as { contents: { role: string; parts: Record<string, unknown>[] }[]; systemInstruction?: unknown };
    expect(second.systemInstruction).toBeTruthy();
    // The model turn goes back unchanged (thought signature included), then the function response.
    expect(second.contents[1].parts[0].thoughtSignature).toBe("sig");
    expect((second.contents[2].parts[0].functionResponse as { response: { proposed: boolean } }).response.proposed).toBe(true);
    expect((s.history() as unknown[]).length).toBe(4);
  });
});

import { WORKSHOP_PROMPT, workshopTools } from "../workshop";
describe("the Workshop assistant", () => {
  it("sends its own tools and instructions, and runs them", async () => {
    const { fetchImpl, bodies } = scripted([
      () => sse(antMessage([{ type: "tool_use", id: "t1", name: "list_packs", input: {} }], "tool_use")),
      () => sse(antMessage([{ type: "text", text: "You have the core rules." }], "end_turn")),
    ]);
    const s = anthropicProvider.createSession(
      { provider: "anthropic", apiKey: "test", model: "claude-opus-5-5" },
      { registry: reg, workshop: { getPacks: () => [{ pack: Pack.parse(srd), sha256: "x", enabled: true, source: "bundled", importedAt: "" }] }, tools: workshopTools, system: WORKSHOP_PROMPT },
      undefined,
      fetchImpl,
    );
    expect(await s.ask("What packs do I have?")).toBe("You have the core rules.");
    const first = bodies[0] as { system: unknown; tools: { name: string }[] };
    expect(JSON.stringify(first.system)).toContain("Workshop");
    expect(first.tools.map((x) => x.name)).toContain("propose_pack_change");
    expect(first.tools.map((x) => x.name)).not.toContain("get_character");
    expect(JSON.stringify(bodies[1])).toContain("srd-5-2");
  });
});
