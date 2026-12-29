import type { LlmResponse } from "@/llm/client";
import { checkRecipe } from "@/pipeline/rules";
import { recipeSchema, type Recipe } from "@/pipeline/schema";

export const COMPLETE_STOP_REASON = "end_turn";

/** `reachedRules` is false when the answer was too broken for the rules to run. */
export type CheckResult =
  | { ok: true; recipe: Recipe }
  | { ok: false; errors: string[]; reachedRules: boolean };

const fail = (...errors: string[]): CheckResult => ({ ok: false, errors, reachedRules: false });

// Removing one ingredient renumbers the rest, which doesn't fix their errors.
const withoutIndex = (error: string) => error.replace(/^ingredients\[\d+\]/, "ingredients");

export function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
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
  return errors.length > 0
    ? { ok: false, errors, reachedRules: true }
    : { ok: true, recipe: parsed.data };
}

/** Which earlier errors a new check proves are gone. Claims nothing if the rules never ran. */
export function findFixes(previousErrors: string[], result: CheckResult): string[] {
  if (result.ok) return previousErrors;
  if (!result.reachedRules) return [];

  const remaining = new Set(result.errors.map(withoutIndex));
  return previousErrors.filter((error) => !remaining.has(withoutIndex(error)));
}
