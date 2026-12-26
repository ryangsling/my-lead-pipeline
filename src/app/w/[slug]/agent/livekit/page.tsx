import Link from "next/link";
import { notFound } from "next/navigation";
import { DateTime } from "luxon";
import { requireAdminOrRedirect } from "@/lib/auth";
import { getWorkspaceBySlug } from "@/lib/workspaces";
import { activeAgent } from "@/lib/livekit/config";
import { dashboard } from "@/lib/livekit/dashboard";
import { blankConfig, voiceConfig } from "@/lib/livekit/options";
import { LiveKitSettings } from "@/components/livekit-settings";
import { LiveKitTestCall } from "@/components/livekit-test-call";

export default async function LiveKitPage({params}: PageProps<"/w/[slug]/agent/livekit">) {
  await requireAdminOrRedirect();
  const {slug} = await params;
  const w = await getWorkspaceBySlug(slug);
  if (!w || w.status !== "active") notFound();
  const [[agent], stats] = await Promise.all([activeAgent(w.id),dashboard(w.id,w.timezone)]);
  const config = voiceConfig.safeParse(agent?.config).data;
  const { costs, recent, failures, lastSeen } = stats;
  const time = (date:Date) => DateTime.fromJSDate(date).setZone(w.timezone).toFormat("LLL d, h:mm a");
  const ready = !!(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET && process.env.HUB_VOICE_SECRET);
  const worker = !lastSeen ? "No heartbeat yet" : stats.asOf-lastSeen.getTime() < 90000 ? "Seen recently" : "Idle or offline";
  return <div className="space-y-5">
    <Link href={`/w/${slug}/agent`} className="text-sm underline">Back to Agent</Link>
    <Link href={`/w/${slug}/notifications`} className="ml-4 text-sm underline">Notification delivery log</Link>
    <h1 className="page-accent">LiveKit · {w.name}</h1>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[
        ["Agent · hub-voice",config?.enabled ? "Enabled" : agent && !config ? "Invalid settings" : "Disabled", ready ? "Credentials present, unverified" : "Missing server configuration"],
        ["Worker",worker,lastSeen ? time(lastSeen) : "Reported during calls"],
        ["Phone",config?.phone || "Unassigned",config?.rule ? "Draft only · " + config.rule : "No dispatch configured"],
        ["Today · " + w.timezone,"$"+Number(costs.total).toFixed(4),costs.calls+" calls · "+costs.missing+" unpriced"],
      ].map(([title,value,note])=><section key={title} className="rounded-xl border bg-card p-4">
        <h2 className="text-sm text-muted-foreground">{title}</h2><p className="my-2 break-words text-lg font-semibold">{value}</p>
        <p className="break-words text-sm">{note}</p></section>)}
    </div>
    {costs.over && <p role="alert" className="rounded-lg border border-amber-500 p-3">Daily cost threshold of ${costs.threshold} reached.</p>}
    {config?.enabled && <LiveKitTestCall workspaceId={w.id} />}
    <section className="space-y-2 rounded-xl border p-4">
      <h2 className="font-semibold">Failed webhooks and reports</h2>
      {!failures.length && <p className="text-sm text-muted-foreground">No recorded failures</p>}
      {failures.map(f=><p key={f.id}>{time(f.at)} · {f.type} · {f.error}</p>)}
      <details className="text-sm"><summary>Webhook path</summary><code className="break-all">/api/livekit/webhook?workspaceId={w.id}</code></details>
    </section>
    <LiveKitSettings key={w.id} workspaceId={w.id} initial={config ?? blankConfig} threshold={costs.threshold} health={stats.health}/>
    <section className="space-y-2 rounded-xl border p-4"><h2 className="font-semibold">Recent test calls</h2>
      {!recent.length && <p>No calls yet</p>}
      {recent.map(c=><Link key={c.id} href={`/w/${slug}/conversations/${c.id}`} className="flex flex-wrap justify-between gap-2 border-t py-3 hover:underline">
        <span>{time(c.at!)} · {c.summary ?? (!c.end && stats.asOf-c.at!.getTime()>900000 ? "Missing final report" : "Awaiting report")}</span>
        <span>{c.duration ?? "—"} s · {c.cost ? "$"+c.cost : "Unpriced"}</span>
      </Link>)}
    </section>
  </div>;
}
