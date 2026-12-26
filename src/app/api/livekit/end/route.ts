import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { conversations, jobs, livekitCalls, messages } from "@/lib/db/schema";
import { authenticate, dispatch } from "@/lib/livekit/auth";
import { session } from "@/lib/livekit/config";
import { lockCall } from "@/lib/livekit/lock";
import { enqueueCallEnded } from "@/lib/notifications/events";
import { deliverNotifications } from "@/lib/notifications/send";
import { lockPrivacy } from "@/lib/privacy/scope";

import { estimate, telemetry, voiceConfig } from "@/lib/livekit/options";
import { logEvent } from "@/lib/livekit/events";

const report = dispatch.extend({
  telemetry: telemetry.optional(),
  transcript: z.array(z.strictObject({
    role: z.enum(["user", "assistant"]), content: z.string().min(1).max(8000),
  })).max(1000),
  topic: z.enum(["availability", "price", "human_request", "emergency", "general"]).optional(),
  durationS: z.number().int().min(0).max(86400),
});

export async function POST(request: Request) {
  const body = await authenticate(request, 1_000_000);
  if (!body) return new Response(null, { status: 401 });
  const parsed = report.safeParse(body);
  if (!parsed.success) {
    const identity = dispatch.strip().safeParse(body);
    if (identity.success) {
      const { workspaceId, callId } = identity.data;
      if (await session(workspaceId, callId, db, "report"))
        await logEvent(workspaceId, callId, "invalid-end:" + callId, "call_report", "Invalid signed report");
    }
    return new Response(null, { status: 400 });
  }
  const { workspaceId, callId, transcript, durationS } = parsed.data;
  const deliveries = await db.transaction(async tx => {
    await lockPrivacy(tx, workspaceId);
    await lockCall(tx, workspaceId, callId);
    const call = await session(workspaceId, callId, tx, "report");
    if (!call) return null;
    if (call.endedAt) return [];
    const endedAt = new Date();
    const conversationId = call.id;
    const [job] = await tx.select({ service: jobs.jobType, problem: jobs.problem }).from(jobs)
      .where(and(eq(jobs.workspaceId, workspaceId), eq(jobs.conversationId, conversationId)));
    const outcome = call.outcome ?? "no_booking";
    const label = outcome === "booked" ? "Appointment booked" : outcome === "urgent" ? "Urgent callback requested"
      : outcome === "lead" ? "Callback requested" : "No booking confirmed";
    const topic = { availability: "Availability inquiry", price: "Pricing inquiry", human_request: "Requested a person",
      emergency: "Reported an emergency", general: "General inquiry" }[parsed.data.topic ?? "general"];
    const summary = [label, job?.service ?? topic, job?.problem].filter(Boolean).join(" — ").replace(/\s+/g, " ").slice(0, 300);
    const match = and(eq(livekitCalls.workspaceId,workspaceId),eq(livekitCalls.conversationId,conversationId));
    const usage = parsed.data.telemetry;
    let costUsd = null;
    if (usage) {
      const [row] = await tx.update(livekitCalls).set({telemetry:usage, heartbeatAt:endedAt})
        .where(match).returning({config:livekitCalls.settings});
      const config = voiceConfig.safeParse(row?.config);
      if (config.success) costUsd = estimate(config.data.rates, durationS, usage);
    }
    await tx.update(conversations).set({ costUsd, endedAt, durationS, summary, outcome, lastActivityAt: endedAt })
      .where(and(eq(conversations.workspaceId, workspaceId), eq(conversations.id, conversationId)));
    if (transcript.length) await tx.insert(messages).values(transcript.map((turn, i) => ({
      ...turn, workspaceId, conversationId, createdAt: new Date(endedAt.getTime() - transcript.length + i),
    })));
    return enqueueCallEnded(workspaceId, conversationId, tx);
  });
  if (!deliveries) return new Response(null, { status: 403 });
  await deliverNotifications(deliveries, { once: true, timeoutMs: 1000 });
  return Response.json({ saved: true });
}
