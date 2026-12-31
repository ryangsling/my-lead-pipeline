import { and, eq } from "drizzle-orm";
import { upsertContact } from "@/lib/crm/contacts";
import { saveJob } from "@/lib/crm/jobs";
import { conversations, urgentEvents } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { enqueue } from "@/lib/notifications/send";
import type { PrivacyTransaction } from "@/lib/privacy/scope";
import { confirmedRequest } from "./consent";
import type { ReviewArea } from "./review";

export async function commitReview(tx: PrivacyTransaction, area: ReviewArea & { slug: string },
  conversationId: string, turns: Parameters<typeof confirmedRequest>[0]) {
  const request = confirmedRequest(turns, area);
  if (!request) return [];
  const { name, phone, address, city, zip, preferred_time, urgent, outside, problem, calendar, date } = request;
  const { workspaceId, timezone, slug } = area;
  const contact = await upsertContact({ workspaceId, name, phone, source: "phone" }, "US", tx);
  if (!contact.ok) return [];
  const key = { workspaceId, conversationId };
  const service = urgent ? "Urgent backup" : outside ? "Outside service area" : problem;
  const summary = [outside && "Outside service area.", problem, calendar === "unavailable" && "Calendar unavailable."].filter(Boolean).join(" ");
  await saveJob({ ...key, contactId: contact.id, timezone, intake: {
    address, city, zip, job_type: service, problem: summary, callback_window: preferred_time, urgency: urgent ? "urgent" : undefined,
  } }, tx);
  await tx.update(conversations).set({
    contactId: contact.id, outcome: urgent ? "urgent" : "lead",
    structured: { name, service, reason: summary, preferred_time, date, calendar, outside, confirmed: true },
  }).where(and(eq(conversations.workspaceId, workspaceId),eq(conversations.id, conversationId)));
  const payload = { name, phone, service, when: preferred_time, summary: "Demo only. " + summary,
    link: env.APP_URL + "/w/" + slug + "/conversations/" + conversationId };
  if (urgent) await tx.insert(urgentEvents).values({ ...key, payload, deadlineAt: new Date(Date.now() + 60_000) });
  const event = urgent ? "urgent_callback" : "lead_captured";
  return enqueue(workspaceId, event, payload, event + ":" + conversationId, {
    connection: tx, urgentConversationId: urgent ? conversationId : undefined,
  });
}
