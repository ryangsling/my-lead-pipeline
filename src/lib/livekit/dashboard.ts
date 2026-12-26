import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { DateTime } from "luxon";
import { db } from "@/lib/db/client";
import { conversations, livekitCalls, webhookEvents, workspaces } from "@/lib/db/schema";
import { telemetry } from "./options";

const join = and(eq(livekitCalls.conversationId, conversations.id),eq(livekitCalls.workspaceId,conversations.workspaceId));

export async function dailyCosts(workspaceId:string, zone:string, now=DateTime.now()) {
  const day = now.setZone(zone).startOf("day");
  const [limits] = await db.select({threshold:workspaces.dailyCostAlertUsd}).from(workspaces).where(eq(workspaces.id,workspaceId));
  const [totals] = await db.select({
    total:sql<string>`coalesce(sum(${conversations.costUsd}),0)`,
    missing:sql<number>`count(*) filter (where ${conversations.costUsd} is null)::int`,
    calls:sql<number>`count(*)::int`,
  }).from(livekitCalls).innerJoin(conversations,join)
    .where(and(eq(livekitCalls.workspaceId,workspaceId),gte(conversations.endedAt,day.toJSDate()),
      lt(conversations.endedAt,day.plus({days:1}).toJSDate())));
  const threshold = limits?.threshold ? Number(limits.threshold) : null;
  return {...totals, threshold, over:threshold !== null && Number(totals.total) >= threshold};
}

export async function dashboard(workspaceId:string, zone:string) {
  const [costs, recent, failures, [pulse]] = await Promise.all([
    dailyCosts(workspaceId,zone),
    db.select({id:conversations.id,at:conversations.startedAt,end:conversations.endedAt, cost:conversations.costUsd,
      summary:conversations.summary, usage:livekitCalls.telemetry, duration:conversations.durationS})
      .from(livekitCalls).innerJoin(conversations,join).where(eq(livekitCalls.workspaceId,workspaceId))
      .orderBy(desc(conversations.startedAt)).limit(20),
    db.select({id:webhookEvents.id,type:webhookEvents.eventType,error:webhookEvents.error,at:webhookEvents.receivedAt})
      .from(webhookEvents).where(and(eq(webhookEvents.workspaceId,workspaceId),eq(webhookEvents.source,"livekit"),
        eq(webhookEvents.status,"invalid"))).orderBy(desc(webhookEvents.receivedAt)).limit(10),
    db.select({at:sql<Date|null>`max(${livekitCalls.heartbeatAt})`.mapWith(livekitCalls.heartbeatAt)})
      .from(livekitCalls).where(eq(livekitCalls.workspaceId,workspaceId)),
  ]);
  const health: Record<string,string> = {};
  for (const call of recent) {
    const used = telemetry.safeParse(call.usage).data;
    for (const item of used?.health ?? []) {
      const key = [item.layer,item.model,item.voice].join(":");
      health[key] ??= item.state + " · " + DateTime.fromJSDate(call.end ?? call.at!).setZone(zone).toFormat("LLL d HH:mm");
    }
  }
  return {costs,recent,failures,health,lastSeen:pulse.at,asOf:Date.now()};
}
