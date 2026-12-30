import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { siteFields } from "@/lib/booking/coverage";
import { appointments, toolReceipts } from "@/lib/db/schema";
import type { PrivacyTransaction } from "@/lib/privacy/scope";
import { runTool, type ToolContext } from "@/lib/tools/run";

const required = z.string().trim().min(1).max(120);
const problem = z.string().trim().min(1).max(500);
const contact = {
  ...siteFields, name: required, phone: z.string().trim().min(1).max(40),
  email: z.email().max(254).optional(), problem, job_type: required.optional(),
};
const envelope = z.strictObject({});
export const voiceTool = z.discriminatedUnion("name", [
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

type Session = { id: string; endedAt: Date | null; outcome: string | null };

export async function executeVoiceTool(tx: PrivacyTransaction,
  key: { workspaceId: string; callId: string; toolCallId: string },
  conversation: Session | undefined, { name, args }: z.infer<typeof voiceTool>,
  options: Omit<ToolContext, "conversationId" | "workspaceId">,
) {
  const { workspaceId, toolCallId } = key;
  const fingerprint = createHash("sha256").update(JSON.stringify(args)).digest("hex");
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
    : await runTool(name, args, { workspaceId, conversationId: conversation.id, ...options });
  await tx.update(toolReceipts).set({ result: JSON.stringify({ fingerprint, reply }) }).where(match);
  return Response.json(reply);

}
