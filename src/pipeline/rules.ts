import type { Ingredient, Measure, Recipe } from "@/pipeline/schema";
import {
  findQuoteWithoutExclusions,
  hasAmount,
  hasQuote,
  hasUnit,
  hasUnitAfterAmount,
  hasWords,
  mentionsServing,
  statesServings,
} from "@/pipeline/text";

/** Returns one message per problem. The messages are logged and sent to the model for repair. */
type RecipeRule = (recipe: Recipe, recipeText: string) => string[];
type IngredientRule = (ingredient: Ingredient, recipeText: string) => string[];
type MeasureRule = (measure: Measure, sourceText: string) => string[];

const errorIf = (failed: boolean, message: string) => (failed ? [message] : []);

const checkAmountIsPositive: MeasureRule = ({ amount }) =>
  errorIf(amount !== null && amount <= 0, `amount ${amount} must be greater than 0`);

const checkAmountInQuote: MeasureRule = ({ amount }, sourceText) => {
  if (amount === null || amount <= 0) return [];
  return errorIf(!hasAmount(sourceText, amount), `amount ${amount} is not in the quote "${sourceText}"`);
};

const checkUnitInQuote: MeasureRule = ({ unit }, sourceText) => {
  if (unit === null) return [];
  return errorIf(!hasUnit(sourceText, unit), `unit "${unit}" is not in the quote "${sourceText}"`);
};

const checkUnitNotDropped: MeasureRule = ({ amount, unit }, sourceText) => {
  if (amount === null || unit !== null) return [];
  return errorIf(
    hasUnitAfterAmount(sourceText, amount),
    `unit is null, but the quote "${sourceText}" gives a unit for ${amount}`,
  );
};

const checkVagueAmountHasNote: MeasureRule = ({ amount, note }) =>
  errorIf(amount === null && !note?.trim(), "amount is null, so note must quote the recipe's wording");

const checkNoteInQuote: MeasureRule = ({ note }, sourceText) => {
  if (!note?.trim()) return [];
  return errorIf(!hasWords(sourceText, note), `note "${note}" uses words that are not in the quote "${sourceText}"`);
};

const MEASURE_RULES: MeasureRule[] = [
  checkAmountIsPositive,
  checkAmountInQuote,
  checkUnitInQuote,
  checkUnitNotDropped,
  checkVagueAmountHasNote,
  checkNoteInQuote,
];

const checkMeasure: MeasureRule = (measure, sourceText) =>
  MEASURE_RULES.flatMap((rule) => rule(measure, sourceText));

const checkIngredientQuote: IngredientRule = ({ sourceText }, recipeText) =>
  errorIf(!hasQuote(recipeText, sourceText), `sourceText "${sourceText}" is not in the recipe`);

const checkNameInQuote: IngredientRule = ({ name, sourceText }) =>
  errorIf(!hasWords(sourceText, name), `name is not in the quote "${sourceText}"`);

const checkNotExcluded: IngredientRule = ({ name, sourceText }, recipeText) => {
  const quotes = findQuoteWithoutExclusions(recipeText, sourceText);
  // A missing quote or name has its own error.
  if (quotes.length === 0 || !hasWords(sourceText, name)) return [];

  const isUsed = quotes.some((quote) => hasWords(quote, name));
  return errorIf(!isUsed, "the recipe says to leave this out, so remove it");
};

const checkRecommended: IngredientRule = ({ recommended, sourceText }) =>
  checkMeasure(recommended, sourceText).map((error) => `recommended ${error}`);

const checkAlternative: IngredientRule = ({ alternative, sourceText }) => {
  if (!alternative) return [];
  return checkMeasure(alternative, sourceText).map((error) => `alternative ${error}`);
};

const INGREDIENT_RULES: IngredientRule[] = [
  checkIngredientQuote,
  checkNameInQuote,
  checkNotExcluded,
  checkRecommended,
  checkAlternative,
];

const checkIngredients: RecipeRule = ({ ingredients }, recipeText) =>
  ingredients.flatMap((ingredient, index) =>
    INGREDIENT_RULES.flatMap((rule) => rule(ingredient, recipeText)).map(
      (error) => `ingredients[${index}] "${ingredient.name}": ${error}`,
    ),
  );

const checkHasIngredients: RecipeRule = ({ ingredients }) =>
  errorIf(ingredients.length === 0, "ingredients: at least one is required");

const checkServingsNotMissed: RecipeRule = ({ servings }, recipeText) =>
  errorIf(servings === null && statesServings(recipeText), "servings: is null, but the recipe states it");

const checkServingsQuote: RecipeRule = ({ servings }, recipeText) => {
  if (!servings) return [];
  const { sourceText } = servings;
  return [
    ...errorIf(!hasQuote(recipeText, sourceText), `servings: sourceText "${sourceText}" is not in the recipe`),
    ...errorIf(
      !mentionsServing(sourceText),
      `servings: the quote "${sourceText}" does not mention servings; use null if the recipe doesn't say`,
    ),
  ];
};

const checkServingsRange: RecipeRule = ({ servings }) => {
  if (!servings) return [];
  const { min, max, sourceText } = servings;
  return [
    ...errorIf(min <= 0, `servings: min ${min} must be greater than 0`),
    ...errorIf(min > max, `servings: min ${min} is greater than max ${max}`),
    ...[...new Set([min, max])].flatMap((count) =>
      errorIf(!hasAmount(sourceText, count), `servings: ${count} is not in the quote "${sourceText}"`),
    ),
  ];
};

const checkYield: RecipeRule = ({ yield: recipeYield }, recipeText) => {
  if (!recipeYield) return [];
  const { text, sourceText } = recipeYield;
  return [
    ...errorIf(!hasQuote(recipeText, sourceText), `yield: sourceText "${sourceText}" is not in the recipe`),
    ...errorIf(!hasWords(sourceText, text), `yield: "${text}" is not in the quote "${sourceText}"`),
  ];
};

const RECIPE_RULES: RecipeRule[] = [
  checkHasIngredients,
  checkIngredients,
  checkServingsNotMissed,
  checkServingsQuote,
  checkServingsRange,
  checkYield,
];

/** Checks extracted data against the recipe it came from. An empty list means it passed. */
export const checkRecipe: RecipeRule = (recipe, recipeText) =>
  RECIPE_RULES.flatMap((rule) => rule(recipe, recipeText));
