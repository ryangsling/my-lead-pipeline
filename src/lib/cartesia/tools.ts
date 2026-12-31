import { reviewTool } from "./review";
import { createHash, timingSafeEqual } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { decrypt } from "@/lib/crypto";
import { db } from "@/lib/db/client";
import { conversations } from "@/lib/db/schema";
import { bookingNotificationKey } from "@/lib/notifications/events";
import { deliverNotifications, queuedNotifications } from "@/lib/notifications/send";
import { lockPrivacy } from "@/lib/privacy/scope";
import { lockCall } from "@/lib/voice/lock";
import { executeVoiceTool, voiceTool } from "@/lib/voice/tools";
import { binding, callId } from "./binding";

export async function handleTool(request: Request, agent: string, name: string, defer: (fn: () => Promise<void>) => void) {
  const call = callId.safeParse(request.headers.get("x-cartesia-call-id"));
  const token = Buffer.from(request.headers.get("x-hub-token") ?? "");
  if (!call.success || request.headers.get("x-cartesia-agent-id") !== agent || !token.length)
    return new Response(null, { status: 401 });
  const row = await binding(agent);
  if (!row?.agent.enabled) return new Response(null, { status: 403 });
  const expected = Buffer.from(decrypt(row.agent.toolTokenEncrypted));
  if (token.length !== expected.length || !timingSafeEqual(token, expected)) return new Response(null, { status: 401 });

  const raw = await request.text();
  if (raw.length > 8192) return new Response(null, { status: 413 });
  let args: unknown;
  try { args = JSON.parse(raw); } catch { return new Response(null, { status: 400 }); }

  const { agent: { workspaceId, confirmedServices }, ...workspace } = row;
  const externalId = "cartesia:" + call.data;
  const response = await db.transaction(async tx => {
    await lockPrivacy(tx, workspaceId);
    await lockCall(tx, workspaceId, externalId);
    const [conversation] = await tx.select({ id: conversations.id, endedAt: conversations.endedAt, outcome: conversations.outcome })
      .from(conversations).where(and(eq(conversations.workspaceId, workspaceId),
        eq(conversations.externalId, externalId), eq(conversations.channel, "phone"),
        gt(conversations.startedAt, new Date(Date.now() - 30 * 60000))));
    if (row.agent.spokenReview) {
      if (!conversation || !["check_service", "review_request"].includes(name)) return new Response(null, { status: 403 });
      if (conversation.endedAt) return new Response(null, { status: 409 });
      return reviewTool(tx, { ...workspace, workspaceId }, externalId, name, args);
    }
    const tool = voiceTool.safeParse({ name, args });
    if (!tool.success) return Response.json({ error: "Check the required fields and confirmation." }, { status: 400 });
    const window = name === "check_availability" ? Math.floor(Date.now() / 60000) : 0;
    const toolCallId = createHash("sha256").update(JSON.stringify([tool.data, window])).digest("hex");
    return executeVoiceTool(tx, { workspaceId, callId: externalId, toolCallId }, conversation, tool.data,
      { channel: "phone", workspace, confirmedServices, defer });
  });
  if (response.ok && name === "book_appointment") {
    const id = (await response.clone().json()).data?.appointmentId;
    if (id) defer(async () => {
      await deliverNotifications(await queuedNotifications(workspaceId, bookingNotificationKey(id)));
    });
  }
  return response;
}
