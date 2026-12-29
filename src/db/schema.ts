import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import type { Recipe } from "@/pipeline/schema";

// Haiku input costs $0.0000001 per token, so costs need more than cents.
const COST_PRECISION = { precision: 14, scale: 8, mode: "number" } as const;

export const runStatus = pgEnum("run_status", ["running", "done", "needs_review"]);
export const stepKind = pgEnum("step_kind", ["extract", "check", "repair", "retry", "audit"]);
export const stepOutcome = pgEnum("step_outcome", ["passed", "failed", "flagged"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const runs = pgTable(
  "runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    visitorId: text("visitor_id").notNull(),
    recipeLabel: text("recipe_label").notNull(),
    inputText: text("input_text").notNull(),
    model: text("model").notNull(),
    status: runStatus("status").notNull().default("running"),
    reviewReasons: jsonb("review_reasons").$type<string[]>().notNull().default([]),
    injectedFault: text("injected_fault"),
    totalCostUsd: numeric("total_cost_usd", COST_PRECISION).notNull().default(0),
    totalDurationMs: integer("total_duration_ms"),
    createdAt: createdAt(),
  },
  (table) => [index("runs_visitor_created_idx").on(table.visitorId, table.createdAt.desc())],
);

export const steps = pgTable(
  "steps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    sequence: integer("sequence").notNull(),
    attempt: integer("attempt").notNull(),
    kind: stepKind("kind").notNull(),
    injected: boolean("injected").notNull().default(false),
    prompt: text("prompt"),
    rawResponse: text("raw_response"),
    outcome: stepOutcome("outcome").notNull(),
    errors: jsonb("errors").$type<string[]>().notNull().default([]),
    fixes: jsonb("fixes").$type<string[]>().notNull().default([]),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    costUsd: numeric("cost_usd", COST_PRECISION).notNull().default(0),
    durationMs: integer("duration_ms").notNull(),
    createdAt: createdAt(),
  },
  (table) => [unique("steps_run_sequence_unique").on(table.runId, table.sequence)],
);

export const recipes = pgTable("recipes", {
  id: uuid("id").primaryKey().defaultRandom(),
  runId: uuid("run_id")
    .notNull()
    .unique("recipes_run_unique")
    .references(() => runs.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  data: jsonb("data").$type<Recipe>().notNull(),
  flags: jsonb("flags").$type<string[]>().notNull().default([]),
  createdAt: createdAt(),
});
