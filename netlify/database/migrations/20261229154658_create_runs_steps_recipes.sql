CREATE TYPE "public"."run_status" AS ENUM('running', 'done', 'needs_review');--> statement-breakpoint
CREATE TYPE "public"."step_kind" AS ENUM('extract', 'check', 'repair', 'retry', 'audit');--> statement-breakpoint
CREATE TYPE "public"."step_outcome" AS ENUM('passed', 'failed', 'flagged');--> statement-breakpoint
CREATE TABLE "recipes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"title" text NOT NULL,
	"data" jsonb NOT NULL,
	"flags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recipes_run_unique" UNIQUE("run_id")
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visitor_id" text NOT NULL,
	"recipe_label" text NOT NULL,
	"input_text" text NOT NULL,
	"model" text NOT NULL,
	"status" "run_status" DEFAULT 'running' NOT NULL,
	"review_reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"injected_fault" text,
	"total_cost_usd" numeric(14, 8) DEFAULT 0 NOT NULL,
	"total_duration_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"attempt" integer NOT NULL,
	"kind" "step_kind" NOT NULL,
	"injected" boolean DEFAULT false NOT NULL,
	"prompt" text,
	"raw_response" text,
	"outcome" "step_outcome" NOT NULL,
	"errors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"fixes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tokens_in" integer DEFAULT 0 NOT NULL,
	"tokens_out" integer DEFAULT 0 NOT NULL,
	"cost_usd" numeric(14, 8) DEFAULT 0 NOT NULL,
	"duration_ms" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "steps_run_sequence_unique" UNIQUE("run_id","sequence")
);
--> statement-breakpoint
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "steps" ADD CONSTRAINT "steps_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "runs_visitor_created_idx" ON "runs" USING btree ("visitor_id","created_at" DESC NULLS LAST);