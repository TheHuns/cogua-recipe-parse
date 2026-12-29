import { describe, expect, it } from "vitest";

import { auditRecipe } from "@/pipeline/audit";
import type { Measure, Recipe } from "@/pipeline/schema";

const EXACT: Measure = { amount: 1, unit: "cup", note: null };
const LOTS: Measure = { amount: null, unit: null, note: "lots" };
const SERVINGS = { min: 4, max: 4, sourceText: "Serves 4" };

const recipeWith = (recommended: Measure, alternative: Measure | null = null): Recipe => ({
  title: "Test",
  ingredients: [{ name: "parmesan", recommended, alternative, sourceText: "parmesan" }],
  servings: SERVINGS,
  yield: null,
});

describe("auditRecipe", () => {
  it.each<Measure>([
    EXACT,
    { amount: null, unit: null, note: "to taste" },
    { amount: null, unit: "pinch", note: "pinch" },
  ])("passes %j", (measure) => {
    expect(auditRecipe(recipeWith(measure))).toEqual([]);
  });

  it("flags any other vague amount, including in the alternative", () => {
    const flag = 'parmesan: the recipe gives no exact amount ("lots")';
    expect(auditRecipe(recipeWith(LOTS))).toEqual([flag]);
    expect(auditRecipe(recipeWith(EXACT, LOTS))).toEqual([flag]);
  });

  it("flags missing servings, even with a yield", () => {
    const recipe = {
      ...recipeWith(EXACT),
      servings: null,
      yield: { text: "12 pancakes", sourceText: "Makes 12 pancakes" },
    };
    expect(auditRecipe(recipe)).toEqual([expect.stringContaining("servings")]);
  });
});
