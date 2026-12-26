import { sql } from "drizzle-orm";
import type { PrivacyTransaction } from "@/lib/privacy/scope";

// Serialize different tool IDs and finalization without holding a row lock
// that would block the shared runner's independent database transactions.
export async function lockCall(tx: PrivacyTransaction, workspaceId: string, callId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${workspaceId + ":" + callId}::text, 231))`);
}
