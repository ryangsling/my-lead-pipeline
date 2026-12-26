CREATE TABLE livekit_agents (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  config jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE livekit_agents ENABLE ROW LEVEL SECURITY;
