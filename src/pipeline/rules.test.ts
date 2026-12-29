import { describe, expect, it } from "vitest";

import { SAMPLE_RECIPES } from "@/constants/recipes";
import { checkRecipe } from "@/pipeline/rules";
import { recipeSchema, type Ingredient, type Measure, type Recipe } from "@/pipeline/schema";

const CHILI = SAMPLE_RECIPES.chili.text;
const PANCAKES = SAMPLE_RECIPES.pancakes.text;
const PASTA = SAMPLE_RECIPES.pasta.text;

const measure = (
  amount: Measure["amount"],
  unit: Measure["unit"] = null,
  note: Measure["note"] = null,
): Measure => ({ amount, unit, note });

const ingredient = (
  name: string,
  recommended: Measure,
  sourceText: string,
  alternative: Measure | null = null,
): Ingredient => ({ name, recommended, alternative, sourceText });

const recipe = (overrides: Partial<Recipe> = {}): Recipe => ({
  title: "Test",
  ingredients: [],
  servings: null,
  yield: null,
  ...overrides,
});

/** Checks one ingredient, using its quote as the whole recipe unless a text is given. */
const checkIngredient = (item: Ingredient, text = item.sourceText) =>
  checkRecipe(recipe({ ingredients: [item] }), text);

const chili = recipe({
  title: "Grandma's Chili",
  ingredients: [
    ingredient("ground beef", measure(2, "lb"), "2 lbs ground beef"),
    ingredient("onion", measure(1, null, "diced"), "1 onion diced"),
    ingredient("kidney beans", measure(1, "can", "15 oz, drained"), "1 (15 oz) can kidney beans drained"),
    ingredient(
      "chili powder",
      measure(1, "tbsp"),
      "1 tbsp chili powder (2 if you like it hot)",
      measure(2, "tbsp", "if you like it hot"),
    ),
    ingredient("crushed tomatoes", measure(1, "can"), "1 can crushed tomatoes"),
    ingredient("salt", measure(null, null, "to taste"), "salt to taste"),
  ],
  servings: { min: 6, max: 8, sourceText: "Serves 6-8" },
});

const pancakes = recipe({
  title: "Pancakes",
  ingredients: [
    ingredient("flour", measure(200, "g"), "200g flour"),
    ingredient("eggs", measure(2), "2 eggs"),
    ingredient("milk", measure(300, "ml"), "300 ml milk"),
    ingredient("sugar", measure(1, "tbsp"), "1 tbsp sugar"),
    ingredient("baking powder", measure(1, "tsp"), "1 tsp baking powder (NOT soda)"),
    ingredient("salt", measure(null, "pinch", "pinch"), "pinch of salt"),
  ],
  yield: { text: "about 12 pancakes", sourceText: "Makes about 12 pancakes" },
});

const pasta = recipe({
  title: "Lemon garlic pasta",
  ingredients: [
    ingredient("spaghetti", measure(0.5, "box"), "about half a box of spaghetti (8oz)", measure(8, "oz")),
    ingredient(
      "garlic",
      measure(3, "clove"),
      "3 cloves garlic or 1 1/2 tsp jarred",
      measure(1.5, "tsp", "jarred"),
    ),
    ingredient("olive oil", measure(0.25, "cup"), "1/4 cup olive oil"),
    ingredient("lemon zest and juice", measure(1), "zest of 1 lemon plus the juice"),
    ingredient("parmesan", measure(null, null, "lots"), "parmesan?? lots"),
  ],
});

describe("supplied recipes", () => {
  it.each([
    ["chili", chili, CHILI],
    ["pancakes", pancakes, PANCAKES],
    ["pasta", pasta, PASTA],
  ])("passes a correct extraction of %s", (_name, extracted, text) => {
    expect(recipeSchema.parse(extracted)).toEqual(extracted);
    expect(checkRecipe(extracted, text)).toEqual([]);
  });

  it.each([
    ["soda", "soda", PANCAKES],
    ["baking soda", "1 tsp baking powder (NOT soda)", PANCAKES],
    ["heavy cream", "heavy cream", PASTA],
    ["heavy cream", "the original had heavy cream but i cut it", PASTA],
  ])("rejects excluded %s quoted as %j", (name, sourceText, text) => {
    const [note] = name.split(" ").slice(-1);
    const errors = checkIngredient(ingredient(name, measure(null, null, note), sourceText), text);
    expect(errors).toEqual([expect.stringContaining("says to leave this out")]);
  });

  it("rejects pancakes counted as servings", () => {
    const servings = { min: 12, max: 12, sourceText: "Makes about 12 pancakes" };
    expect(checkRecipe({ ...pancakes, servings }, PANCAKES)).toEqual([
      expect.stringContaining("does not mention servings"),
    ]);
  });

  it("rejects servings the model missed", () => {
    expect(checkRecipe({ ...chili, servings: null }, CHILI)).toEqual([
      "servings: is null, but the recipe states it",
    ]);
  });
});

describe("schema", () => {
  it("rejects an unknown unit and a non-numeric amount", () => {
    const withMeasure = (value: unknown) => ({
      ...pancakes,
      ingredients: [{ ...pancakes.ingredients[0], recommended: value }],
    });
    expect(recipeSchema.safeParse(withMeasure({ amount: 1, unit: "blob", note: null })).success).toBe(false);
    expect(recipeSchema.safeParse(withMeasure({ amount: "200", unit: "g", note: null })).success).toBe(false);
  });
});

describe("ingredient rules", () => {
  it("requires at least one ingredient", () => {
    expect(checkRecipe(recipe(), PANCAKES)).toEqual(["ingredients: at least one is required"]);
  });

  it("names the ingredient and quote in the error", () => {
    expect(checkIngredient(ingredient("flour", measure(250, "g"), "200g flour"))).toEqual([
      'ingredients[0] "flour": recommended amount 250 is not in the quote "200g flour"',
    ]);
  });

  it("ignores case and whitespace in quotes", () => {
    expect(checkIngredient(ingredient("flour", measure(200, "g"), "200G  Flour"), PANCAKES)).toEqual([]);
  });

  it.each(["200g rye flour", ""])("rejects the quote %j", (sourceText) => {
    const errors = checkIngredient(ingredient("flour", measure(200, "g"), sourceText), PANCAKES);
    expect(errors).toContainEqual(expect.stringContaining("is not in the recipe"));
  });

  it("rejects a name that is not in its quote", () => {
    expect(checkIngredient(ingredient("butter", measure(200, "g"), "200g flour"))).toEqual([
      expect.stringContaining("name is not in the quote"),
    ]);
  });

  it.each([0, -1])("rejects the amount %d", (amount) => {
    expect(checkIngredient(ingredient("eggs", measure(amount), "2 eggs"))).toEqual([
      expect.stringContaining("must be greater than 0"),
    ]);
  });

  it.each([
    ["1 1/2 cups milk", 1.5],
    ["1½ cups milk", 1.5],
    ["one and a half cups milk", 1.5],
    ["1/3 cup milk", 0.33],
    ["a quarter cup milk", 0.25],
    ["half a cup milk", 0.5],
    ["a cup milk", 1],
    ["two cups milk", 2],
    [".5 cup milk", 0.5],
    ["1,000 cups milk", 1000],
  ])("reads the amount in %j", (sourceText, amount) => {
    expect(checkIngredient(ingredient("milk", measure(amount, "cup"), sourceText))).toEqual([]);
  });

  it.each([
    ["1 1/2 cups milk", 1],
    ["1 1/2 cups milk", 0.5],
    ["half a cup milk", 1],
    ["a quarter cup milk", 1],
  ])("does not read %j as %d", (sourceText, amount) => {
    expect(checkIngredient(ingredient("milk", measure(amount, "cup"), sourceText))).toEqual([
      expect.stringContaining(`amount ${amount} is not in the quote`),
    ]);
  });

  it("rejects a unit that is not in the quote", () => {
    // The "g" in "eggs" is not grams.
    expect(checkIngredient(ingredient("eggs", measure(2, "g"), "2 eggs"))).toEqual([
      expect.stringContaining('unit "g" is not in the quote'),
    ]);
  });

  it("rejects a dropped unit", () => {
    expect(checkIngredient(ingredient("flour", measure(200), "200g flour"))).toEqual([
      expect.stringContaining("unit is null"),
    ]);
  });

  it("requires a note when the amount is vague", () => {
    expect(checkIngredient(ingredient("salt", measure(null), "salt to taste"))).toEqual([
      expect.stringContaining("note must quote"),
    ]);
  });

  it("rejects a note that is not in the quote", () => {
    expect(checkIngredient(ingredient("parmesan", measure(null, null, "to taste"), "parmesan?? lots"))).toEqual([
      expect.stringContaining('note "to taste"'),
    ]);
  });

  it("checks the alternative too", () => {
    const garlic = ingredient("garlic", measure(3, "clove"), "3 cloves garlic", measure(2, "tsp"));
    expect(checkIngredient(garlic)).toEqual([
      expect.stringContaining("alternative amount 2"),
      expect.stringContaining('alternative unit "tsp"'),
    ]);
  });
});

describe("exclusions", () => {
  it.each([
    ["whole milk", "1 cup whole milk (not skim milk)", "1 cup whole milk (not skim milk)"],
    ["noodles", "1 cup no-boil noodles", "1 cup no-boil noodles"],
    ["butter", "1 cup butter", "1 cup butter but i cut it into cubes"],
    ["flour", "1 cup flour", "2 eggs\nno sugar\n1 cup flour"],
    ["cream", "1 cup cream", "the original had cream but i cut it. Update: 1 cup cream"],
  ])("keeps %s from %j", (name, sourceText, text) => {
    expect(checkIngredient(ingredient(name, measure(1, "cup"), sourceText), text)).toEqual([]);
  });
});

describe("servings and yield rules", () => {
  const checkServings = (servings: Recipe["servings"], servingsText: string) =>
    checkRecipe({ ...pancakes, servings }, `${PANCAKES} ${servingsText}`);

  it.each(["Serves four", "Serves about 4", "Servings: 4", "4 servings"])("notices %j", (text) => {
    expect(checkServings(null, text)).toEqual([expect.stringContaining("servings: is null")]);
    expect(checkServings({ min: 4, max: 4, sourceText: text }, text)).toEqual([]);
  });

  it.each(["Serve with rice", "Put in a serving dish", "Serves a crowd"])("allows null for %j", (text) => {
    expect(checkServings(null, text)).toEqual([]);
  });

  it("rejects a wrong count, a reversed range and an invented quote", () => {
    const text = "Serves 6-8";
    expect(checkServings({ min: 6, max: 10, sourceText: text }, text)).toEqual([
      expect.stringContaining("10 is not in the quote"),
    ]);
    expect(checkServings({ min: 8, max: 6, sourceText: text }, text)).toEqual([
      expect.stringContaining("min 8 is greater than max 6"),
    ]);
    expect(checkServings({ min: 4, max: 4, sourceText: "Serves 4" }, "")).toEqual([
      expect.stringContaining("is not in the recipe"),
    ]);
  });

  it("rejects a yield that is not in its quote or the recipe", () => {
    const wrongYield = { text: "24 waffles", sourceText: "Makes 12 waffles" };
    expect(checkRecipe({ ...pancakes, yield: wrongYield }, PANCAKES)).toEqual([
      expect.stringContaining("yield: sourceText"),
      expect.stringContaining('yield: "24 waffles"'),
    ]);
  });
});
