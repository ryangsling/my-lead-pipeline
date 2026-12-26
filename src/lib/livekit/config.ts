import { and, eq, gt } from "drizzle-orm";
import { voiceConfig } from "./options";
import { db } from "@/lib/db/client";
import { calendars, conversations, livekitCalls, livekitAgents, services, workspaces } from "@/lib/db/schema";

export function activeAgent(workspaceId: string) {
  return db.select({ config: livekitAgents.config, name: workspaces.name, timezone: workspaces.timezone,
    cities: workspaces.serviceCities, zips: workspaces.serviceZips })
    .from(workspaces).innerJoin(livekitAgents, eq(livekitAgents.workspaceId, workspaces.id))
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.status, "active")));
}

export async function session(workspaceId: string, callId: string, connection: Pick<typeof db, "select"> = db, purpose: "active" | "report" = "active") {
  const lifetimeMinutes = purpose === "report" ? 24 * 60 : 15;
  const [row] = await connection.select({ id: conversations.id, endedAt: conversations.endedAt, startedAt: conversations.startedAt, outcome: conversations.outcome }).from(conversations)
    .innerJoin(workspaces, eq(workspaces.id, conversations.workspaceId))
    .innerJoin(livekitAgents, eq(livekitAgents.workspaceId, workspaces.id))
    .where(and(eq(conversations.workspaceId, workspaceId), eq(workspaces.status, "active"),
      eq(conversations.externalId, "livekit:" + callId), eq(conversations.channel, "web_voice"),
      gt(conversations.startedAt, new Date(Date.now() - lifetimeMinutes * 60_000))));
  return row;
}

export async function settings(workspaceId: string, conversationId: string) {
  const [agent] = await activeAgent(workspaceId);
  if (!agent) return null;
  const [snapshot] = await db.select({ config: livekitCalls.settings }).from(livekitCalls)
    .where(and(eq(livekitCalls.workspaceId, workspaceId), eq(livekitCalls.conversationId, conversationId)));
  if (!snapshot) return null;
  const { config } = snapshot;
  const { name, timezone, cities, zips } = agent;
  const business = { name, timezone, cities, zips };
  const parsed = voiceConfig.safeParse(config);
  if (!parsed.success) return null;
  const list = await db.select({ name: services.name, price: services.priceText })
    .from(services).where(and(eq(services.workspaceId, workspaceId), eq(services.active, true)));
  const [calendar] = await db.select({ hours: calendars.workingHours }).from(calendars)
    .where(eq(calendars.workspaceId, workspaceId));
  const { stt, llm, tts, greeting, recordingEnabled } = parsed.data;
  return { greeting, recordingEnabled: recordingEnabled && parsed.data.noticePolicyApproved, recordingNotice: parsed.data.recordingNotice, stt: stt.filter(r => r.enabled).map(r => r.model),
    llm: llm.filter(r => r.enabled).map(r => r.model),
    tts: tts.filter(r => r.enabled).map(({model, voice}) => ({model, voice})), business: { ...business, pricingFactors: parsed.data.pricingFactors, services: list, hours: calendar?.hours } };
}
