import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { siteFields } from "@/lib/booking/coverage";
import { db } from "@/lib/db/client";
import { appointments, toolReceipts } from "@/lib/db/schema";
import { authenticate, dispatch } from "@/lib/livekit/auth";
import { session } from "@/lib/livekit/config";
import { lockPrivacy } from "@/lib/privacy/scope";
import { runTool } from "@/lib/tools/run";
import { lockCall } from "@/lib/livekit/lock";

const required = z.string().trim().min(1).max(120);
const problem = z.string().trim().min(1).max(500);
const contact = {
  ...siteFields, name: required, phone: z.string().trim().min(1).max(40),
  email: z.email().max(254).optional(), problem, job_type: required.optional(),
};
const envelope = dispatch.extend({ toolCallId: z.string().min(1).max(128) });
const payload = z.discriminatedUnion("name", [
  envelope.extend({ name: z.literal("check_availability"), args: z.strictObject({
    ...siteFields, service: required,
    date: z.union([z.enum(["today", "tomorrow"]), z.iso.date()]).optional(),
    part_of_day: z.enum(["morning", "afternoon", "evening", "any"]).optional(),
  }) }),
  envelope.extend({ name: z.literal("book_appointment"), args: z.strictObject({
    ...contact, service: required, slot_id: z.uuid(), confirmed: z.literal(true),
    zip: siteFields.zip.unwrap(), address: z.string().trim().min(1).max(200),
  }) }),
  envelope.extend({ name: z.literal("capture_lead"), args: z.strictObject({
    ...contact, preferred_time: required.optional(),
  }) }),
  envelope.extend({ name: z.literal("notify_urgent"), args: z.strictObject({
    ...contact, urgency: z.enum(["human_request", "emergency"]),
  }) }),
]);

export async function POST(request: Request) {
  const body = await authenticate(request);
  if (!body) return new Response(null, { status: 401 });
  const parsed = payload.safeParse(body);
  if (!parsed.success) return new Response(null, { status: 400 });
  const { workspaceId, callId, toolCallId, name, args } = parsed.data;
  const key = { workspaceId, callId: "livekit:" + callId, toolCallId };
  const fingerprint = createHash("sha256").update(JSON.stringify(args)).digest("hex");
  return db.transaction(async tx => {
    await lockPrivacy(tx, workspaceId);
    await lockCall(tx, workspaceId, callId);
    const conversation = await session(workspaceId, callId, tx);
    if (!conversation) return new Response(null, { status: 403 });
    if (conversation.endedAt) return new Response(null, { status: 409 });
    if (conversation.outcome === "urgent" && name === "book_appointment")
      return Response.json({ result: "An urgent callback is already requested. No booking was made." });
    const claimed = await tx.insert(toolReceipts).values({ ...key, name }).onConflictDoNothing().returning();
    const match = and(eq(toolReceipts.workspaceId, workspaceId), eq(toolReceipts.callId, key.callId),
      eq(toolReceipts.toolCallId, toolCallId));
    if (!claimed.length) {
      const [receipt] = await tx.select().from(toolReceipts).where(match);
      const saved = receipt.result && JSON.parse(receipt.result);
      if (receipt.name !== name || saved?.fingerprint !== fingerprint) return new Response(null, { status: 409 });
      return Response.json(saved.reply);
    }

    // The booking engine commits independently. Even if a receipt was lost,
    // a pending or successful reservation must block a second booking.
    const [existing] = name === "book_appointment" ? await tx.select({ id: appointments.id })
      .from(appointments).where(and(eq(appointments.workspaceId, workspaceId),
        eq(appointments.conversationId, conversation.id),
        inArray(appointments.status, ["pending", "booked", "confirmed", "rescheduled", "needs_review"]))) : [];
    const reply = existing
      ? { result: "There is already a reservation or pending request for this call. No new booking was made." }
      : await runTool(name, args, { workspaceId, conversationId: conversation.id, channel: "web_voice" });
    await tx.update(toolReceipts).set({ result: JSON.stringify({ fingerprint, reply }) }).where(match);
    return Response.json(reply);
  });
}
