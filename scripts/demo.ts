import { existsSync } from "node:fs";
import { parseArgs } from "node:util";

import { DEFAULT_MODEL, MODEL_IDS, type ModelId } from "@/constants/models";
import { RUN_TIME_LIMIT_MS } from "@/constants/pipeline";
import { SAMPLE_RECIPES } from "@/constants/recipes";
import { createDb } from "@/db/client";
import { startLocalDatabase } from "@/db/local";
import { createRunStore, type Run, type Step } from "@/db/run-store";
import { getLlmClient } from "@/llm";
import { runRecipe, type RunDependencies } from "@/pipeline/run-recipe";
import type { Measure, Recipe } from "@/pipeline/schema";

const ENV_FILE = ".env";
const CLI_VISITOR_ID = "cli";
const COST_DECIMALS = 6;
const STATUS_LABELS: Record<Run["status"], string> = {
  running: "RUNNING",
  done: "DONE",
  needs_review: "NEEDS A LOOK",
};

const isModelId = (value: string): value is ModelId => MODEL_IDS.some((id) => id === value);
const formatCost = (costUsd: number) => `$${costUsd.toFixed(COST_DECIMALS)}`;

function readModel(): ModelId {
  const { values } = parseArgs({ options: { model: { type: "string", default: DEFAULT_MODEL } } });
  if (isModelId(values.model)) return values.model;
  throw new Error(`Unknown model "${values.model}". Use one of: ${MODEL_IDS.join(", ")}`);
}

function formatMeasure({ amount, unit, note }: Measure): string {
  const quantity = [amount, unit].filter((part) => part !== null).join(" ");
  if (!note || note === quantity) return quantity;
  return quantity ? `${quantity} (${note})` : note;
}

function printStep({ sequence, kind, outcome, errors, fixes, tokensIn, tokensOut, costUsd, durationMs }: Step) {
  const usage = tokensIn > 0 ? `  ${tokensIn} in / ${tokensOut} out  ${formatCost(costUsd)}` : "";
  console.log(`  ${sequence}. ${kind.padEnd(7)} ${outcome.padEnd(7)} ${durationMs}ms${usage}`);
  fixes.forEach((fix) => console.log(`       + fixed: ${fix}`));
  errors.forEach((error) => console.log(`       - ${error}`));
}

function printRecipe({ ingredients, servings, yield: recipeYield }: Recipe) {
  ingredients.forEach(({ name, recommended, alternative, sourceText }) => {
    const alternativeText = alternative ? `, or ${formatMeasure(alternative)}` : "";
    console.log(`     ${name}: ${formatMeasure(recommended)}${alternativeText}  <- "${sourceText}"`);
  });
  if (servings) console.log(`     Servings: ${servings.min}-${servings.max}`);
  if (recipeYield) console.log(`     Yield: ${recipeYield.text}`);
}

function printSummary(runs: Run[]) {
  console.log("\nSummary");
  runs.forEach(({ recipeLabel, status, totalCostUsd, reviewReasons }) => {
    console.log(`  ${STATUS_LABELS[status].padEnd(12)} ${recipeLabel}  ${formatCost(totalCostUsd)}`);
    reviewReasons.forEach((reason) => console.log(`       - ${reason}`));
  });
  console.log(`  Total cost: ${formatCost(runs.reduce((total, run) => total + run.totalCostUsd, 0))}`);
}

async function runSamples(model: ModelId, dependencies: RunDependencies) {
  const runs: Run[] = [];
  for (const { label, text } of Object.values(SAMPLE_RECIPES)) {
    console.log(`\n${label}`);
    const deadline = Date.now() + RUN_TIME_LIMIT_MS;
    const { run, recipe } = await runRecipe(
      { visitorId: CLI_VISITOR_ID, label, text, model, deadline },
      dependencies,
    );
    console.log(`  => ${STATUS_LABELS[run.status]}  ${formatCost(run.totalCostUsd)}`);
    if (recipe) printRecipe(recipe);
    runs.push(run);
  }
  return runs;
}

async function main() {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  const model = readModel();
  const llm = getLlmClient();

  console.log(`Model: ${model}`);
  const database = await startLocalDatabase();
  const db = createDb(database.connectionString);
  try {
    printSummary(await runSamples(model, { llm, store: createRunStore(db), onStep: printStep }));
  } finally {
    await db.$client.end();
    await database.stop();
  }
}

main().catch((error) => {
  console.error("Demo failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
