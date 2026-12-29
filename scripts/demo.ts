import { existsSync } from "node:fs";
import { parseArgs } from "node:util";

import { DEFAULT_DEMO_FAULT, FAULT_IDS, type FaultId } from "@/constants/faults";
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
const INJECTED_LABEL = "[injected]";
/** Passes every check when nothing is injected, so any failure comes from the fault. */
const FAULT_RECIPE = SAMPLE_RECIPES.chili;
const STATUS_LABELS: Record<Run["status"], string> = {
  running: "RUNNING",
  done: "DONE",
  needs_review: "NEEDS A LOOK",
};

const isModelId = (value: string): value is ModelId => MODEL_IDS.some((id) => id === value);
const isFaultId = (value: string): value is FaultId => FAULT_IDS.some((id) => id === value);
const formatCost = (costUsd: number) => `$${costUsd.toFixed(COST_DECIMALS)}`;

const formatLabel = (label: string, fault?: string | null) =>
  fault ? `${label} ${INJECTED_LABEL} ${fault}` : label;

function parseModel(value: string): ModelId {
  if (isModelId(value)) return value;
  throw new Error(`Unknown model "${value}". Use one of: ${MODEL_IDS.join(", ")}`);
}

function parseFault(value: string): FaultId {
  if (isFaultId(value)) return value;
  throw new Error(`Unknown fault "${value}". Use one of: ${FAULT_IDS.join(", ")}`);
}

function readOptions(): { model: ModelId; faults: readonly FaultId[] } {
  const { values } = parseArgs({
    options: {
      model: { type: "string", default: DEFAULT_MODEL },
      inject: { type: "string", default: DEFAULT_DEMO_FAULT },
      "all-faults": { type: "boolean", default: false },
    },
  });
  const fault = parseFault(values.inject);
  return { model: parseModel(values.model), faults: values["all-faults"] ? FAULT_IDS : [fault] };
}

function formatMeasure({ amount, unit, note }: Measure): string {
  const quantity = [amount, unit].filter((part) => part !== null).join(" ");
  if (!note || note === quantity) return quantity;
  return quantity ? `${quantity} (${note})` : note;
}

function printStep({ sequence, kind, injected, outcome, errors, fixes, tokensIn, tokensOut, costUsd, durationMs }: Step) {
  const usage = tokensIn > 0 ? `  ${tokensIn} in / ${tokensOut} out  ${formatCost(costUsd)}` : "";
  const label = injected ? `  ${INJECTED_LABEL}` : "";
  console.log(`  ${sequence}. ${kind.padEnd(7)} ${outcome.padEnd(7)} ${durationMs}ms${usage}${label}`);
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
  runs.forEach(({ recipeLabel, injectedFault, status, totalCostUsd, reviewReasons }) => {
    console.log(`  ${STATUS_LABELS[status].padEnd(12)} ${formatLabel(recipeLabel, injectedFault)}  ${formatCost(totalCostUsd)}`);
    reviewReasons.forEach((reason) => console.log(`       - ${reason}`));
  });
  console.log(`  Total cost: ${formatCost(runs.reduce((total, run) => total + run.totalCostUsd, 0))}`);
}

type DemoRecipe = { label: string; text: string; fault?: FaultId };

async function runDemo(recipes: DemoRecipe[], model: ModelId, dependencies: RunDependencies) {
  const runs: Run[] = [];
  for (const { label, text, fault } of recipes) {
    console.log(`\n${formatLabel(label, fault)}`);
    const deadline = Date.now() + RUN_TIME_LIMIT_MS;
    const { run, recipe } = await runRecipe(
      { visitorId: CLI_VISITOR_ID, label, text, model, deadline, fault },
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
  const { model, faults } = readOptions();
  const faultRuns = faults.map((fault) => ({ ...FAULT_RECIPE, fault }));
  const recipes = [...Object.values(SAMPLE_RECIPES), ...faultRuns];
  const llm = getLlmClient();

  console.log(`Model: ${model}`);
  const database = await startLocalDatabase();
  const db = createDb(database.connectionString);
  try {
    printSummary(await runDemo(recipes, model, { llm, store: createRunStore(db), onStep: printStep }));
  } finally {
    await db.$client.end();
    await database.stop();
  }
}

main().catch((error) => {
  console.error("Demo failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
