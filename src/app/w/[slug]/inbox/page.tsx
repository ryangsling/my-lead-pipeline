import { DateTime } from "luxon";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState, StatusBadge } from "@/components/admin-display";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireAdmin, requireAdminOrRedirect } from "@/lib/auth";
import { channelLabel } from "@/lib/crm/format";
import { listLeads, updateLead } from "@/lib/crm/inbox";
import { getWorkspaceBySlug } from "@/lib/workspaces";

export default async function Inbox({ params, searchParams }: PageProps<"/w/[slug]/inbox">) {
  const { email } = await requireAdminOrRedirect();
  const { slug } = await params;
  const workspace = await getWorkspaceBySlug(slug);
  if (!workspace || workspace.status !== "active") notFound();
  const query = await searchParams;
  const all = query.view === "all";
  const page = Math.max(1, Math.min(100000, Math.floor(Number(query.page)) || 1));
  const leads = await listLeads(workspace.id, all, page);
  const base = `/w/${slug}`;
  const path = base + "/inbox";
  const href = (n: number) => path + `?view=${all ? "all" : "open"}&page=${n}`;

  async function change(id: string, data: FormData) {
    "use server";
    const admin = await requireAdmin();
    const current = await getWorkspaceBySlug(slug);
    if (!current || current.status !== "active") notFound();
    await updateLead(current.id, id, String(data.get("action")), admin.email);
    revalidatePath(path);
    revalidatePath(base);
    revalidatePath("/");
  }

  return <>
    <h1>Lead inbox</h1>
    <p className="mt-2 text-muted-foreground">Urgent leads, callbacks and booking requests · {workspace.timezone.replaceAll("_", " ")}</p>
    <nav className="my-6 flex gap-2" aria-label="Lead views">
      <Link href={path} className={buttonVariants({ variant: all ? "outline" : "default" })}>Open</Link>
      <Link href={path + "?view=all"} className={buttonVariants({ variant: all ? "default" : "outline" })}>All leads</Link>
    </nav>
    <div className="grid gap-4">
      {!leads.length && <EmptyState>{all ? "No leads on this page." : "No leads waiting for follow-up."}</EmptyState>}
      {leads.slice(0, 25).map(lead => <Card key={lead.id}>
        <CardContent className="grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={lead.appointmentId ? "visit" : ["urgent", "callback", "booking_request"][lead.priority]} />
            <StatusBadge status={lead.status} />
            <span className="ml-auto text-muted-foreground">{channelLabel[lead.channel ?? ""] ?? "Website"} · {DateTime.fromJSDate(lead.createdAt, { zone: workspace.timezone }).toFormat("d LLL yyyy, HH:mm")}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <h2 className="break-words text-lg font-medium">{lead.name || "Unknown caller"}</h2>
            {lead.phone && <a href={"tel:" + lead.phone} className="underline">{lead.phone}</a>}
            {lead.conversationId && <Link href={base + "/conversations/" + lead.conversationId} className="underline">Conversation</Link>}
            {lead.appointmentId && <Link href={base + "/appointments"} className="underline">Appointments</Link>}
          </div>
          {lead.service && <p className="break-words font-medium">{lead.service}</p>}
          {lead.problem && <p className="break-words text-muted-foreground">{lead.problem}</p>}
          {lead.preferred && <p className="break-words">Preferred time · {lead.preferred}</p>}
          {!lead.appointmentId && <form action={change.bind(null, lead.id)} className="flex flex-wrap items-center gap-2 border-t pt-3">
            <span className="mr-auto break-all text-muted-foreground">{lead.assignedTo || "Unassigned"}</span>
            {(!lead.assignedTo || lead.assignedTo === email) &&
              <Button type="submit" name="action" value={lead.assignedTo ? "release" : "claim"} variant="outline">{lead.assignedTo ? "Unassign" : "Assign to me"}</Button>}
            {lead.status !== "new" && <Button type="submit" name="action" value="new" variant="outline">Reopen</Button>}
            {lead.status !== "lost" && <Button type="submit" name="action" value="lost" variant="outline">Lost</Button>}
            {lead.status === "new" && <Button type="submit" name="action" value="called_back">Called back</Button>}
          </form>}
        </CardContent>
      </Card>)}
    </div>
    <nav className="mt-5 flex justify-between" aria-label="Lead pages">
      {page > 1 && <Link href={href(page - 1)}>Previous</Link>}
      {leads.length > 25 && <Link className="ml-auto" href={href(page + 1)}>Next</Link>}
    </nav>
  </>;
}
