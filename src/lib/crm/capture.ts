import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { contacts, conversations, workspaces } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { deliverNotifications, enqueue } from "@/lib/notifications/send";
import { lockPrivacy } from "@/lib/privacy/scope";
import { saveJob, type JobIntake } from "./jobs";

export async function captureRequest(input: {
  workspaceId: string;
  conversationId: string;
  contactId: string;
  timezone: string;
  intake: JobIntake;
  booking?: boolean;
}, defer?: (work: () => Promise<void>) => void) {
  const { workspaceId, conversationId, contactId, intake, booking, timezone } = input;
  const details = JSON.stringify({
    reason: intake.problem, preferred_time: intake.callback_window, service: intake.job_type,
    request: booking ? "booking" : undefined,
  });
  const rows = await db.transaction(async tx => {
    await lockPrivacy(tx, workspaceId);
    const [person] = await tx.select({ name: contacts.name, phone: contacts.phoneE164, slug: workspaces.slug })
      .from(contacts).innerJoin(workspaces, eq(workspaces.id, contacts.workspaceId))
      .where(and(eq(contacts.workspaceId, workspaceId), eq(contacts.id, contactId)));
    if (!person) throw new Error("Contact unavailable");
    await saveJob({ workspaceId, conversationId, contactId, timezone, intake }, tx);
    const [call] = await tx.update(conversations).set({
      contactId, structured: sql`${conversations.structured} || ${details}::jsonb`,
      outcome: sql`case when ${conversations.outcome} in ('urgent', 'booked') then ${conversations.outcome} else 'lead' end`,
    }).where(and(eq(conversations.id, conversationId), eq(conversations.workspaceId, workspaceId)))
      .returning({ outcome: conversations.outcome });
    if (call.outcome !== "lead") return [];
    return enqueue(workspaceId, "lead_captured", {
      name: person.name, phone: person.phone, service: intake.job_type, when: intake.callback_window,
      summary: booking ? "Booking request. Please confirm the preferred time." : intake.problem,
      link: `${env.APP_URL}/w/${person.slug}/conversations/${conversationId}`,
    }, `lead_captured:${conversationId}`, { connection: tx });
  });
  if (!rows.length) return;
  const send = async () => { await deliverNotifications(rows, { once: true, timeoutMs: 700 }); };
  if (defer) defer(send);
  else await send();
}
