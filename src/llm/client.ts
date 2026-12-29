import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

import type { ModelId } from "@/constants/models";
import { calculateCostUsd, type TokenUsage } from "@/llm/cost";
import { recipeSchema } from "@/pipeline/schema";

// Covers thinking as well as the recipe JSON.
const MAX_OUTPUT_TOKENS = 16_000;
const EFFORT = "low";
const RECIPE_FORMAT = zodOutputFormat(recipeSchema);

const REQUEST_TIMEOUT_STATUS = 408;
const RATE_LIMIT_STATUS = 429;
const FIRST_SERVER_ERROR_STATUS = 500;

export type LlmRequest = {
  model: ModelId;
  system: string;
  prompt: string;
  timeoutMs: number;
};

/** The model answered. Check `stopReason` before trusting `text`: refused or cut-off answers are billed too. */
export type LlmResponse = TokenUsage & {
  ok: true;
  text: string;
  stopReason: Anthropic.Message["stop_reason"];
  costUsd: number;
  durationMs: number;
  /** Set when a fault was injected on purpose, never by the real client. */
  injected?: boolean;
};

/** The provider never answered. `error` holds no provider message, so it is safe to log and show. */
export type LlmFailure = {
  ok: false;
  error: string;
  retryable: boolean;
  durationMs: number;
  injected?: boolean;
};

export type LlmResult = LlmResponse | LlmFailure;
export type LlmClient = { complete: (request: LlmRequest) => Promise<LlmResult> };

type ApiError = InstanceType<typeof Anthropic.APIError>;

function isRetryable(error: ApiError): boolean {
  if (error instanceof Anthropic.APIConnectionError) return true;

  const status = error.status ?? 0;
  return (
    status === REQUEST_TIMEOUT_STATUS ||
    status === RATE_LIMIT_STATUS ||
    status >= FIRST_SERVER_ERROR_STATUS
  );
}

function describeError(error: ApiError): string {
  if (error instanceof Anthropic.APIConnectionTimeoutError) return "Provider request timed out";
  if (error instanceof Anthropic.APIConnectionError) return "Could not reach the provider";
  return `Provider returned ${error.status ?? "an error"} (${error.type ?? "unknown type"})`;
}

function readText(message: Anthropic.Message): string {
  const lastTextBlock = message.content.findLast((block) => block.type === "text");
  return lastTextBlock?.text ?? "";
}

export function createLlmClient(anthropic: Anthropic): LlmClient {
  /** Sends exactly one request, so the pipeline can log and price every attempt. */
  async function complete({ model, system, prompt, timeoutMs }: LlmRequest): Promise<LlmResult> {
    const startedAt = performance.now();
    const elapsedMs = () => Math.round(performance.now() - startedAt);

    try {
      const message = await anthropic.messages.create(
        {
          model,
          max_tokens: MAX_OUTPUT_TOKENS,
          system,
          messages: [{ role: "user", content: prompt }],
          output_config: { effort: EFFORT, format: RECIPE_FORMAT },
        },
        { timeout: timeoutMs, maxRetries: 0 },
      );
      const usage = {
        tokensIn: message.usage.input_tokens,
        tokensOut: message.usage.output_tokens,
      };

      return {
        ok: true,
        text: readText(message),
        stopReason: message.stop_reason,
        ...usage,
        costUsd: calculateCostUsd(model, usage),
        durationMs: elapsedMs(),
      };
    } catch (error) {
      if (!(error instanceof Anthropic.APIError)) throw error;

      return {
        ok: false,
        error: describeError(error),
        retryable: isRetryable(error),
        durationMs: elapsedMs(),
      };
    }
  }

  return { complete };
}
