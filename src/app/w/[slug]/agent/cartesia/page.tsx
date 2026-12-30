import { DateTime } from "luxon";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { StatusBadge } from "@/components/admin-display";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requireAdmin, requireAdminOrRedirect } from "@/lib/auth";
import { getBookingSettings, listServices } from "@/lib/booking/settings";
import { readSettings, saveSettings } from "@/lib/cartesia/settings";
import { env } from "@/lib/env";
import { listChannels } from "@/lib/notifications/channels";
import { getWorkspaceBySlug } from "@/lib/workspaces";

const notices = {
  created: "Saved and paused. Send a signed test event from Cartesia, then refresh this page.",
  saved: "Settings saved.",
  duplicate: "This agent is already connected. Check the agent ID.",
  invalid: "Check the agent ID, credentials and selected services.",
  untested: "Send a signed test event before enabling tools.",
};

export default async function CartesiaPage({ params, searchParams }: PageProps<"/w/[slug]/agent/cartesia">) {
  await requireAdminOrRedirect();
  const { slug } = await params;
  const w = await getWorkspaceBySlug(slug);
  if (!w || w.status !== "active") notFound();
  const [config, services, calendar, channels] = await Promise.all([
    readSettings(w.id), listServices(w.id), getBookingSettings(w.id), listChannels(w.id),
  ]);
  const base = "/w/" + slug;
  const path = base + "/agent/cartesia";
  const url = new URL("/api/cartesia/" + (config?.agentId ?? "YOUR_AGENT_ID"), env.APP_URL).href;
  const result = String((await searchParams).result);
  const missing = ["lead_captured", "urgent_callback", "booking_new"].filter(event =>
    !channels.some(c => c.active && c.events.includes(event)));

  async function save(form: FormData) {
    "use server";
    await requireAdmin();
    const current = await getWorkspaceBySlug(slug);
    if (!current || current.status !== "active") notFound();
    const result = await saveSettings(current.id, form);
    revalidatePath(path);
    redirect(path + "?result=" + result);
  }

  return <div className="space-y-5">
    <Link className="underline" href={base + "/agent"}>Back to Agent</Link>
    <div className="flex flex-wrap items-center gap-3">
      <h1>Cartesia</h1>
      <StatusBadge status={!config ? "not_configured" : config.enabled ? "enabled" : "paused"} />
    </div>
    {Object.hasOwn(notices, result) && <p role="status">{notices[result as keyof typeof notices]}</p>}
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <form action={save} className="grid min-w-0 gap-5">
        <Card>
          <CardHeader><CardTitle>Inbound phone agent</CardTitle></CardHeader>
          <CardContent className="grid gap-4">
            <label className="grid gap-2">Agent ID
              <Input name="agentId" required defaultValue={config?.agentId} readOnly={!!config} placeholder="agent_..." />
            </label>
            <label className="grid gap-2">Webhook signing secret
              <Input type="password" autoComplete="new-password" name="secret" required={!config} placeholder={config ? "Saved · leave blank to keep" : "whsec_..."} />
            </label>
            <label className="grid gap-2">Tool token
              <Input type="password" autoComplete="new-password" name="token" required={!config} minLength={32} maxLength={128} placeholder={config ? "Saved · leave blank to keep" : "Random URL-safe token, 32–128 characters"} />
            </label>
            <p className="text-muted-foreground">Changing the signing secret pauses tools until you test the webhook again.</p>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="enabled" disabled={!config?.testedAt} defaultChecked={config?.enabled} />
              Enable inbound Hub tools
            </label>
            <p className="text-muted-foreground">Pausing blocks Hub tools. Cartesia still answers the phone.</p>
          </CardContent>
        </Card>
        {config && <Card>
          <CardHeader><CardTitle>Confirmed bookings</CardTitle></CardHeader>
          <CardContent className="grid gap-3">
            <p>Leave services unchecked to collect requests. Enable each service only after a successful calendar test. The Booking page can still require manual confirmation.</p>
            {services.filter(s => s.active).map(s => <label key={s.id} className="flex items-center gap-2">
              <input type="checkbox" name="service" value={s.id} defaultChecked={config.confirmedServices.includes(s.id)} />{s.name}{s.requestOnly && " (request only in Booking)"}
            </label>)}
            {(!calendar?.googleCalendarId || calendar.publicBookingRequestOnly) &&
              <Link href={base + "/booking"} className="underline">Check calendar connection and workspace request-only mode before confirming visits.</Link>}
          </CardContent>
        </Card>}
        <Button type="submit" className="justify-self-start">Save Cartesia settings</Button>
      </form>
      <Card className="min-w-0">
        <CardHeader><CardTitle>Connection checklist</CardTitle></CardHeader>
        <CardContent className="grid min-w-0 gap-4">
          <p>Last signed webhook test · {config?.testedAt ? DateTime.fromJSDate(config.testedAt, { zone: w.timezone }).toFormat("d LLL yyyy, HH:mm ZZZZ") : "No test received"}</p>
          <p>Use the same webhook for pre-call and post-call events. Send a test from Cartesia, then refresh.</p>
          <code className="break-all text-xs">{url}/events</code>
          <p>Set up four POST tools using these URLs.</p>
          {["check_availability", "book_appointment", "capture_lead", "notify_urgent"].map(name =>
            <code className="break-all text-xs" key={name}>{url}/tools/{name}</code>)}
          <p>Use a secret for X-Hub-Token. Bind X-Cartesia-Call-Id to system__conversation_id and X-Cartesia-Agent-Id to system__agent_id.</p>
          <Link href={base + "/notifications"} className="underline">
            {missing.length ? "Missing alert subscriptions · " + missing.join(", ").replaceAll("_", " ") : "Review notification delivery"}
          </Link>
        </CardContent>
      </Card>
    </div>
  </div>;
}
