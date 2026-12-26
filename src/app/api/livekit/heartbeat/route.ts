import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { livekitCalls } from "@/lib/db/schema";
import { authenticate, dispatch } from "@/lib/livekit/auth";
import { session } from "@/lib/livekit/config";

export async function POST(request: Request) {
  const parsed = dispatch.safeParse(await authenticate(request));
  if (!parsed.success) return new Response(null, {status:401});
  const { workspaceId, callId } = parsed.data;
  const call = await session(workspaceId, callId);
  if (!call || call.endedAt) return new Response(null, {status:403});
  await db.update(livekitCalls).set({heartbeatAt:new Date()})
    .where(and(eq(livekitCalls.workspaceId,workspaceId),eq(livekitCalls.conversationId,call.id)));
  return Response.json({ok:true});
}
