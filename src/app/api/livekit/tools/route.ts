import { z } from "zod";
import { db } from "@/lib/db/client";
import { authenticate, dispatch } from "@/lib/livekit/auth";
import { session } from "@/lib/livekit/config";
import { lockPrivacy } from "@/lib/privacy/scope";
import { lockCall } from "@/lib/voice/lock";
import { executeVoiceTool, voiceTool } from "@/lib/voice/tools";

const payload = dispatch.extend({ toolCallId: z.string().min(1).max(128), name: z.string(), args: z.unknown() });

export async function POST(request: Request) {
  const body = await authenticate(request);
  if (!body) return new Response(null, { status: 401 });
  const parsed = payload.safeParse(body);
  if (!parsed.success) return new Response(null, { status: 400 });
  const { workspaceId, callId, toolCallId, name, args } = parsed.data;
  const tool = voiceTool.safeParse({ name, args });
  if (!tool.success) return new Response(null, { status: 400 });
  return db.transaction(async tx => {
    await lockPrivacy(tx, workspaceId);
    await lockCall(tx, workspaceId, callId);
    const conversation = await session(workspaceId, callId, tx);
    return executeVoiceTool(tx, { workspaceId, callId: "livekit:" + callId, toolCallId },
      conversation, tool.data, { channel: "web_voice" });
  });
}
