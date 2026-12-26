import { and, eq, sql } from "drizzle-orm";
import { DateTime } from "luxon";
import { db } from "@/lib/db/client";
import { livekitAgents, rateLimits, workspaces } from "@/lib/db/schema";
import { voiceConfig } from "./options";
import { dailyCosts } from "./dashboard";

// Admission estimates, never refunds. Deleting a conversation cannot replenish the budget.
export async function reserveSpend(workspaceId: string, kind: "voice" | "chat") {
  const [agent] = await db.select({ config: livekitAgents.config, zone: workspaces.timezone })
    .from(livekitAgents).innerJoin(workspaces, eq(workspaces.id, livekitAgents.workspaceId))
    .where(eq(livekitAgents.workspaceId, workspaceId));
  if (!agent) return true;
  const config = voiceConfig.safeParse(agent.config).data;
  if (!config) return false;
  if (config.dailyCapCents === null) return true;
  const now = DateTime.now().setZone(agent.zone);
  if (!now.isValid) return false;
  const at = now.startOf("day").toJSDate();
  const cents = kind === "voice" ? config.callReserveCents : config.chatReserveCents;
  const spent = Math.ceil(Number((await dailyCosts(workspaceId, agent.zone, now)).total) * 100);
  if (spent + cents > config.dailyCapCents) return false;
  const key = "spend:" + workspaceId;
  const [row] = await db.insert(rateLimits).values({key, windowStart:at, count:cents})
    .onConflictDoUpdate({ target:[rateLimits.key,rateLimits.windowStart],
      set:{ count:sql`${rateLimits.count} + ${cents}` },
      setWhere:and(eq(rateLimits.key,key),sql`${rateLimits.count} + ${cents} <= ${config.dailyCapCents}`) })
    .returning({count:rateLimits.count});
  return !!row;
}
