import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createDb, type Db } from "@/db/client";
import { startLocalDatabase } from "@/db/local";
import { createRunStore, type NewRun, type NewStep, type RunResult, type RunStore } from "@/db/run-store";

const VISITOR = "visitor-a";
const OTHER_VISITOR = "visitor-b";
const HAIKU_TOKEN_COST = 0.0000001;

const newRun = (visitorId = VISITOR): NewRun => ({
  visitorId,
  recipeLabel: "Pancakes",
  inputText: "200g flour",
  model: "claude-opus-5-6",
});
const newStep = (overrides: Partial<NewStep> = {}): NewStep => ({
  attempt: 1,
  kind: "extract",
  outcome: "passed",
  durationMs: 10,
  ...overrides,
});
const recipe = {
  title: "Pancakes",
  data: { title: "Pancakes", ingredients: [], servings: null, yield: null },
  flags: ["No servings"],
};

describe("run store", () => {
  let server: Awaited<ReturnType<typeof startLocalDatabase>>;
  let db: Db;
  let store: RunStore;

  const countRows = async (table: "steps" | "recipes") => {
    const result = await db.execute(sql`select 1 from ${sql.identifier(table)}`);
    return result.rows.length;
  };

  beforeAll(async () => {
    server = await startLocalDatabase();
    db = createDb(server.connectionString);
    store = createRunStore(db);
  });

  beforeEach(async () => {
    await db.execute(sql`truncate runs cascade`);
  });

  afterAll(async () => {
    await db?.$client.end();
    await server?.stop();
  });

  it("saves a run with ordered steps, summed cost and its recipe", async () => {
    const run = await store.createRun(newRun());
    expect(run.status).toBe("running");

    await store.addStep(run.id, newStep({ costUsd: HAIKU_TOKEN_COST }));
    await store.addStep(run.id, newStep({ kind: "check", outcome: "failed", errors: ["Bad unit"] }));
    await store.addStep(run.id, newStep({ kind: "repair", attempt: 2, costUsd: 0.02 }));
    await store.finishRun(run.id, {
      status: "needs_review",
      reviewReasons: ["No servings"],
      totalDurationMs: 30,
      recipe,
    });

    const saved = await store.getRun(VISITOR, run.id);
    expect(saved).toMatchObject({
      status: "needs_review",
      reviewReasons: ["No servings"],
      totalDurationMs: 30,
      recipe,
    });
    expect(saved?.steps.map((step) => [step.sequence, step.kind])).toEqual([
      [1, "extract"],
      [2, "check"],
      [3, "repair"],
    ]);
    expect(saved?.steps[1]?.errors).toEqual(["Bad unit"]);
    expect(saved?.totalCostUsd).toBeCloseTo(0.0200001, 8);
  });

  it("finishes a run without a recipe", async () => {
    const run = await store.createRun(newRun());
    await store.finishRun(run.id, { status: "needs_review", reviewReasons: ["Repairs failed"], totalDurationMs: 5 });

    expect((await store.getRun(VISITOR, run.id))?.recipe).toBeNull();
  });

  it("refuses to finish a run twice", async () => {
    const run = await store.createRun(newRun());
    const result: RunResult = { status: "done", reviewReasons: [], totalDurationMs: 5 };
    await store.finishRun(run.id, result);

    await expect(store.finishRun(run.id, result)).rejects.toThrow("already finished");
  });

  it("keeps parallel runs separate", async () => {
    const created = await Promise.all([1, 2, 3].map(() => store.createRun(newRun())));
    await Promise.all(
      created.map(async (run) => {
        await store.addStep(run.id, newStep({ costUsd: 0.01 }));
        await store.finishRun(run.id, { status: "done", reviewReasons: [], totalDurationMs: 5, recipe });
      }),
    );

    const saved = await store.listRuns(VISITOR);
    expect(saved.map((run) => [run.status, run.totalCostUsd])).toEqual(Array(3).fill(["done", 0.01]));
  });

  it("hides runs from other visitors and unknown ids", async () => {
    const run = await store.createRun(newRun());

    expect(await store.getRun(OTHER_VISITOR, run.id)).toBeNull();
    expect(await store.getRun(VISITOR, randomUUID())).toBeNull();
    expect(await store.listRuns(OTHER_VISITOR)).toEqual([]);
  });

  it("clears only this visitor's runs, with their steps and recipes", async () => {
    for (const visitorId of [VISITOR, OTHER_VISITOR]) {
      const run = await store.createRun(newRun(visitorId));
      await store.addStep(run.id, newStep());
      await store.finishRun(run.id, { status: "done", reviewReasons: [], totalDurationMs: 5, recipe });
    }

    expect(await store.deleteRuns(VISITOR)).toBe(1);
    expect(await store.listRuns(VISITOR)).toEqual([]);
    expect(await store.listRuns(OTHER_VISITOR)).toHaveLength(1);
    expect([await countRows("steps"), await countRows("recipes")]).toEqual([1, 1]);
  });
});
