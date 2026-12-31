import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { cartesiaAgents, workspaces } from "@/lib/db/schema";

export const agentId = z.string().regex(/^agent_[A-Za-z0-9_-]{1,120}$/);
export const callId = z.string().regex(/^ac_[A-Za-z0-9_-]{1,120}$/);

export async function binding(agent: string) {
  if (!agentId.safeParse(agent).success) return;
  const [row] = await db.select({ agent: cartesiaAgents, slug: workspaces.slug, country: workspaces.country, timezone: workspaces.timezone,
    serviceZips: workspaces.serviceZips, serviceCities: workspaces.serviceCities })
    .from(cartesiaAgents).innerJoin(workspaces, eq(workspaces.id, cartesiaAgents.workspaceId))
    .where(and(eq(cartesiaAgents.agentId, agent), eq(workspaces.status, "active")));
  return row;
}
