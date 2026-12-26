CREATE TABLE livekit_calls (
  conversation_id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  settings jsonb NOT NULL,
  heartbeat_at timestamptz,
  telemetry jsonb,
  audio_encrypted text,
  deleted_at timestamptz,
  FOREIGN KEY (workspace_id, conversation_id) REFERENCES conversations(workspace_id, id) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE livekit_calls ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE INDEX livekit_calls_activity ON livekit_calls(workspace_id, heartbeat_at DESC);
