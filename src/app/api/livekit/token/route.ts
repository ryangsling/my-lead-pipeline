import { reserveSpend } from "@/lib/livekit/budget";
import { randomUUID } from "node:crypto";
import { TrackSource } from "@livekit/protocol";
import { AccessToken, RoomConfiguration, RoomAgentDispatch } from "livekit-server-sdk";
import { sql } from "drizzle-orm";
import { withAdmin, workspaceScope } from "@/lib/api";
import { db } from "@/lib/db/client";
import { conversations, livekitCalls, rateLimits } from "@/lib/db/schema";
import { activeAgent } from "@/lib/livekit/config";

import { voiceConfig } from "@/lib/livekit/options";

export const POST = withAdmin(async (_admin, request: Request) => {
  const workspaceId = workspaceScope(request);
  if (!workspaceId) return new Response(null, { status: 400 });
  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret, HUB_VOICE_SECRET: hub } = process.env;
  if (!url?.startsWith("wss://") || !key || !secret || !hub || hub.length < 32)
    return new Response(null, { status: 503 });
  const [agent] = await activeAgent(workspaceId);
  const parsed = voiceConfig.safeParse(agent?.config);
  if (!parsed.success || !parsed.data.enabled) return new Response(null, { status: 404 });

  const [limit] = await db.insert(rateLimits).values({
    key: "livekit:" + workspaceId, windowStart: new Date(Math.floor(Date.now() / 60000) * 60000), count: 1,
  }).onConflictDoUpdate({ target: [rateLimits.key, rateLimits.windowStart],
    set: { count: sql`${rateLimits.count} + 1` } }).returning();
  if (limit.count > 5) return new Response(null, { status: 429, headers: { "Retry-After": "60" } });
  if (!await reserveSpend(workspaceId, "voice")) return Response.json({error:"Daily budget reached"}, {status:429});

  const callId = randomUUID();
  const token = new AccessToken(key, secret, { identity: randomUUID(), ttl: 120 });
  token.addGrant({ roomJoin: true, room: "hub-" + callId, canPublish: true,
    canPublishSources: [TrackSource.MICROPHONE], canSubscribe: true, canPublishData: false });
  token.roomConfig = new RoomConfiguration({ agents: [new RoomAgentDispatch({
    agentName: "hub-voice", metadata: JSON.stringify({ workspaceId, callId }),
  })] });
  const jwt = await token.toJwt();
  await db.transaction(async tx => {
    const [call] = await tx.insert(conversations).values({ workspaceId, externalId: "livekit:" + callId,
    channel: "web_voice", startedAt: new Date() }).returning({ id: conversations.id });
    await tx.insert(livekitCalls).values({ workspaceId, conversationId: call.id, settings: parsed.data });
  });
  return Response.json({ url, token: jwt }, { headers: { "Cache-Control": "no-store" } });
});
