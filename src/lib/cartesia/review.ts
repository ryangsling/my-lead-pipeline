import { and, eq } from "drizzle-orm";
import { DateTime, Info } from "luxon";
import { z } from "zod";
import { getOpenSlots } from "@/lib/booking/availability";
import { coverageError, type ServiceArea } from "@/lib/booking/coverage";
import { decrypt } from "@/lib/crypto";
import { services, webhookEvents } from "@/lib/db/schema";
import type { PrivacyTransaction } from "@/lib/privacy/scope";
import { inPartOfDay } from "@/lib/tools/speak";

const text = z.string().trim().min(1).max(100).regex(/^[\p{L}\d .,'’#-]+$/u);
const site = {
  city: text, zip: z.string().trim().regex(/^\d{5}$/), problem: text,
  preferred_time: text.optional(),
};
const inquiry = z.strictObject(site);
export const requestDetails = inquiry.extend({
  name: text.refine(s => /^[\p{L}.'’-]+(?: +[\p{L}.'’-]+)+$/u.test(s) &&
    !/^(test caller|unknown caller|john doe|demo caller|not provided)$/i.test(s)),
  address: text.refine(s => /^\d+\w* +\S+/.test(s)),
  phone: z.string().regex(/^[+() .\d-]+$/).transform(s => s.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, ""))
    .pipe(z.string().regex(/^[2-9]\d{2}[2-9]\d{6}$/)),
});
export type RequestDetails = z.infer<typeof requestDetails>;
export type ReviewArea = ServiceArea & { timezone: string; workspaceId: string };

export function isBackup(problem: string) {
  return /\b(back[ -]?ups?|back(?:ing|ed|s)? up|overflow\w*|sewage (?:coming|rising|spilling|inside)|sewer spill)\b/i
    .test(problem.replace(/\b(?:no|without|not a) (?:sewage )?back[ -]?ups?\b/gi, ""));
}

export function requestedDate(phrase: string, now: DateTime) {
  const input = phrase.toLowerCase();
  const iso = input.match(/\b\d{4}-\d\d-\d\d\b/)?.[0];
  if (iso) return DateTime.fromISO(iso, { zone: now.zone }).toISODate();
  if (/\btomorrow\b/.test(input)) return now.plus({ days: 1 }).toISODate();
  if (/\btoday\b/.test(input)) return now.toISODate();
  const index = Info.weekdays("long", { locale: "en" }).findIndex(day => input.includes(day.toLowerCase()));
  if (index < 0) return null;
  const days = (index + 1 - now.weekday + 7) % 7;
  return now.plus({ days: days || 7 }).toISODate();
}

async function checkSite(tx: PrivacyTransaction, area: ReviewArea, input: z.infer<typeof inquiry>) {
  const outside = !!coverageError(area, input);
  const urgent = isBackup(input.problem);
  const preference = input.preferred_time ?? "";
  const date = requestedDate(preference, DateTime.now().setZone(area.timezone));
  const part = (["morning","afternoon","evening"] as const).find(p => preference.toLowerCase().includes(p)) ?? "any";
  const result = { outside, urgent, date, part };
  if (outside || urgent || !date || !/pump/i.test(input.problem)) return { ...result, calendar: "skipped" };
  const [service] = await tx.select({ id: services.id }).from(services).where(and(
    eq(services.workspaceId, area.workspaceId), eq(services.name, "Pump-out"), eq(services.active, true)));
  if (!service) return { ...result, calendar: "unavailable" };
  const slots = await getOpenSlots({ workspaceId: area.workspaceId, serviceId: service.id, from: date, to: date, fresh: true })
    .catch(() => null);
  const calendar = slots === null ? "unavailable" : slots.some(s => inPartOfDay(s.start, area.timezone, part)) ? "open" : "full";
  return { ...result, calendar };
}

type Check = Pick<Awaited<ReturnType<typeof checkSite>>, "outside" | "urgent" | "calendar">;
export function notice(check: Check) {
  if (check.outside) return "That is outside our service area. This is an inquiry only.";
  if (check.urgent) return "Stop using water. Keep children and pets away. Call a local septic company now. This urgent demo cannot send a truck.";
  if (check.calendar === "unavailable") return "I cannot check the calendar right now. This is a request only.";
  if (check.calendar === "full") return "That time is unavailable. This is a request only.";
  return "This is a request only. No visit is booked.";
}

const spell = (digits: string) => [...digits].map(d => "zero one two three four five six seven eight nine".split(" ")[Number(d)]).join(" ");
export const reviewQuestion = "Should I save this demo request?";
export function readback(d: RequestDetails, status: string) {
  const address = d.address.replace(/^\d+/, spell);
  const phone = d.phone.match(/^(...)(...)(....)$/)!.slice(1).map(spell).join(", ");
  return [status, d.name + ".", "Phone " + phone + ".", address + ", " + d.city + ", ZIP " + spell(d.zip) + ".",
    d.problem + ".", d.preferred_time && "Preference " + d.preferred_time + ".", reviewQuestion].filter(Boolean).join(" ");
}

export async function reviewTool(tx: PrivacyTransaction, area: ReviewArea, callId: string, name: string, args: unknown) {
  const parsed = (name === "review_request" ? requestDetails : inquiry).safeParse(args);
  if (!parsed.success) {
    const fields = parsed.error.issues.map(i => i.path.join(".")).join(", ");
    return Response.json({ ready: false, readback: "Please repeat the missing or incorrect details.",
      instruction: "Ask again for " + fields + ". Never use caller ID. Collect ten valid phone digits." });
  }
  if ("phone" in parsed.data) {
    const [init] = await tx.select({ raw: webhookEvents.raw }).from(webhookEvents).where(and(
      eq(webhookEvents.workspaceId, area.workspaceId), eq(webhookEvents.callId, callId),
      eq(webhookEvents.eventType, "call_initiation"), eq(webhookEvents.source, "cartesia")));
    const encrypted = (init?.raw as { encrypted?: string })?.encrypted;
    const from = encrypted && JSON.parse(decrypt(encrypted)).data.telephony_params?.from;
    if (from && from.replace(/\D/g, "").slice(-10) === parsed.data.phone) {
      const readback = "Please say a different, fictional ten-digit callback number for this demo.";
      return Response.json({ ready: false, readback, instruction: readback + " Never use caller ID. Review again after they answer." });
    }
  }
  const check = await checkSite(tx, area, parsed.data);
  const status = notice(check);
  if (name === "check_service") return Response.json({ ...check, result: status });
  return Response.json({ ...check, ready: true, readback: readback(requestDetails.parse(parsed.data), status),
    instruction: "Play this entire new review now using say_verbatim. For a correction or repeat use confirm_update. Wait for an explicit yes. Any change or repeat request cancels consent. Call review_request again with all current details and play the new review before asking for another yes." });
}
