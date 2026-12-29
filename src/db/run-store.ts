import { and, asc, desc, eq, sql } from "drizzle-orm";

import type { Db } from "@/db/client";
import { recipes, runs, steps } from "@/db/schema";

export type Run = typeof runs.$inferSelect;
export type Step = typeof steps.$inferSelect;
export type SavedRecipe = typeof recipes.$inferSelect;
export type RunDetails = Run & { steps: Step[]; recipe: SavedRecipe | null };

export type NewRun = Pick<
  typeof runs.$inferInsert,
  "visitorId" | "recipeLabel" | "inputText" | "model" | "injectedFault"
>;
export type NewStep = Omit<typeof steps.$inferInsert, "id" | "runId" | "sequence" | "createdAt">;
export type RunResult = {
  status: Exclude<Run["status"], "running">;
  reviewReasons: string[];
  totalDurationMs: number;
  /** Only validated data. Leave out when the run never produced any. */
  recipe?: Pick<typeof recipes.$inferInsert, "title" | "data" | "flags">;
};

export type RunStore = ReturnType<typeof createRunStore>;

export function createRunStore(db: Db) {
  async function createRun(run: NewRun): Promise<Run> {
    const [created] = await db.insert(runs).values(run).returning();
    return created;
  }

  async function addStep(runId: string, step: NewStep): Promise<Step> {
    const nextSequence = sql`(select coalesce(max(${steps.sequence}), 0) + 1 from ${steps} where ${steps.runId} = ${runId})`;
    const [created] = await db
      .insert(steps)
      .values({ ...step, runId, sequence: nextSequence })
      .returning();
    return created;
  }

  /** Saves the outcome and recipe together. The total cost is the sum of the logged steps. */
  async function finishRun(runId: string, { recipe, ...result }: RunResult): Promise<Run> {
    return db.transaction(async (tx) => {
      const totalCostUsd = sql`(select coalesce(sum(${steps.costUsd}), 0) from ${steps} where ${steps.runId} = ${runId})`;
      const [finished] = await tx
        .update(runs)
        .set({ ...result, totalCostUsd })
        .where(and(eq(runs.id, runId), eq(runs.status, "running")))
        .returning();
      if (!finished) throw new Error(`Run ${runId} is missing or already finished`);

      if (recipe) await tx.insert(recipes).values({ ...recipe, runId });
      return finished;
    });
  }

  async function listRuns(visitorId: string): Promise<Run[]> {
    return db.select().from(runs).where(eq(runs.visitorId, visitorId)).orderBy(desc(runs.createdAt));
  }

  /** Returns null for an unknown run and for another visitor's run. */
  async function getRun(visitorId: string, runId: string): Promise<RunDetails | null> {
    const [run] = await db
      .select()
      .from(runs)
      .where(and(eq(runs.id, runId), eq(runs.visitorId, visitorId)));
    if (!run) return null;

    const runSteps = await db
      .select()
      .from(steps)
      .where(eq(steps.runId, runId))
      .orderBy(asc(steps.sequence));
    const [recipe] = await db.select().from(recipes).where(eq(recipes.runId, runId));

    return { ...run, steps: runSteps, recipe: recipe ?? null };
  }

  /** Steps and recipes go too, through the foreign keys. Returns how many runs were deleted. */
  async function deleteRuns(visitorId: string): Promise<number> {
    const deleted = await db
      .delete(runs)
      .where(eq(runs.visitorId, visitorId))
      .returning({ id: runs.id });
    return deleted.length;
  }

  return { createRun, addStep, finishRun, listRuns, getRun, deleteRuns };
}
