import { z } from "zod";

import { UNITS } from "@/constants/units";

// Shape only. Checks on the values live in rules.ts, so their errors can quote the recipe.
export const measureSchema = z.object({
  amount: z.number().nullable(),
  unit: z.enum(UNITS).nullable(),
  note: z.string().nullable(),
});

export const ingredientSchema = z.object({
  name: z.string(),
  recommended: measureSchema,
  alternative: measureSchema.nullable(),
  sourceText: z.string(),
});

export const servingsSchema = z.object({
  min: z.number(),
  max: z.number(),
  sourceText: z.string(),
});

export const yieldSchema = z.object({
  text: z.string(),
  sourceText: z.string(),
});

export const recipeSchema = z.object({
  title: z.string(),
  ingredients: z.array(ingredientSchema),
  servings: servingsSchema.nullable(),
  yield: yieldSchema.nullable(),
});

export type Measure = z.infer<typeof measureSchema>;
export type Ingredient = z.infer<typeof ingredientSchema>;
export type Recipe = z.infer<typeof recipeSchema>;
