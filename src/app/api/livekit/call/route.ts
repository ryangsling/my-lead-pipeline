import { z } from "zod";
import { withAdmin, workspaceScope } from "@/lib/api";
import { deleteLiveKitCall } from "@/lib/privacy/erase";

export const DELETE = withAdmin(async (_admin, request: Request) => {
  const workspaceId = workspaceScope(request);
  const id = z.uuid().safeParse(new URL(request.url).searchParams.get("id")).data;
  if (!workspaceId || !id) return new Response(null, {status:400});
  const erased = await deleteLiveKitCall(workspaceId, id);
  return new Response(null, {status:erased ? 204 : 404});
});
