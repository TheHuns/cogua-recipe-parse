import { setTimeout as sleep } from "node:timers/promises";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { FaultId } from "@/constants/faults";
import { MAX_ATTEMPTS, MIN_REQUEST_TIME_MS, RETRY_DELAYS_MS, RUN_TIME_LIMIT_MS } from "@/constants/pipeline";
import { createDb, type Db } from "@/db/client";
import { startLocalDatabase } from "@/db/local";
import { createRunStore, type RunStore } from "@/db/run-store";
import type { LlmClient, LlmResult } from "@/llm/client";
import { findFixes } from "@/pipeline/check";
import { runRecipe } from "@/pipeline/run-recipe";
import type { Recipe } from "@/pipeline/schema";

vi.mock("node:timers/promises", () => ({ setTimeout: vi.fn(async () => undefined) }));

const VISITOR = "visitor-a";
const TEXT = "Eggs: 2 eggs. Serves 2.";
const COST_USD = 0.01;
const PROVIDER_ERROR = "Provider request timed out";
const OUT_OF_TIME = "run: stopped at the time limit";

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

const providerError = (retryable: boolean): LlmResult => ({
  ok: false,
  error: PROVIDER_ERROR,
  retryable,
  durationMs: 5,
});

const withAmount = (amount: number): Recipe => ({
  ...eggs,
  ingredients: [{ ...eggs.ingredients[0], recommended: { amount, unit: null, note: null } }],
});

const GOOD = answer(JSON.stringify(eggs));
const WRONG_AMOUNT = answer(JSON.stringify(withAmount(3)));
const AMOUNT_ERROR = 'ingredients[0] "eggs": recommended amount 3 is not in the quote "2 eggs"';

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

  beforeEach(() => {
    vi.mocked(sleep).mockClear();
  });

  /** Gives the results in order, then repeats the last one. */
  async function run(
    results: LlmResult | LlmResult[],
    { text = TEXT, timeLimitMs = RUN_TIME_LIMIT_MS, fault }: { text?: string; timeLimitMs?: number; fault?: FaultId } = {},
  ) {
    const queue = [results].flat();
    const complete = vi.fn<LlmClient["complete"]>(async () => (queue.length > 1 ? queue.shift()! : queue[0]));
    const onStep = vi.fn();
    const outcome = await runRecipe(
      { visitorId: VISITOR, label: "Eggs", text, model: "claude-opus-5-6", deadline: Date.now() + timeLimitMs, fault },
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
    const { saved } = await run(answer(JSON.stringify({ ...eggs, servings: null })), { text: "Eggs: 2 eggs." });
    const flags = [expect.stringContaining("servings")];

    expect(saved).toMatchObject({ status: "needs_review", reviewReasons: flags, recipe: { flags } });
    expect(saved?.steps.at(-1)).toMatchObject({ kind: "audit", outcome: "flagged", errors: flags });
  });

  it.each([
    ["a cut-off answer", answer("{", { stopReason: "max_tokens" }), 'stopped with "max_tokens"'],
    ["invalid JSON", answer("{"), "not valid JSON"],
    ["the wrong shape", answer(JSON.stringify({ ...eggs, title: 1 })), "title: "],
    ["a broken rule", answer(JSON.stringify({ ...eggs, ingredients: [] })), "at least one is required"],
  ])("stops for review after two failed repairs of %s, keeping the cost but no recipe", async (_name, result, error) => {
    const { outcome, saved, complete } = await run(result);
    const errors = [expect.stringContaining(error)];

    expect(complete).toHaveBeenCalledTimes(MAX_ATTEMPTS);
    expect(outcome.recipe).toBeNull();
    expect(saved).toMatchObject({
      status: "needs_review",
      reviewReasons: errors,
      totalCostUsd: COST_USD * MAX_ATTEMPTS,
      recipe: null,
    });
    expect(saved?.steps.at(-1)).toMatchObject({ kind: "check", outcome: "failed", errors });
  });

  it("repairs a failed answer using the recipe, the answer and the exact errors", async () => {
    const { saved, complete } = await run([WRONG_AMOUNT, GOOD]);

    expect(saved).toMatchObject({ status: "done", totalCostUsd: COST_USD * 2, recipe: { data: eggs } });
    expect(saved?.steps).toMatchObject([
      { kind: "extract", attempt: 1, outcome: "passed" },
      { kind: "check", attempt: 1, outcome: "failed", errors: [AMOUNT_ERROR], fixes: [] },
      { kind: "repair", attempt: 2, outcome: "passed" },
      { kind: "check", attempt: 2, outcome: "passed", errors: [], fixes: [AMOUNT_ERROR] },
      { kind: "audit", attempt: 2, outcome: "passed" },
    ]);

    const repairPrompt = complete.mock.calls[1][0].prompt;
    expect(repairPrompt).toContain(TEXT);
    expect(repairPrompt).toContain(JSON.stringify(withAmount(3)));
    expect(repairPrompt).toContain(AMOUNT_ERROR);
  });

  it("doesn't claim a fix when the repair is too broken to check", async () => {
    const { saved } = await run([WRONG_AMOUNT, answer("{"), GOOD]);
    const checks = saved?.steps.filter(({ kind }) => kind === "check");

    expect(checks?.map(({ fixes }) => fixes)).toEqual([[], [], ["response: is not valid JSON"]]);
  });

  it("retries a temporary provider error without using up a repair", async () => {
    const { saved } = await run([providerError(true), WRONG_AMOUNT, WRONG_AMOUNT, GOOD]);

    expect(saved?.status).toBe("done");
    expect(saved?.steps.map(({ kind, attempt, outcome }) => [kind, attempt, outcome])).toEqual([
      ["extract", 1, "failed"],
      ["retry", 1, "passed"],
      ["check", 1, "failed"],
      ["repair", 2, "passed"],
      ["check", 2, "failed"],
      ["repair", 3, "passed"],
      ["check", 3, "passed"],
      ["audit", 3, "passed"],
    ]);
  });

  it("backs off, then stops for review when the provider keeps failing", async () => {
    const { saved } = await run(providerError(true));

    expect(saved).toMatchObject({ status: "needs_review", reviewReasons: [PROVIDER_ERROR], recipe: null });
    expect(saved?.steps.map(({ kind }) => kind)).toEqual(["extract", "retry", "retry"]);
    expect(vi.mocked(sleep).mock.calls.map(([delayMs]) => delayMs)).toEqual(RETRY_DELAYS_MS);
  });

  it("stops at once on a permanent provider error", async () => {
    const { saved, complete } = await run(providerError(false));

    expect(saved).toMatchObject({ status: "needs_review", reviewReasons: [PROVIDER_ERROR] });
    expect(complete).toHaveBeenCalledOnce();
  });

  it("keeps the unfixed errors when the provider fails during a repair", async () => {
    const { saved } = await run([WRONG_AMOUNT, providerError(false)]);

    expect(saved?.reviewReasons).toEqual([AMOUNT_ERROR, PROVIDER_ERROR]);
  });

  it("sends nothing once the time limit is reached", async () => {
    const { saved, complete } = await run(GOOD, { timeLimitMs: 0 });

    expect(saved).toMatchObject({ status: "needs_review", reviewReasons: [OUT_OF_TIME], steps: [] });
    expect(complete).not.toHaveBeenCalled();
  });

  it("doesn't retry when the wait would run past the time limit", async () => {
    // Enough time for the first request, but not for the wait and a second one.
    const { saved } = await run(providerError(true), { timeLimitMs: MIN_REQUEST_TIME_MS + RETRY_DELAYS_MS[0] / 2 });

    expect(saved?.reviewReasons).toEqual([PROVIDER_ERROR, OUT_OF_TIME]);
    expect(saved?.steps).toHaveLength(1);
  });

  // The fake model always answers correctly here, so every failure comes from the injected fault.
  describe("with an injected fault", () => {
    it.each<[FaultId, string]>([
      ["bad_json", "not valid JSON"],
      ["schema_drift", "ingredients: "],
      ["bad_values", "recommended amount 9999 is not in the quote"],
    ])("repairs %s", async (fault, error) => {
      const { saved, complete } = await run(GOOD, { fault });
      const errors = [expect.stringContaining(error)];

      expect(complete).toHaveBeenCalledTimes(2);
      expect(saved).toMatchObject({
        status: "done",
        injectedFault: fault,
        totalCostUsd: COST_USD * 2,
        recipe: { data: eggs },
      });
      expect(saved?.steps).toMatchObject([
        { kind: "extract", attempt: 1, injected: true, outcome: "passed" },
        { kind: "check", attempt: 1, injected: false, outcome: "failed", errors },
        { kind: "repair", attempt: 2, injected: false, outcome: "passed" },
        { kind: "check", attempt: 2, injected: false, outcome: "passed", fixes: errors },
        { kind: "audit", attempt: 2, injected: false, outcome: "passed" },
      ]);
    });

    it("resends after provider_error without using up a repair", async () => {
      const { saved, complete } = await run(GOOD, { fault: "provider_error" });

      expect(complete).toHaveBeenCalledOnce();
      expect(saved).toMatchObject({
        status: "done",
        injectedFault: "provider_error",
        totalCostUsd: COST_USD,
        recipe: { data: eggs },
      });
      expect(saved?.steps).toMatchObject([
        { kind: "extract", attempt: 1, injected: true, outcome: "failed", errors: [expect.stringContaining("529")] },
        { kind: "retry", attempt: 1, injected: false, outcome: "passed" },
        { kind: "check", attempt: 1, injected: false, outcome: "passed" },
        { kind: "audit", attempt: 1, injected: false, outcome: "passed" },
      ]);
    });

    it("stops always_fail for review after the last attempt and saves no recipe", async () => {
      const { saved, complete } = await run(GOOD, { fault: "always_fail" });

      expect(complete).toHaveBeenCalledTimes(MAX_ATTEMPTS);
      expect(saved).toMatchObject({
        status: "needs_review",
        injectedFault: "always_fail",
        reviewReasons: [expect.stringContaining("9999")],
        totalCostUsd: COST_USD * MAX_ATTEMPTS,
        recipe: null,
      });
      expect(saved?.steps.map(({ kind, injected, outcome }) => [kind, injected, outcome])).toEqual([
        ["extract", true, "passed"],
        ["check", false, "failed"],
        ["repair", true, "passed"],
        ["check", false, "failed"],
        ["repair", true, "passed"],
        ["check", false, "failed"],
      ]);
    });
  });
});

describe("findFixes", () => {
  it("ignores renumbering when an earlier ingredient is removed", () => {
    const soda = 'ingredients[0] "soda": the recipe says to leave this out, so remove it';
    const salt = (index: number) => `ingredients[${index}] "salt": name is not in the quote "x"`;

    expect(findFixes([soda, salt(1)], { ok: false, errors: [salt(0)], reachedRules: true })).toEqual([soda]);
  });
});
