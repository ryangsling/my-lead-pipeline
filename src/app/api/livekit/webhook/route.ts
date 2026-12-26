import { db } from "@/lib/db/client";
import { WebhookReceiver } from "livekit-server-sdk";
import { z } from "zod";
import { workspaceScope } from "@/lib/api";
import { session } from "@/lib/livekit/config";
import { logEvent } from "@/lib/livekit/events";

export async function POST(request: Request) {
  const workspaceId = workspaceScope(request);
  const { LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
  if (!key || !secret) return new Response(null, {status:503});
  if (!workspaceId) return new Response(null, {status:400});
  const receiver = new WebhookReceiver(key,secret);
  const event = await receiver.receive(await request.text(), request.headers.get("authorization") ?? "").catch(() => null);
  if (!event) return new Response(null, {status:401});
  const room = event.room?.name || event.egressInfo?.roomName;
  if (!room?.startsWith("hub-")) return new Response(null,{status:204});
  const id = z.uuid().safeParse(room.slice(4));
  if (!id.success || !event.id || !await session(workspaceId,id.data,db,"report"))
    return new Response(null,{status:403});
  const failure = event.event === "participant_connection_aborted" ? "Connection aborted"
    : event.egressInfo?.error ? "Recording export failed" : null;
  await logEvent(workspaceId,id.data,event.id,event.event,failure);
  return new Response(null,{status:204});
}
