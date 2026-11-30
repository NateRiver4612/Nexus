--> Removed enum values and new NOT NULL columns make existing rows invalid, so
--> clear the affected rows before the type and column changes below.
DELETE FROM "deliverables_projects_assignment";--> statement-breakpoint
DELETE FROM "deliverables";--> statement-breakpoint
UPDATE "project_onboarding" SET "step_data" = "step_data" - 'step4' WHERE "onboarding_status" <> 'completed' AND "step_data" ? 'step4';--> statement-breakpoint
DELETE FROM "projects" WHERE "project_category" IN ('marketing', 'finance');--> statement-breakpoint
ALTER TYPE "public"."ai_task" ADD VALUE 'deliverable-suggestion';--> statement-breakpoint
ALTER TYPE "public"."ai_run_stage" ADD VALUE 'suggesting_deliverables' BEFORE 'gathering_context';--> statement-breakpoint
ALTER TABLE "deliverables" DROP CONSTRAINT "deliverables_created_by_users_id_fk";--> statement-breakpoint
ALTER TABLE "deliverables" DROP COLUMN "is_custom";--> statement-breakpoint
ALTER TABLE "deliverables" DROP COLUMN "is_system";--> statement-breakpoint
ALTER TABLE "deliverables" DROP COLUMN "created_by";--> statement-breakpoint
ALTER TABLE "deliverables" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."deliverable_kind";--> statement-breakpoint
CREATE TYPE "public"."deliverable_kind" AS ENUM('report', 'study_guide', 'diagram', 'code');--> statement-breakpoint
ALTER TABLE "deliverables" ALTER COLUMN "kind" SET DATA TYPE "public"."deliverable_kind" USING "kind"::"public"."deliverable_kind";--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "project_category" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."project_category";--> statement-breakpoint
CREATE TYPE "public"."project_category" AS ENUM('engineering', 'research', 'personal');--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "project_category" SET DATA TYPE "public"."project_category" USING "project_category"::"public"."project_category";--> statement-breakpoint
ALTER TABLE "deliverables" ALTER COLUMN "project_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "deliverables" ADD COLUMN "category" "project_category" NOT NULL;--> statement-breakpoint
ALTER TABLE "deliverables" ADD COLUMN "description" text NOT NULL;--> statement-breakpoint
ALTER TABLE "project_onboarding" ADD COLUMN "deliverable_run" uuid;--> statement-breakpoint
ALTER TABLE "project_onboarding" ADD CONSTRAINT "project_onboarding_deliverable_run_ai_runs_id_fk" FOREIGN KEY ("deliverable_run") REFERENCES "public"."ai_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "deliverables_project_name_unique_idx" ON "deliverables" USING btree ("project_id","name");
