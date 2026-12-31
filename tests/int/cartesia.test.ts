import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { Webhook } from "standardwebhooks";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { handleEvent } from "@/lib/cartesia/events";
import { handleTool } from "@/lib/cartesia/tools";
import { readSettings, saveSettings } from "@/lib/cartesia/settings";
import { encrypt } from "@/lib/crypto";
import { db } from "@/lib/db/client";
import { appointments, calendars, cartesiaAgents, conversations, deletionLog, jobs, messages, notificationChannels,
  notificationLog, services, webhookEvents, workspaces } from "@/lib/db/schema";
import { conversationAlerts } from "@/lib/notifications/channels";
import { deleteContact } from "@/lib/privacy/erase";
import { google, googleServer, seedWorld, slot, startGoogle } from "./helpers/world";

const send = vi.hoisted(() => vi.fn(async () => "accepted"));
vi.mock("@/lib/notifications/transport", () => ({
  prepareDelivery: async () => ({ kind: "telegram", fingerprint: "fixture" }), sendMessage: send,
}));
const secret = "whsec_" + randomBytes(32).toString("base64");
const token = randomBytes(32).toString("hex");
const agent = "agent_test", call = "ac_test";
const contact = { name: "Sam", phone: "8305550142", problem: "Routine pump-out", zip: "78666", address: "42 Oak Road" };
const service = "Pump-out";
let workspaceId: string, serviceId: string;
const pending: (() => Promise<void>)[] = [];
const defer = (fn: () => Promise<void>) => { pending.push(fn); };
async function flush() { for (const fn of pending.splice(0)) await fn(); }

function event(type = "call_initiation", changes = {}, key = secret, time = new Date()) {
  const body = JSON.stringify({ type, timestamp: time.toISOString(), data: {
    id: call, agent_id: agent, status: "completed", telephony_params: { direction: "inbound" },
    start_time: new Date(+time - 60000).toISOString(), end_time: time.toISOString(),
    transcript: [{ role: "user", text: "Need service" }, { role: "assistant", text: "I can help" }],
    analysis: { summary: "Service requested." }, ...changes,
  } });
  const id = crypto.randomUUID();
  return handleEvent(new Request("https://example.test/", { method: "POST", body, headers: {
    "webhook-id": id, "webhook-timestamp": String(Math.floor(+time / 1000)),
    "webhook-signature": new Webhook(key).sign(id, time, body),
  } }), agent, defer);
}

function tool(name: string, args: object, key = token, id = call) {
  return handleTool(new Request("https://example.test/", { method: "POST", body: JSON.stringify(args),
    headers: { "x-cartesia-call-id": id, "x-cartesia-agent-id": agent, "x-hub-token": key },
  }), agent, name, defer);
}

async function offer() {
  const res = await tool("check_availability", { service, zip: contact.zip, date: slot(2, 10).toISODate() });
  const { data } = await res.json();
  return { ...contact, service, confirmed: true, slot_id: data.options[0].slot_id };
}

async function finish(outcome: string, alert: string) {
  await flush();
  expect(send).toHaveBeenCalledTimes(1);
  expect((await event("call_ended")).status).toBe(204);
  expect((await event("call_ended")).status).toBe(204);
  await flush();
  expect(send).toHaveBeenCalledTimes(1);
  expect(await db.select().from(conversations)).toMatchObject([{ outcome, durationS: 60 }]);
  expect(await db.select().from(jobs)).toHaveLength(1);
  expect(await db.select().from(messages)).toHaveLength(2);
  expect(await db.select().from(notificationLog)).toMatchObject([{ event: alert, status: "sent" }]);
  const [lead] = await db.select().from(jobs);
  expect(await conversationAlerts(workspaceId, lead.conversationId!, lead.appointmentId)).toMatchObject([{ event: alert }]);
  expect(await conversationAlerts(crypto.randomUUID(), lead.conversationId!, lead.appointmentId)).toEqual([]);
  expect((await tool("capture_lead", contact)).status).toBe(409);
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  await startGoogle();
});
afterAll(() => googleServer.close());
beforeEach(async () => {
  send.mockClear();
  pending.length = 0;
  ({ workspaceId, serviceId } = await seedWorld());
  await db.update(workspaces).set({ country: "US", serviceZips: [contact.zip] }).where(eq(workspaces.id, workspaceId));
  await db.update(services).set({ name: service }).where(eq(services.workspaceId, workspaceId));
  await db.insert(cartesiaAgents).values({ workspaceId, agentId: agent, enabled: true,
    toolTokenEncrypted: encrypt(token), signingSecretEncrypted: encrypt(secret) });
  await db.insert(notificationChannels).values({ workspaceId, type: "telegram", target: "fixture",
    events: ["booking_new", "urgent_callback", "lead_captured", "call_no_booking"] });
});

it("requires signed inbound initiation, the bound agent and authenticated tools", async () => {
  expect((await event("call_initiation", {}, "whsec_" + randomBytes(32).toString("base64"))).status).toBe(401);
  expect((await event("call_initiation", {}, secret, new Date(Date.now() - 600000))).status).toBe(401);
  expect((await event("call_initiation", { agent_id: "agent_else" })).status).toBe(403);
  expect((await tool("capture_lead", contact)).status).toBe(403);
  expect((await event()).status).toBe(200);
  expect((await tool("capture_lead", contact, "wrong")).status).toBe(401);
  expect((await tool("capture_lead", contact, token, "ac_other")).status).toBe(403);
  expect((await tool("capture_lead", { ...contact, workspaceId })).status).toBe(400);
  await expect((await tool("capture_lead", { ...contact, phone: "1234567890" })).json()).resolves.toMatchObject({ result: expect.stringContaining("phone number") });
  expect(await db.select().from(jobs)).toHaveLength(0);
});

it("starts with request-only pump-outs, requires confirmation and deduplicates retries", async () => {
  await event();
  const args = await offer();
  expect((await tool("book_appointment", { ...args, confirmed: false })).status).toBe(400);
  expect(await db.select().from(jobs)).toHaveLength(0);
  for (const reply of await Promise.all([tool("book_appointment", args), tool("book_appointment", args)]))
    expect(await reply.json()).toMatchObject({ data: { requested: true } });
  expect(google.calls).not.toContain("insert");
  await finish("lead", "lead_captured");
});

it("sends one urgent alert for a backup and blocks booking", async () => {
  await event();
  const args = await offer();
  await tool("notify_urgent", { ...contact, problem: "Sewage backup", urgency: "emergency" });
  expect((await (await tool("book_appointment", args)).json()).result).toContain("urgent callback");
  expect(await db.select().from(appointments)).toHaveLength(0);
  await finish("urgent", "urgent_callback");
});

it("declines an outside ZIP and keeps the requested callback", async () => {
  await event();
  const outside = { ...contact, zip: "10001" };
  expect((await (await tool("check_availability", { service, zip: outside.zip })).json()).result).toContain("outside");
  await tool("capture_lead", outside);
  await finish("lead", "lead_captured");
});

it.each(["off", "connected", "request-only"])("checks a service with calendar %s", async state => {
  await db.update(cartesiaAgents).set({ confirmedServices: [serviceId] }).where(eq(cartesiaAgents.workspaceId, workspaceId));
  await event();
  const args = await offer();
  if (state === "off") google.failFreeBusy = true;
  if (state === "request-only") await db.update(calendars).set({ publicBookingRequestOnly: true }).where(eq(calendars.workspaceId, workspaceId));
  const reply = await (await tool("book_appointment", args)).json();
  if (state === "connected") {
    expect(reply.data.appointmentId).toBeTruthy();
    expect(google.events.size).toBe(1);
    await finish("booked", "booking_new");
  } else {
    expect(reply.data.requested).toBe(true);
    expect(await db.select().from(appointments)).toHaveLength(0);
    await finish("lead", "lead_captured");
  }
});

it("honors pause, records signed connection tests and ignores preview tool attempts", async () => {
  await db.update(cartesiaAgents).set({ enabled: false }).where(eq(cartesiaAgents.workspaceId, workspaceId));
  expect((await event("webhook_test")).status).toBe(204);
  expect((await db.select().from(cartesiaAgents))[0].testedAt).toBeTruthy();
  await event();
  expect((await tool("capture_lead", contact)).status).toBe(403);
  expect(await db.select().from(conversations)).toHaveLength(0);
});

it("erases local receipts and ignores late reports without creating Vapi deletion tasks", async () => {
  await event();
  await tool("capture_lead", contact);
  await finish("lead", "lead_captured");
  const [job] = await db.select().from(jobs);
  await deleteContact(workspaceId, job.contactId!);
  await event("call_ended");
  expect(await db.select().from(conversations)).toHaveLength(0);
  expect(await db.select().from(webhookEvents)).toHaveLength(0);
  expect(await db.select().from(deletionLog).where(eq(deletionLog.kind, "vapi"))).toHaveLength(0);
});

it("binds once, keeps credentials encrypted and requires a new signed test after rotation", async () => {
  await db.delete(cartesiaAgents).where(eq(cartesiaAgents.workspaceId, workspaceId));
  const form = new FormData();
  form.set("agentId", agent);
  form.set("secret", secret);
  form.set("token", token);
  form.set("enabled", "on");
  expect(await saveSettings(workspaceId, form)).toBe("created");
  const stored = await readSettings(workspaceId);
  expect(stored).toMatchObject({ enabled: false, confirmedServices: [], testedAt: null });
  expect(stored).not.toHaveProperty("toolTokenEncrypted");
  const [record] = await db.select().from(cartesiaAgents);
  expect(record.signingSecretEncrypted).not.toEqual(secret);
  expect(record.toolTokenEncrypted).not.toEqual(token);
  const [other] = await db.insert(workspaces).values({ slug: "other", name: "Other", webhookSecretEncrypted: "unused" }).returning();
  expect(await saveSettings(other.id, form)).toBe("duplicate");
  form.delete("secret");
  form.delete("token");
  expect(await saveSettings(workspaceId, form)).toBe("untested");
  await event("webhook_test");
  form.set("service", crypto.randomUUID());
  expect(await saveSettings(workspaceId, form)).toBe("invalid");
  form.set("service", serviceId);
  expect(await saveSettings(workspaceId, form)).toBe("saved");
  expect(await readSettings(workspaceId)).toMatchObject({ enabled: true, confirmedServices: [serviceId] });
  form.set("secret", "whsec_" + randomBytes(32).toString("base64"));
  await saveSettings(workspaceId, form);
  expect(await readSettings(workspaceId)).toMatchObject({ enabled: false, testedAt: null });
  expect((await event("webhook_test")).status).toBe(401);
});

it("keeps spoken text when a Cartesia call includes tool and metric turns", async () => {
  await event();
  const reply = await event("call_ended", { transcript: [
    { role: "user", text: "Monday morning" },
    { role: "system", log_metric: {} },
    { role: "assistant", tool_calls: [{ name: "capture_lead" }] },
    { role: "tool", text: null },
    { role: "assistant", text: "Request saved" },
  ] });
  expect(reply.status).toBe(204);
  expect((await db.select().from(messages)).map(row => row.content).sort())
    .toEqual(["Monday morning", "Request saved"]);
});
