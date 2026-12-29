import type { LlmResponse } from "@/llm/client";
import { checkRecipe } from "@/pipeline/rules";
import { recipeSchema, type Recipe } from "@/pipeline/schema";

const COMPLETE_STOP_REASON = "end_turn";

export type CheckResult = { ok: true; recipe: Recipe } | { ok: false; errors: string[] };

const fail = (...errors: string[]): CheckResult => ({ ok: false, errors });

function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

/** Checks one model response: stop reason, then JSON, then shape, then the rules. */
export function checkResponse(
  { text, stopReason }: Pick<LlmResponse, "text" | "stopReason">,
  recipeText: string,
): CheckResult {
  if (stopReason !== COMPLETE_STOP_REASON) return fail(`response: incomplete, stopped with "${stopReason}"`);

  const json = parseJson(text);
  if (!json.ok) return fail("response: is not valid JSON");

  const parsed = recipeSchema.safeParse(json.value);
  if (!parsed.success) {
    return fail(...parsed.error.issues.map(({ path, message }) => `${path.join(".") || "response"}: ${message}`));
  }

  const errors = checkRecipe(parsed.data, recipeText);
  return errors.length > 0 ? fail(...errors) : { ok: true, recipe: parsed.data };
}
