CREATE TABLE cartesia_agents (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  agent_id text NOT NULL UNIQUE,
  signing_secret_encrypted text NOT NULL,
  tool_token_encrypted text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  confirmed_services uuid[] NOT NULL DEFAULT '{}',
  tested_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE cartesia_agents ENABLE ROW LEVEL SECURITY;
