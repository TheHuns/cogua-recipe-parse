import type { Ingredient, Measure, Recipe } from "@/pipeline/schema";

const MISSING_SERVINGS_FLAG = "servings: the recipe doesn't say how many it serves";
const ACCEPTED_VAGUE_UNIT = "pinch";
const ACCEPTED_VAGUE_NOTE = /\b(?:to taste|pinch)\b/i;

function isMeasureClear({ amount, unit, note }: Measure): boolean {
  if (amount !== null || unit === ACCEPTED_VAGUE_UNIT) return true;
  return ACCEPTED_VAGUE_NOTE.test(note ?? "");
}

function flagIngredient({ name, recommended, alternative }: Ingredient): string[] {
  return [recommended, alternative]
    .filter((measure) => measure !== null)
    .filter((measure) => !isMeasureClear(measure))
    .map(({ note }) => `${name}: the recipe gives no exact amount ("${note}")`);
}

/**
 * The last pass over data that passed every rule. Returns one flag per thing the recipe
 * itself leaves unclear; those need a person, because asking the model again invites a guess.
 */
export function auditRecipe({ ingredients, servings }: Recipe): string[] {
  const flags = ingredients.flatMap(flagIngredient);
  return servings ? flags : [...flags, MISSING_SERVINGS_FLAG];
}
