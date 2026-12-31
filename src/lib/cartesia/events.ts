import { commitReview } from "./commit";
import { turn } from "./consent";
import { and, eq } from "drizzle-orm";
import { Webhook } from "standardwebhooks";
import { z } from "zod";
import { decrypt, encrypt } from "@/lib/crypto";
import { db } from "@/lib/db/client";
import { cartesiaAgents, conversations, deletionLog, messages, webhookEvents } from "@/lib/db/schema";
import { enqueueCallEnded } from "@/lib/notifications/events";
import { deliverNotifications } from "@/lib/notifications/send";
import { lockPrivacy, privacyKey } from "@/lib/privacy/scope";
import { lockCall } from "@/lib/voice/lock";
import { agentId, binding, callId } from "./binding";

const timestamp = z.iso.datetime({ offset: true });
const call = z.object({ id: callId, agent_id: agentId });
const event = z.discriminatedUnion("type", [
  z.object({ type: z.literal("webhook_test") }),
  z.object({ type: z.literal("call_initiation"), timestamp, data: call.extend({
    telephony_params: z.object({ direction: z.literal("inbound") }),
  }) }),
  z.object({ type: z.literal("call_ended"), timestamp, data: call.extend({
    start_time: timestamp.nullish(), end_time: timestamp, status: z.enum(["completed", "failed"]),
    telephony_params: z.object({ direction: z.string() }).nullish(),
    analysis: z.object({ summary: z.string().nullish() }).nullish(),
    transcript: z.array(turn).nullish(),
  }) }),
]);

export async function handleEvent(request: Request, agent: string, defer: (fn: () => Promise<void>) => void) {
  const row = await binding(agent);
  if (!row) return new Response(null, { status: 401 });
  const { workspaceId, signingSecretEncrypted, enabled } = row.agent;
  const body = await request.text();
  if (body.length > 2_000_000) return new Response(null, { status: 413 });
  let verified: unknown;
  try {
    verified = new Webhook(decrypt(signingSecretEncrypted)).verify(body, Object.fromEntries(request.headers));
  } catch {
    return new Response(null, { status: 401 });
  }
  const parsed = event.safeParse(verified);
  if (!parsed.success) return new Response(null, { status: 400 });
  const e = parsed.data;
  if (e.type === "webhook_test") {
    await db.update(cartesiaAgents).set({ testedAt: new Date() }).where(and(
      eq(cartesiaAgents.workspaceId, workspaceId), eq(cartesiaAgents.signingSecretEncrypted, signingSecretEncrypted)));
    return new Response(null, { status: 204 });
  }
  if (e.data.agent_id !== agent) return new Response(null, { status: 403 });
  const externalId = "cartesia:" + e.data.id;
  const key = and(eq(conversations.workspaceId, workspaceId), eq(conversations.externalId, externalId));
  const deliveries = await db.transaction(async tx => {
    await lockPrivacy(tx, workspaceId);
    await lockCall(tx, workspaceId, externalId);
    const [erased] = await tx.select({ id: deletionLog.id }).from(deletionLog).where(and(
      eq(deletionLog.workspaceId, workspaceId), eq(deletionLog.kind, "local"),
      eq(deletionLog.subjectKey, privacyKey(workspaceId, "local", externalId))));
    if (erased) return [];
    const [prior] = await tx.select({ endedAt: conversations.endedAt }).from(conversations).where(key);
    if (prior?.endedAt || (!enabled && !prior)) return [];
    const [stored] = await tx.insert(webhookEvents).values({
      workspaceId, source: "cartesia", externalId: externalId + ":" + e.type, callId: externalId,
      eventType: e.type, raw: { encrypted: encrypt(body) }, status: "succeeded", processedAt: new Date(), nextAttemptAt: null,
    }).onConflictDoNothing().returning({ id: webhookEvents.id });
    if (!stored) return [];
    const phone = !!e.data.telephony_params;
    await tx.insert(conversations).values({
      workspaceId, externalId, channel: phone ? "phone" : "web_voice",
      startedAt: e.type === "call_initiation" ? new Date(e.timestamp) : null,
    }).onConflictDoNothing();
    if (e.type === "call_initiation") return [];

    const data = e.data;
    const endedAt = new Date(data.end_time);
    const startedAt = data.start_time ? new Date(data.start_time) : null;
    const [saved] = await tx.update(conversations).set({
      startedAt: startedAt ?? undefined, endedAt, lastActivityAt: endedAt,
      durationS: startedAt ? Math.max(0, Math.round((+endedAt - +startedAt) / 1000)) : null,
      summary: data.analysis?.summary ?? null,
    }).where(key).returning({ id: conversations.id, outcome: conversations.outcome });
    if (!saved.outcome) await tx.update(conversations).set({
      outcome: data.status === "failed" ? "failed" : "no_booking",
    }).where(key);
    const turns = (data.transcript ?? []).filter(t => t.text?.trim() && (t.role === "user" || t.role === "assistant"));
    if (turns.length) await tx.insert(messages).values(turns.map((t, i) => ({
      workspaceId, conversationId: saved.id, role: t.role, content: t.text!, providerName: "Cartesia",
      createdAt: new Date(+(startedAt ?? endedAt) + Math.round((t.start_timestamp ?? 0) * 1000) + i),
    })));
    // A preview or abandoned call must not trigger a customer alert.
    if (!prior || !startedAt) return [];
    if (row.agent.spokenReview) {
      if (!enabled || saved.outcome || data.status !== "completed" || data.telephony_params?.direction !== "inbound") return [];
      return commitReview(tx, { ...row, workspaceId }, saved.id, data.transcript ?? []);
    }
    return enqueueCallEnded(workspaceId, saved.id, tx);
  });
  if (deliveries.length) defer(async () => { await deliverNotifications(deliveries); });
  return e.type === "call_initiation" ? Response.json({ dynamic_variables: {} }) : new Response(null, { status: 204 });
}
