import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { calendars, services } from "@/lib/db/schema";

/** Hold both settings stable through a request or reservation write. */
export async function requestOnly(workspaceId: string, serviceId: string, tx?: Pick<typeof db, "select">) {
  const query = (tx ?? db).select({ workspace: calendars.publicBookingRequestOnly, service: services.requestOnly })
    .from(services).innerJoin(calendars, eq(calendars.workspaceId, services.workspaceId))
    .where(and(eq(services.workspaceId, workspaceId), eq(services.id, serviceId), eq(services.active, true)));
  const [row] = await (tx ? query.for("share") : query);
  return row ? row.workspace || row.service : null;
}
