ALTER TABLE "jobs" ADD COLUMN "follow_up" text DEFAULT 'new' NOT NULL,
  ADD COLUMN "assigned_to" text,
  ADD CONSTRAINT "jobs_follow_up_check" CHECK ("follow_up" in ('new', 'called_back', 'lost'));
--> statement-breakpoint
CREATE INDEX "jobs_workspace_follow_up" ON "jobs" ("workspace_id", "follow_up", "created_at");
