CREATE TABLE "artifact_folders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" varchar(255) NOT NULL,
	"slug" varchar(120) NOT NULL,
	"color" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "artifact_refinements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"artifact_id" uuid NOT NULL,
	"base_version" integer NOT NULL,
	"instruction" text NOT NULL,
	"content" text NOT NULL,
	"mime_type" varchar(128) NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "artifacts" ADD COLUMN "folder_id" uuid;--> statement-breakpoint
ALTER TABLE "artifacts" ADD COLUMN "milestone_id" uuid;--> statement-breakpoint
ALTER TABLE "artifacts" ADD COLUMN "task_id" uuid;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "task_id" uuid;--> statement-breakpoint
ALTER TABLE "artifact_folders" ADD CONSTRAINT "artifact_folders_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_refinements" ADD CONSTRAINT "artifact_refinements_artifact_id_artifacts_id_fk" FOREIGN KEY ("artifact_id") REFERENCES "public"."artifacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifact_refinements" ADD CONSTRAINT "artifact_refinements_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "artifact_folders_project_slug_unique_idx" ON "artifact_folders" USING btree ("project_id","slug");--> statement-breakpoint
CREATE INDEX "artifact_folders_project_idx" ON "artifact_folders" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "artifact_refinements_artifact_unique_idx" ON "artifact_refinements" USING btree ("artifact_id");--> statement-breakpoint
ALTER TABLE "artifacts" ADD CONSTRAINT "artifacts_folder_id_artifact_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."artifact_folders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifacts" ADD CONSTRAINT "artifacts_milestone_id_milestones_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."milestones"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artifacts" ADD CONSTRAINT "artifacts_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "artifacts_folder_idx" ON "artifacts" USING btree ("folder_id");--> statement-breakpoint
CREATE INDEX "artifacts_milestone_idx" ON "artifacts" USING btree ("milestone_id");--> statement-breakpoint
CREATE INDEX "conversations_task_idx" ON "conversations" USING btree ("task_id");