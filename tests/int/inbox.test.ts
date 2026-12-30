import { eq } from "drizzle-orm";
import { listAppointments } from "@/lib/booking/list";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { beforeAll, it, expect } from "vitest";
import { clientActivity, listLeads, updateLead } from "@/lib/crm/inbox";
import { db } from "@/lib/db/client";
import { appointments, conversations, jobs, workspaces } from "@/lib/db/schema";
import { seedWorld } from "./helpers/world";

beforeAll(() => migrate(db, { migrationsFolder: "drizzle" }));

it("isolates client summaries, prioritizes urgent calls and scopes assignment and outcomes", async () => {
  const { workspaceId } = await seedWorld();
  const [other] = await db.insert(workspaces).values({ name: "Other", slug: "other", webhookSecretEncrypted: "unused" }).returning();
  const calls = await db.insert(conversations).values([
    { workspaceId, channel: "form", structured: { preferred_time: "Monday", service: "Cut" } },
    { workspaceId, channel: "chat" },
    { workspaceId, channel: "phone", outcome: "urgent" },
  ]).returning();
  await db.insert(jobs).values(calls.map(c => ({ workspaceId, conversationId: c.id, timezone: "UTC" })));
  const inbox = await listLeads(workspaceId);
  expect(inbox.map(l => l.priority)).toEqual([0, 1, 2]);
  expect(inbox[2]).toMatchObject({ preferred: "Monday", service: "Cut" });
  const id = inbox[0].id;
  await updateLead(other.id, id, "lost", "other");
  await updateLead(workspaceId, id, "claim", "one");
  await updateLead(workspaceId, id, "claim", "two");
  await updateLead(workspaceId, id, "booked", "two");
  expect((await listLeads(workspaceId))[0]).toMatchObject({ assignedTo: "one", status: "new" });
  expect(await listLeads(other.id)).toEqual([]);
  const summary = await clientActivity([workspaceId, other.id]);
  expect(summary.get(other.id)).toMatchObject({ open: 0, urgent: 0, lastCall: undefined, health: "not_configured" });
  expect(summary.get(workspaceId)).toMatchObject({ open: 3, urgent: 1, health: "untested" });
  expect(new Date(summary.get(workspaceId)!.lastCall!)).toEqual(calls[2].createdAt);
  await updateLead(workspaceId, id, "called_back", "one");
  expect((await clientActivity([workspaceId])).get(workspaceId)?.urgent).toBe(0);
  expect((await listLeads(workspaceId, true)).find(l => l.id === id)?.status).toBe("called_back");
  await updateLead(workspaceId, id, "new", "one");
  expect(await listLeads(workspaceId)).toHaveLength(3);
});

it("requires a calendar event for booked status", async () => {
  const { workspaceId } = await seedWorld();
  const startAt = new Date();
  const endAt = new Date(+startAt + 3600000);
  const [visit] = await db.insert(appointments).values({
    workspaceId, startAt, endAt, blockedUntil: endAt, source: "form", status: "booked",
    googleCalendarId: "cal1", googleEventId: "event",
  }).returning();
  await db.insert(jobs).values({ workspaceId, appointmentId: visit.id, timezone: "UTC" });
  expect(await listLeads(workspaceId)).toHaveLength(0);
  expect((await listLeads(workspaceId, true))[0].status).toBe("booked");
  expect(await listAppointments(workspaceId, 200, "America/Chicago")).toHaveLength(1);
  await db.update(appointments).set({ googleEventId: null }).where(eq(appointments.workspaceId, workspaceId));
  expect((await listLeads(workspaceId, true))[0].status).toBe("needs_review");
  expect(await listAppointments(workspaceId, 200, "America/Chicago")).toHaveLength(0);
});
