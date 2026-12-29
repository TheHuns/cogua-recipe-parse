import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";

import { MODEL_IDS, type ModelId } from "@/constants/models";
import { createLlmClient, type LlmRequest } from "@/llm/client";
import { calculateCostUsd } from "@/llm/cost";

const PROVIDER_MESSAGE = "secret provider detail";
const REQUEST: LlmRequest = {
  model: "claude-opus-5-6",
  system: "Read the recipe",
  prompt: "2 eggs",
  timeoutMs: 1_000,
};

const messageBody = (overrides: object = {}) => ({
  id: "msg_test",
  type: "message",
  role: "assistant",
  model: REQUEST.model,
  content: [
    { type: "thinking", thinking: "", signature: "test" },
    { type: "text", text: '{"title":"Eggs"}' },
  ],
  stop_reason: "end_turn",
  usage: { input_tokens: 1_000, output_tokens: 500 },
  ...overrides,
});
const errorBody = (type: string) => ({ type: "error", error: { type, message: PROVIDER_MESSAGE } });

// The real SDK over a fake network, so its own error handling and retries are tested too.
function setup(fakeFetch: typeof fetch) {
  const fetchSpy = vi.fn(fakeFetch);
  const llm = createLlmClient(new Anthropic({ apiKey: "test-key", fetch: fetchSpy }));
  return { llm, fetchSpy };
}

const waitForAbort: typeof fetch = (_url, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
  });

describe("calculateCostUsd", () => {
  it.each<[ModelId, number]>([
    ["claude-opus-5-6", 0.014],
    ["claude-sonnet-5-6", 0.007],
    ["claude-haiku-5-5", 0.00035],
  ])("prices input and output tokens for %s", (model, expected) => {
    expect(calculateCostUsd(model, { tokensIn: 1_000, tokensOut: 500 })).toBeCloseTo(expected, 8);
  });
});

describe("LLM client", () => {
  it("returns the text with its tokens, cost and duration", async () => {
    const { llm } = setup(async () => Response.json(messageBody()));

    expect(await llm.complete(REQUEST)).toEqual({
      ok: true,
      text: '{"title":"Eggs"}',
      stopReason: "end_turn",
      tokensIn: 1_000,
      tokensOut: 500,
      costUsd: 0.014,
      durationMs: expect.any(Number),
    });
  });

  it.each(MODEL_IDS)("asks %s for recipe JSON at low effort", async (model) => {
    const { llm, fetchSpy } = setup(async () => Response.json(messageBody()));
    await llm.complete({ ...REQUEST, model });

    const body = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body));
    expect(body).toMatchObject({
      model,
      system: REQUEST.system,
      messages: [{ role: "user", content: REQUEST.prompt }],
      output_config: {
        effort: "low",
        format: { type: "json_schema", schema: { required: ["title", "ingredients", "servings", "yield"] } },
      },
    });
  });

  it.each(["refusal", "max_tokens", "schema_enforcement_failed"])(
    "still reports the cost when the model stops with %s",
    async (stopReason) => {
      const { llm } = setup(async () =>
        Response.json(messageBody({ stop_reason: stopReason, content: [] })),
      );

      expect(await llm.complete(REQUEST)).toMatchObject({ ok: true, text: "", stopReason, costUsd: 0.014 });
    },
  );

  it.each([
    [400, "invalid_request_error", false],
    [401, "authentication_error", false],
    [429, "rate_limit_error", true],
    [500, "api_error", true],
    [529, "overloaded_error", true],
  ])("reports a %i once, without the provider's message", async (status, type, retryable) => {
    const { llm, fetchSpy } = setup(async () => Response.json(errorBody(type), { status }));

    expect(await llm.complete(REQUEST)).toEqual({
      ok: false,
      error: `Provider returned ${status} (${type})`,
      retryable,
      durationMs: expect.any(Number),
    });
    expect(fetchSpy).toHaveBeenCalledOnce();
  });

  it("reports a timeout as retryable", async () => {
    const { llm, fetchSpy } = setup(waitForAbort);

    expect(await llm.complete({ ...REQUEST, timeoutMs: 10 })).toMatchObject({
      ok: false,
      error: "Provider request timed out",
      retryable: true,
    });
    expect(fetchSpy).toHaveBeenCalledOnce();
  });

  it("reports a lost connection as retryable", async () => {
    const { llm } = setup(async () => {
      throw new TypeError("fetch failed");
    });

    expect(await llm.complete(REQUEST)).toMatchObject({
      ok: false,
      error: "Could not reach the provider",
      retryable: true,
    });
  });
});
