import { DateTime } from "luxon";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logout } from "@/app/login/actions";
import { StatusBadge } from "@/components/admin-display";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireAdminOrRedirect } from "@/lib/auth";
import { clientActivity } from "@/lib/crm/inbox";
import { listWorkspaces } from "@/lib/workspaces";

export default async function Home() {
  await requireAdminOrRedirect();
  const clients = await listWorkspaces();
  if (!clients.length) redirect("/workspaces/new");
  const activity = await clientActivity(clients.map(w => w.id));
  const rows = clients.map(w => ({ ...w, ...activity.get(w.id)! }))
    .sort((a, b) => b.urgent - a.urgent || b.open - a.open);

  return <main className="incodet-admin mx-auto max-w-6xl px-5 pb-12">
    <header className="mb-10 flex flex-wrap items-center gap-4 border-b py-5">
      <span className="mr-auto text-xl font-medium">Incodet Agent Hub</span>
      <Link href="/settings/integrations" className="hover:underline">Integrations</Link>
      <form action={logout}><Button variant="outline">Sign out</Button></form>
    </header>
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div><h1>Clients</h1>
        <p className="mt-2 text-muted-foreground">Urgent leads first. Call times are local to each workspace.</p>
      </div>
      <Link href="/workspaces/new" className={buttonVariants()}>New workspace</Link>
    </div>
    <Card className="gap-0 divide-y px-5 py-0">
      {rows.map(w => {
        const path = `/w/${w.slug}`;
        return <section key={w.id} className="grid items-center gap-4 py-5 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1.5fr_1fr_auto]">
          <div className="min-w-0">
            <Link href={path} className="break-words text-lg font-medium hover:underline">{w.name}</Link>
            <p className="text-muted-foreground">{w.timezone.replaceAll("_", " ")}</p>
          </div>
          <Link href={path + "/integrations"} className="hover:underline">
            <p className="mb-1 text-muted-foreground">Integration tests</p><StatusBadge status={w.health} />
          </Link>
          <div><p className="mb-1 text-muted-foreground">Last call</p>
            {w.lastCall ? DateTime.fromJSDate(new Date(w.lastCall), { zone: w.timezone }).toFormat("d LLL yyyy, HH:mm") : "No calls yet"}
          </div>
          <div><p className="mb-1 text-muted-foreground">{w.open} open</p>
            <span className={w.urgent ? "font-medium text-destructive" : ""}>{w.urgent} urgent</span>
          </div>
          <Link href={path + "/inbox"} className={buttonVariants({ variant: "outline" })}>Open inbox</Link>
        </section>;
      })}
    </Card>
  </main>;
}
