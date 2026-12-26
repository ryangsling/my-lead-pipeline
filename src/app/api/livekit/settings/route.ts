import { and, eq } from "drizzle-orm";
import { withAdmin, workspaceScope } from "@/lib/api";
import { db } from "@/lib/db/client";
import { livekitAgents, workspaces } from "@/lib/db/schema";
import { setup } from "@/lib/livekit/options";

export const PUT = withAdmin(async (_admin, request: Request) => {
  const workspaceId = workspaceScope(request);
  const parsed = setup.safeParse(await request.json().catch(() => null));
  if (!workspaceId || !parsed.success) return Response.json({error: "Check the workspace and voice settings."}, {status:400});
  const { config, threshold } = parsed.data;
  return db.transaction(async tx => {
    const [w] = await tx.update(workspaces).set({dailyCostAlertUsd: threshold?.toFixed(2) ?? null})
      .where(and(eq(workspaces.id,workspaceId),eq(workspaces.status,"active"))).returning({id:workspaces.id});
    if (!w) return new Response(null,{status:404});
    await tx.insert(livekitAgents).values({workspaceId,config})
      .onConflictDoUpdate({target:livekitAgents.workspaceId,set:{config}});
    return Response.json({saved:true});
  });
});
