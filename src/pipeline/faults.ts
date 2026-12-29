import type { FaultId } from "@/constants/faults";
import type { LlmClient, LlmFailure, LlmRequest, LlmResult } from "@/llm/client";
import { COMPLETE_STOP_REASON, parseJson } from "@/pipeline/check";
import { recipeSchema, type Recipe } from "@/pipeline/schema";

// Large enough that no real recipe quote contains it.
const WRONG_AMOUNT = 9_999;

const PROVIDER_FAILURE: LlmFailure = {
  ok: false,
  error: "Provider returned 529 (overloaded_error)",
  retryable: true,
  durationMs: 0,
  injected: true,
};

function cutOffJson(recipe: Recipe): string {
  const json = JSON.stringify(recipe);
  return json.slice(0, Math.floor(json.length / 2));
}

function renameIngredients({ ingredients, ...rest }: Recipe): string {
  return JSON.stringify({ ...rest, items: ingredients });
}

function changeFirstAmount({ ingredients: [first, ...others], ...rest }: Recipe): string {
  const recommended = { ...first.recommended, amount: WRONG_AMOUNT };
  return JSON.stringify({ ...rest, ingredients: [{ ...first, recommended }, ...others] });
}

const BREAK_ANSWER: Record<Exclude<FaultId, "provider_error">, (recipe: Recipe) => string> = {
  bad_json: cutOffJson,
  schema_drift: renameIngredients,
  bad_values: changeFirstAmount,
  always_fail: changeFirstAmount,
};

/** Returns null for an answer that is already broken, which needs no fault. */
function readRecipe(result: LlmResult): Recipe | null {
  if (!result.ok || result.stopReason !== COMPLETE_STOP_REASON) return null;

  const json = parseJson(result.text);
  if (!json.ok) return null;

  const recipe = recipeSchema.safeParse(json.value).data;
  return recipe?.ingredients.length ? recipe : null;
}

/** Wraps the client for one run. Answers are real and billed, then broken before the pipeline sees them. */
export function injectFault(llm: LlmClient, fault: FaultId): LlmClient {
  let isFinished = false;

  async function complete(request: LlmRequest): Promise<LlmResult> {
    if (isFinished) return llm.complete(request);
    if (fault === "provider_error") {
      isFinished = true;
      return PROVIDER_FAILURE;
    }

    const result = await llm.complete(request);
    const recipe = readRecipe(result);
    if (!result.ok || !recipe) return result;

    isFinished = fault !== "always_fail";
    return { ...result, text: BREAK_ANSWER[fault](recipe), injected: true };
  }

  return { complete };
}
