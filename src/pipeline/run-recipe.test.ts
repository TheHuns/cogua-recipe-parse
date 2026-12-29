import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { RUN_TIME_LIMIT_MS } from "@/constants/pipeline";
import { createDb, type Db } from "@/db/client";
import { startLocalDatabase } from "@/db/local";
import { createRunStore, type RunStore } from "@/db/run-store";
import type { LlmResult } from "@/llm/client";
import { runRecipe } from "@/pipeline/run-recipe";
import type { Recipe } from "@/pipeline/schema";

const VISITOR = "visitor-a";
const TEXT = "Eggs: 2 eggs. Serves 2.";
const COST_USD = 0.01;

const eggs: Recipe = {
  title: "Eggs",
  ingredients: [
    {
      name: "eggs",
      recommended: { amount: 2, unit: null, note: null },
      alternative: null,
      sourceText: "2 eggs",
    },
  ],
  servings: { min: 2, max: 2, sourceText: "Serves 2" },
  yield: null,
};

const answer = (text: string, overrides: object = {}): LlmResult => ({
  ok: true,
  text,
  stopReason: "end_turn",
  tokensIn: 100,
  tokensOut: 50,
  costUsd: COST_USD,
  durationMs: 5,
  ...overrides,
});

describe("runRecipe", () => {
  let server: Awaited<ReturnType<typeof startLocalDatabase>>;
  let db: Db;
  let store: RunStore;

  beforeAll(async () => {
    server = await startLocalDatabase();
    db = createDb(server.connectionString);
    store = createRunStore(db);
  });

  afterAll(async () => {
    await db?.$client.end();
    await server?.stop();
  });

  async function run(result: LlmResult, text = TEXT) {
    const complete = vi.fn(async () => result);
    const onStep = vi.fn();
    const outcome = await runRecipe(
      { visitorId: VISITOR, label: "Eggs", text, model: "claude-opus-5-6", deadline: Date.now() + RUN_TIME_LIMIT_MS },
      { llm: { complete }, store, onStep },
    );
    const saved = await store.getRun(VISITOR, outcome.run.id);
    return { outcome, saved, complete, onStep };
  }

  it("extracts, checks, audits and saves a clean recipe", async () => {
    const { outcome, saved, complete, onStep } = await run(answer(JSON.stringify(eggs)));

    expect(outcome).toMatchObject({ run: { status: "done", reviewReasons: [] }, recipe: eggs });
    expect(saved).toMatchObject({ status: "done", totalCostUsd: COST_USD, recipe: { data: eggs, flags: [] } });
    expect(saved?.steps.map(({ kind, outcome }) => [kind, outcome])).toEqual([
      ["extract", "passed"],
      ["check", "passed"],
      ["audit", "passed"],
    ]);
    expect(saved?.steps[0]).toMatchObject({ rawResponse: JSON.stringify(eggs), prompt: expect.stringContaining(TEXT) });
    expect(onStep.mock.calls.map(([step]) => step)).toEqual(saved?.steps);
    expect(complete).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ model: "claude-opus-5-6", prompt: expect.stringContaining(TEXT) }),
    );
  });

  it("saves a flagged recipe for review", async () => {
    const { saved } = await run(answer(JSON.stringify({ ...eggs, servings: null })), "Eggs: 2 eggs.");
    const flags = [expect.stringContaining("servings")];

    expect(saved).toMatchObject({ status: "needs_review", reviewReasons: flags, recipe: { flags } });
    expect(saved?.steps.at(-1)).toMatchObject({ kind: "audit", outcome: "flagged", errors: flags });
  });

  it.each([
    ["a cut-off answer", answer("{", { stopReason: "max_tokens" }), 'stopped with "max_tokens"'],
    ["invalid JSON", answer("{"), "not valid JSON"],
    ["the wrong shape", answer(JSON.stringify({ ...eggs, title: 1 })), "title: "],
    ["a broken rule", answer(JSON.stringify({ ...eggs, ingredients: [] })), "at least one is required"],
  ])("stops for review on %s, keeping the cost but no recipe", async (_name, result, error) => {
    const { outcome, saved } = await run(result);
    const errors = [expect.stringContaining(error)];

    expect(outcome.recipe).toBeNull();
    expect(saved).toMatchObject({
      status: "needs_review",
      reviewReasons: errors,
      totalCostUsd: COST_USD,
      recipe: null,
    });
    expect(saved?.steps.at(-1)).toMatchObject({ kind: "check", outcome: "failed", errors });
  });

  it("stops for review when the provider fails", async () => {
    const error = "Provider request timed out";
    const { saved } = await run({ ok: false, error, retryable: true, durationMs: 5 });

    expect(saved).toMatchObject({ status: "needs_review", reviewReasons: [error], recipe: null });
    expect(saved?.steps).toMatchObject([{ kind: "extract", outcome: "failed", errors: [error] }]);
  });
});
