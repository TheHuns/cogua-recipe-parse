import { setTimeout as sleep } from "node:timers/promises";

import type { ModelId } from "@/constants/models";
import { MIN_REQUEST_TIME_MS, REQUEST_TIMEOUT_MS, RETRY_DELAYS_MS } from "@/constants/pipeline";
import type { NewStep } from "@/db/run-store";
import type { LlmClient, LlmResponse } from "@/llm/client";
import { SYSTEM_PROMPT } from "@/pipeline/prompts";

const OUT_OF_TIME = "run: stopped at the time limit";

export type LogStep = (step: NewStep) => Promise<void>;

export type ModelRequest = {
  kind: "extract" | "repair";
  attempt: number;
  prompt: string;
  model: ModelId;
  /** When the run must stop, in epoch milliseconds. */
  deadline: number;
};

export type RequestResult = LlmResponse | { ok: false; errors: string[] };

const hasTimeToSend = (deadline: number, delayMs = 0) =>
  deadline - Date.now() - delayMs >= MIN_REQUEST_TIME_MS;

/** Sends one request and logs it as one step. */
async function sendOnce(
  { kind, attempt, prompt, model, deadline }: Omit<ModelRequest, "kind"> & { kind: ModelRequest["kind"] | "retry" },
  llm: LlmClient,
  logStep: LogStep,
) {
  const timeoutMs = Math.min(REQUEST_TIMEOUT_MS, deadline - Date.now());
  const result = await llm.complete({ model, system: SYSTEM_PROMPT, prompt, timeoutMs });

  const { durationMs, injected } = result;
  const step = { attempt, kind, injected, prompt: `${SYSTEM_PROMPT}\n\n${prompt}`, durationMs };
  if (!result.ok) {
    await logStep({ ...step, outcome: "failed", errors: [result.error] });
    return result;
  }

  const { text: rawResponse, tokensIn, tokensOut, costUsd } = result;
  await logStep({ ...step, outcome: "passed", rawResponse, tokensIn, tokensOut, costUsd });
  return result;
}

/** Gets one answer from the model, resending after temporary provider errors while time allows. */
export async function requestAnswer(
  request: ModelRequest,
  llm: LlmClient,
  logStep: LogStep,
): Promise<RequestResult> {
  const { deadline } = request;
  if (!hasTimeToSend(deadline)) return { ok: false, errors: [OUT_OF_TIME] };

  let result = await sendOnce(request, llm, logStep);
  for (const delayMs of RETRY_DELAYS_MS) {
    if (result.ok) return result;
    if (!result.retryable) break;
    if (!hasTimeToSend(deadline, delayMs)) return { ok: false, errors: [result.error, OUT_OF_TIME] };

    await sleep(delayMs);
    result = await sendOnce({ ...request, kind: "retry" }, llm, logStep);
  }

  return result.ok ? result : { ok: false, errors: [result.error] };
}
