CREATE TABLE "ai_run_evaluations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ai_run_id" uuid NOT NULL,
	"judge_provider" varchar(32) NOT NULL,
	"judge_model" varchar(128) NOT NULL,
	"rubric_version" varchar(32) NOT NULL,
	"brief" jsonb NOT NULL,
	"findings" jsonb NOT NULL,
	"passed" integer NOT NULL,
	"blockers" integer NOT NULL,
	"human_review" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_run_evaluations" ADD CONSTRAINT "ai_run_evaluations_ai_run_id_ai_runs_id_fk" FOREIGN KEY ("ai_run_id") REFERENCES "public"."ai_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ai_run_evaluations_run_judge_rubric_idx" ON "ai_run_evaluations" USING btree ("ai_run_id","judge_provider","judge_model","rubric_version");