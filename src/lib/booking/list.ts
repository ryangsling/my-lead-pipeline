import { and, asc, desc, eq, gte, inArray, isNotNull, lt } from "drizzle-orm";
import { DateTime } from "luxon";
import { db } from "@/lib/db/client";
import { appointments, contacts, services } from "@/lib/db/schema";

/** Newest first, or today’s confirmed visits in chronological order. */
export function listAppointments(workspaceId: string, limit = 200, todayIn?: string) {
  const day = todayIn ? DateTime.now().setZone(todayIn).startOf("day") : null;
  return db
    .select({
      id: appointments.id,
      startAt: appointments.startAt,
      endAt: appointments.endAt,
      status: appointments.status,
      source: appointments.source,
      notes: appointments.notes,
      service: services.name,
      contactName: contacts.name,
      contactPhone: contacts.phoneE164,
    })
    .from(appointments)
    .leftJoin(services, and(eq(services.workspaceId, appointments.workspaceId), eq(services.id, appointments.serviceId)))
    .leftJoin(contacts, and(eq(contacts.workspaceId, appointments.workspaceId), eq(contacts.id, appointments.contactId)))
    .where(and(eq(appointments.workspaceId, workspaceId), day ? and(
      gte(appointments.startAt, day.toJSDate()), lt(appointments.startAt, day.plus({ days: 1 }).toJSDate()),
      inArray(appointments.status, ["booked", "confirmed", "rescheduled"]), isNotNull(appointments.googleEventId),
    ) : undefined))
    .orderBy(todayIn ? asc(appointments.startAt) : desc(appointments.startAt))
    .limit(limit);
}
