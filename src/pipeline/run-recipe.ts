import type { ModelId } from "@/constants/models";
import { FIRST_ATTEMPT } from "@/constants/pipeline";
import type { NewStep, Run, RunStore, Step } from "@/db/run-store";
import type { LlmClient } from "@/llm/client";
import { auditRecipe } from "@/pipeline/audit";
import { checkResponse } from "@/pipeline/check";
import { buildExtractPrompt, SYSTEM_PROMPT } from "@/pipeline/prompts";
import type { Recipe } from "@/pipeline/schema";

const MIN_TIMEOUT_MS = 1;

export type RunInput = {
  visitorId: string;
  label: string;
  text: string;
  model: ModelId;
  /** When the run must stop, in epoch milliseconds. */
  deadline: number;
};

export type RunDependencies = {
  llm: LlmClient;
  store: Pick<RunStore, "createRun" | "addStep" | "finishRun">;
  /** Called with each step once it is saved. */
  onStep?: (step: Step) => void;
};

/** `recipe` is null when the model's answer never passed the checks. */
export type RunOutcome = { run: Run; recipe: Recipe | null };

type LogStep = (step: NewStep) => Promise<void>;

const elapsedSince = (startedAt: number) => Math.round(performance.now() - startedAt);

async function extract({ text, model, deadline }: RunInput, llm: LlmClient, logStep: LogStep) {
  const prompt = buildExtractPrompt(text);
  const timeoutMs = Math.max(deadline - Date.now(), MIN_TIMEOUT_MS);
  const result = await llm.complete({ model, system: SYSTEM_PROMPT, prompt, timeoutMs });

  const step = {
    attempt: FIRST_ATTEMPT,
    kind: "extract",
    prompt: `${SYSTEM_PROMPT}\n\n${prompt}`,
    durationMs: result.durationMs,
  } as const;
  if (!result.ok) {
    await logStep({ ...step, outcome: "failed", errors: [result.error] });
    return result;
  }

  const { text: rawResponse, tokensIn, tokensOut, costUsd } = result;
  await logStep({ ...step, outcome: "passed", rawResponse, tokensIn, tokensOut, costUsd });
  return result;
}

async function check(response: Parameters<typeof checkResponse>[0], recipeText: string, logStep: LogStep) {
  const startedAt = performance.now();
  const result = checkResponse(response, recipeText);
  await logStep({
    attempt: FIRST_ATTEMPT,
    kind: "check",
    outcome: result.ok ? "passed" : "failed",
    errors: result.ok ? [] : result.errors,
    durationMs: elapsedSince(startedAt),
  });
  return result;
}

async function audit(recipe: Recipe, logStep: LogStep) {
  const startedAt = performance.now();
  const flags = auditRecipe(recipe);
  await logStep({
    attempt: FIRST_ATTEMPT,
    kind: "audit",
    outcome: flags.length > 0 ? "flagged" : "passed",
    errors: flags,
    durationMs: elapsedSince(startedAt),
  });
  return flags;
}

/** Turns one recipe into checked data, saving every step. The routes, CLI and tests all start here. */
export async function runRecipe(input: RunInput, { llm, store, onStep }: RunDependencies): Promise<RunOutcome> {
  const startedAt = performance.now();
  const { visitorId, label, text, model } = input;
  const { id: runId } = await store.createRun({ visitorId, recipeLabel: label, inputText: text, model });

  const logStep: LogStep = async (step) => {
    const saved = await store.addStep(runId, step);
    onStep?.(saved);
  };

  const stopForReview = async (reviewReasons: string[]): Promise<RunOutcome> => {
    const totalDurationMs = elapsedSince(startedAt);
    const run = await store.finishRun(runId, { status: "needs_review", reviewReasons, totalDurationMs });
    return { run, recipe: null };
  };

  const response = await extract(input, llm, logStep);
  if (!response.ok) return stopForReview([response.error]);

  const checked = await check(response, text, logStep);
  if (!checked.ok) return stopForReview(checked.errors);

  const { recipe } = checked;
  const flags = await audit(recipe, logStep);
  const run = await store.finishRun(runId, {
    status: flags.length > 0 ? "needs_review" : "done",
    reviewReasons: flags,
    totalDurationMs: elapsedSince(startedAt),
    recipe: { title: recipe.title, data: recipe, flags },
  });
  return { run, recipe };
}
