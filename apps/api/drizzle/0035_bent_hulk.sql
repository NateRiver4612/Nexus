-- The artifact-generation run/stage values are removed below; clean up rows that still use them
-- (never produced by shipped code) so the enum recreate can cast without error.
DELETE FROM "ai_run_stages" WHERE "stage" IN ('drafting_artifact', 'rendering_artifact', 'saving_artifact');--> statement-breakpoint
UPDATE "ai_runs" SET "stage" = NULL WHERE "stage" IN ('drafting_artifact', 'rendering_artifact', 'saving_artifact');--> statement-breakpoint
DELETE FROM "ai_runs" WHERE "ai_task" = 'artifact-generation';--> statement-breakpoint
ALTER TABLE "ai_runs" ALTER COLUMN "ai_task" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."ai_task";--> statement-breakpoint
CREATE TYPE "public"."ai_task" AS ENUM('rewrite', 'summarize', 'classify', 'project-chat', 'kickoff', 'research', 'project-health', 'deliverable-suggestion');--> statement-breakpoint
ALTER TABLE "ai_runs" ALTER COLUMN "ai_task" SET DATA TYPE "public"."ai_task" USING "ai_task"::"public"."ai_task";--> statement-breakpoint
ALTER TABLE "ai_run_stages" ALTER COLUMN "stage" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "ai_runs" ALTER COLUMN "stage" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."ai_run_stage";--> statement-breakpoint
CREATE TYPE "public"."ai_run_stage" AS ENUM('researching', 'drafting_milestones', 'drafting_summary', 'suggesting_deliverables', 'gathering_context', 'analyzing_project', 'retrying');--> statement-breakpoint
ALTER TABLE "ai_run_stages" ALTER COLUMN "stage" SET DATA TYPE "public"."ai_run_stage" USING "stage"::"public"."ai_run_stage";--> statement-breakpoint
ALTER TABLE "ai_runs" ALTER COLUMN "stage" SET DATA TYPE "public"."ai_run_stage" USING "stage"::"public"."ai_run_stage";--> statement-breakpoint
ALTER TABLE "artifacts" ALTER COLUMN "conversation_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "artifacts" ADD COLUMN "deliverable_id" uuid;--> statement-breakpoint
ALTER TABLE "artifacts" ADD CONSTRAINT "artifacts_deliverable_id_deliverables_id_fk" FOREIGN KEY ("deliverable_id") REFERENCES "public"."deliverables"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "artifacts_deliverable_id_unique_idx" ON "artifacts" USING btree ("deliverable_id");--> statement-breakpoint
ALTER TABLE "artifacts" ADD CONSTRAINT "artifacts_conversation_or_deliverable_check" CHECK ("artifacts"."conversation_id" is not null or "artifacts"."deliverable_id" is not null);