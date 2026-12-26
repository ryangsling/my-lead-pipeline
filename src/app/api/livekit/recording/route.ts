import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import { withAdmin, workspaceScope } from "@/lib/api";
import { encrypt, decrypt } from "@/lib/crypto";
import { db } from "@/lib/db/client";
import { livekitCalls } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { authenticate, dispatch } from "@/lib/livekit/auth";
import { session } from "@/lib/livekit/config";
import { voiceConfig } from "@/lib/livekit/options";

const upload = dispatch.extend({
  noticePlayed: z.literal(true),
  audio: z.base64().max(4_000_000).refine(s => Buffer.from(s.slice(0, 8), "base64").subarray(0,4).toString() === "OggS"),
});
const scope = (workspaceId: string, conversationId: string) =>
  and(eq(livekitCalls.workspaceId,workspaceId),eq(livekitCalls.conversationId,conversationId));

export async function POST(request: Request) {
  const parsed = upload.safeParse(await authenticate(request, 4_100_000));
  if (!parsed.success) return new Response(null,{status:400});
  const { workspaceId, callId, audio } = parsed.data;
  const call = await session(workspaceId,callId,db,"report");
  if (!call?.endedAt) return new Response(null,{status:403});
  const match = scope(workspaceId,call.id);
  const [row] = await db.select({config:livekitCalls.settings}).from(livekitCalls).where(match);
  const policy = voiceConfig.safeParse(row?.config).data;
  if (!policy?.recordingEnabled || !policy.noticePolicyApproved) return new Response(null,{status:403});
  await db.update(livekitCalls).set({audioEncrypted:encrypt(audio)})
    .where(and(match,isNull(livekitCalls.deletedAt),isNull(livekitCalls.audioEncrypted)));
  return Response.json({ok:true});
}

function signature(workspaceId: string, id: string, expires: string) {
  return createHmac("sha256",Buffer.from(env.ENCRYPTION_KEY,"base64"))
    .update(["livekit-audio-v1",workspaceId,id,expires].join("\n")).digest("hex");
}

export const GET = withAdmin(async (_admin, request: Request) => {
  const url = new URL(request.url);
  const workspaceId = workspaceScope(request);
  const id = z.uuid().safeParse(url.searchParams.get("id")).data;
  if (!workspaceId || !id) return new Response(null,{status:400});
  const match = and(scope(workspaceId,id),isNotNull(livekitCalls.audioEncrypted),isNull(livekitCalls.deletedAt));
  const headers = {"Cache-Control":"private, no-store", "Referrer-Policy":"no-referrer"};
  if (url.searchParams.get("mint") === "1") {
    const [row] = await db.select({id:livekitCalls.conversationId}).from(livekitCalls).where(match);
    if (!row) return new Response(null,{status:404});
    const expires = String(Date.now()+120000);
    const params = new URLSearchParams({workspaceId,id,expires,sig:signature(workspaceId,id,expires)});
    return Response.json({url:"/api/livekit/recording?"+params}, {headers});
  }
  const expires = url.searchParams.get("expires") ?? "";
  const sig = url.searchParams.get("sig") ?? "";
  if (!/^\d{13}$/.test(expires) || Number(expires) <= Date.now() || !/^[a-f0-9]{64}$/.test(sig)
      || !timingSafeEqual(Buffer.from(sig), Buffer.from(signature(workspaceId,id,expires))))
    return new Response(null,{status:403});
  const [row] = await db.select({audio:livekitCalls.audioEncrypted}).from(livekitCalls).where(match);
  if (!row?.audio) return new Response(null,{status:404});
  const audio = Buffer.from(decrypt(row.audio),"base64");
  const range = request.headers.get("range");
  const parts = range?.match(/^bytes=(\d+)-(\d*)$/);
  const start = Number(parts?.[1] ?? 0);
  const last = Math.min(Number(parts?.[2] || audio.length-1),audio.length-1);
  if ((range && !parts) || start > last) return new Response(null,{status:416});
  return new Response(audio.subarray(start,last+1),{status:parts ? 206 : 200,headers:{
    ...headers, "Content-Type":"audio/ogg","Accept-Ranges":"bytes","X-Content-Type-Options":"nosniff",
    "Content-Length":String(last-start+1),
    ...(parts ? {"Content-Range":`bytes ${start}-${last}/${audio.length}`} : {}),
  }});
});

export const DELETE = withAdmin(async (_admin,request:Request) => {
  const workspaceId = workspaceScope(request);
  const id = z.uuid().safeParse(new URL(request.url).searchParams.get("id")).data;
  if (!workspaceId || !id) return new Response(null,{status:400});
  const [row] = await db.update(livekitCalls).set({audioEncrypted:null,deletedAt:new Date()})
    .where(scope(workspaceId,id)).returning({id:livekitCalls.conversationId});
  return new Response(null,{status:row ? 204 : 404});
});
