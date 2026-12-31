import { callName } from "./list";
import { and, asc, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { appointments, contacts, conversations, integrations, jobs, urgentEvents } from "@/lib/db/schema";

const urgent = sql`coalesce(lower(${jobs.urgency}) in ('urgent', 'emergency'), false)
  or ${conversations.outcome} = 'urgent' or ${urgentEvents.conversationId} is not null`;
const priority = sql<number>`case when ${urgent} then 0
  when ${conversations.channel} = 'form' or ${conversations.structured}->>'request' = 'booking' then 2
  else 1 end`;
const active = and(eq(jobs.followUp, "new"), isNull(jobs.appointmentId));
const conversationKey = and(eq(conversations.workspaceId, jobs.workspaceId), eq(conversations.id, jobs.conversationId));
const urgentKey = and(eq(urgentEvents.workspaceId, jobs.workspaceId), eq(urgentEvents.conversationId, jobs.conversationId));

export async function clientActivity(ids: string[]) {
  if (!ids.length) return new Map<string, { health: string; lastCall?: string; open: number; urgent: number }>();
  const [calls, checks, leads] = await Promise.all([
    db.select({ id: conversations.workspaceId,
      lastCall: sql<string>`max(coalesce(${conversations.startedAt}, ${conversations.createdAt}))` })
      .from(conversations).where(and(inArray(conversations.workspaceId, ids),
        inArray(conversations.channel, ["phone", "web_voice"]))).groupBy(conversations.workspaceId),
    db.select({ id: integrations.workspaceId, status: integrations.status }).from(integrations)
      .where(inArray(integrations.workspaceId, ids)),
    db.select({ id: jobs.workspaceId, open: count(), urgent: sql<number>`count(*) filter (where ${urgent})`.mapWith(Number) })
      .from(jobs).leftJoin(conversations, conversationKey).leftJoin(urgentEvents, urgentKey)
      .where(and(inArray(jobs.workspaceId, ids), active)).groupBy(jobs.workspaceId),
  ]);
  return new Map(ids.map(id => {
    const tests = checks.filter(row => row.id === id);
    const totals = leads.find(row => row.id === id);
    const health = !tests.length ? "not_configured" : tests.some(t => t.status === "failed") ? "failed"
      : tests.every(t => t.status === "ok") ? "ok" : "untested";
    return [id, { health, lastCall: calls.find(row => row.id === id)?.lastCall,
      open: totals?.open ?? 0, urgent: totals?.urgent ?? 0 }];
  }));
}

export function listLeads(workspaceId: string, all = false, page = 1) {
  return db.select({
    id: jobs.id, createdAt: jobs.createdAt, name: callName, phone: contacts.phoneE164,
    priority, channel: conversations.channel, conversationId: jobs.conversationId,
    service: sql<string | null>`coalesce(${jobs.jobType}, ${conversations.structured}->>'service')`,
    preferred: sql<string | null>`coalesce(${jobs.callbackWindow}, ${conversations.structured}->>'preferred_time')`,
    problem: sql<string | null>`coalesce(${jobs.problem}, ${conversations.summary})`,
    assignedTo: jobs.assignedTo, appointmentId: jobs.appointmentId,
    status: sql<string>`case when ${jobs.appointmentId} is null then ${jobs.followUp}
      when ${appointments.status} in ('booked','confirmed','rescheduled') and ${appointments.googleEventId} is not null then 'booked'
      when ${appointments.status} = 'cancelled' then 'cancelled' else 'needs_review' end`,
  }).from(jobs)
    .leftJoin(conversations, conversationKey).leftJoin(urgentEvents, urgentKey)
    .leftJoin(contacts, and(eq(contacts.workspaceId, jobs.workspaceId), eq(contacts.id, jobs.contactId)))
    .leftJoin(appointments, and(eq(appointments.workspaceId, jobs.workspaceId), eq(appointments.id, jobs.appointmentId)))
    .where(and(eq(jobs.workspaceId, workspaceId), all ? undefined : active))
    .orderBy(...(all ? [desc(jobs.createdAt)] : [asc(priority), asc(jobs.createdAt)]), jobs.id)
    .limit(26).offset((page - 1) * 25);
}

export async function updateLead(workspaceId: string, id: string, action: string, email: string) {
  const key = and(eq(jobs.workspaceId, workspaceId), eq(jobs.id, id), isNull(jobs.appointmentId));
  if (action === "claim" || action === "release") {
    const claim = action === "claim";
    await db.update(jobs).set({ assignedTo: claim ? email : null })
      .where(and(key, claim ? isNull(jobs.assignedTo) : eq(jobs.assignedTo, email)));
    return;
  }
  if (action !== "new" && action !== "called_back" && action !== "lost") return;
  await db.transaction(async tx => {
    const [lead] = await tx.update(jobs).set({ followUp: action }).where(key).returning({ call: jobs.conversationId });
    if (lead?.call && action !== "new") {
      await tx.update(urgentEvents).set({ acknowledgedAt: new Date() }).where(and(
        eq(urgentEvents.workspaceId, workspaceId), eq(urgentEvents.conversationId, lead.call), isNull(urgentEvents.acknowledgedAt)));
    }
  });
}
