ALTER TABLE services ADD COLUMN request_only boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE services ALTER COLUMN request_only SET DEFAULT true;
