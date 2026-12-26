import { authenticate, dispatch } from "@/lib/livekit/auth";
import { session, settings } from "@/lib/livekit/config";

export async function POST(request: Request) {
  const parsed = dispatch.safeParse(await authenticate(request));
  if (!parsed.success) return new Response(null, { status: 401 });
  const { workspaceId, callId } = parsed.data;
  const call = await session(workspaceId, callId);
  if (!call || call.endedAt) return new Response(null, { status: 403 });
  const config = await settings(workspaceId, call.id);
  return config ? Response.json(config) : new Response(null, { status: 503 });
}
