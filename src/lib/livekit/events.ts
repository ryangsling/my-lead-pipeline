import { db } from "@/lib/db/client";
import { webhookEvents } from "@/lib/db/schema";

export async function logEvent(workspaceId: string, callId: string, externalId: string, eventType: string, error: string | null) {
  await db.insert(webhookEvents).values({
    workspaceId, callId: "livekit:" + callId, source:"livekit", externalId, eventType,
    raw: { eventType }, error, status: error ? "invalid" : "succeeded", attempts:1,
    nextAttemptAt:null, processedAt:new Date(),
  }).onConflictDoNothing();
}
