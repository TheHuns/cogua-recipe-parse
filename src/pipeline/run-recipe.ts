import type { FaultId } from "@/constants/faults";
import type { ModelId } from "@/constants/models";
import { FIRST_ATTEMPT, MAX_ATTEMPTS } from "@/constants/pipeline";
import type { Run, RunStore, Step } from "@/db/run-store";
import type { LlmClient, LlmResponse } from "@/llm/client";
import { auditRecipe } from "@/pipeline/audit";
import { checkResponse, findFixes } from "@/pipeline/check";
import { injectFault } from "@/pipeline/faults";
import { buildExtractPrompt, buildRepairPrompt } from "@/pipeline/prompts";
import { requestAnswer, type LogStep, type ModelRequest } from "@/pipeline/request";
import type { Recipe } from "@/pipeline/schema";

export type RunInput = {
  visitorId: string;
  label: string;
  text: string;
  model: ModelId;
  /** When the run must stop, in epoch milliseconds. */
  deadline: number;
  /** Breaks the run on purpose, to show it recovering. */
  fault?: FaultId;
};

export type RunDependencies = {
  llm: LlmClient;
  store: Pick<RunStore, "createRun" | "addStep" | "finishRun">;
  /** Called with each step once it is saved. */
  onStep?: (step: Step) => void;
};

/** `recipe` is null when the model's answer never passed the checks. */
export type RunOutcome = { run: Run; recipe: Recipe | null };

type ExtractionResult = { ok: true; recipe: Recipe; attempt: number } | { ok: false; errors: string[] };

const elapsedSince = (startedAt: number) => Math.round(performance.now() - startedAt);

async function check(
  response: LlmResponse,
  { recipeText, attempt, previousErrors }: { recipeText: string; attempt: number; previousErrors: string[] },
  logStep: LogStep,
) {
  const startedAt = performance.now();
  const result = checkResponse(response, recipeText);
  await logStep({
    attempt,
    kind: "check",
    outcome: result.ok ? "passed" : "failed",
    errors: result.ok ? [] : result.errors,
    fixes: findFixes(previousErrors, result),
    durationMs: elapsedSince(startedAt),
  });
  return result;
}

/** Extracts, then repairs with the exact errors until the answer passes or the attempts run out. */
async function extractAndRepair(
  { text, model, deadline }: RunInput,
  llm: LlmClient,
  logStep: LogStep,
): Promise<ExtractionResult> {
  let kind: ModelRequest["kind"] = "extract";
  let prompt = buildExtractPrompt(text);
  let previousErrors: string[] = [];

  for (let attempt = FIRST_ATTEMPT; attempt <= MAX_ATTEMPTS; attempt++) {
    const response = await requestAnswer({ kind, attempt, prompt, model, deadline }, llm, logStep);
    if (!response.ok) return { ok: false, errors: [...previousErrors, ...response.errors] };

    const checked = await check(response, { recipeText: text, attempt, previousErrors }, logStep);
    if (checked.ok) return { ok: true, recipe: checked.recipe, attempt };

    kind = "repair";
    prompt = buildRepairPrompt(text, response.text, checked.errors);
    previousErrors = checked.errors;
  }

  return { ok: false, errors: previousErrors };
}

async function audit(recipe: Recipe, attempt: number, logStep: LogStep) {
  const startedAt = performance.now();
  const flags = auditRecipe(recipe);
  await logStep({
    attempt,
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
  const { visitorId, label, text, model, fault } = input;
  const { id: runId } = await store.createRun({
    visitorId,
    recipeLabel: label,
    inputText: text,
    model,
    injectedFault: fault,
  });

  const logStep: LogStep = async (step) => {
    const saved = await store.addStep(runId, step);
    onStep?.(saved);
  };

  const stopForReview = async (reviewReasons: string[]): Promise<RunOutcome> => {
    const totalDurationMs = elapsedSince(startedAt);
    const run = await store.finishRun(runId, { status: "needs_review", reviewReasons, totalDurationMs });
    return { run, recipe: null };
  };

  const extracted = await extractAndRepair(input, fault ? injectFault(llm, fault) : llm, logStep);
  if (!extracted.ok) return stopForReview(extracted.errors);

  const { recipe, attempt } = extracted;
  const flags = await audit(recipe, attempt, logStep);
  const run = await store.finishRun(runId, {
    status: flags.length > 0 ? "needs_review" : "done",
    reviewReasons: flags,
    totalDurationMs: elapsedSince(startedAt),
    recipe: { title: recipe.title, data: recipe, flags },
  });
  return { run, recipe };
}
