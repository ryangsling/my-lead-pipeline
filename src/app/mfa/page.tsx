import { redirect } from "next/navigation";
import { adminIdentity } from "@/lib/auth";
import { Verify } from "./verify";

export default async function Page() {
  const identity = await adminIdentity().catch(() => null);
  if (!identity) redirect("/login");
  const factors = (identity.user.factors ?? []).filter(f => f.status === "verified");
  return <main className="mx-auto max-w-sm space-y-4 p-6">
    <h1 className="text-xl font-semibold">Verify your admin account</h1>
    <Verify enrolled={factors.length > 0} ids={factors.filter(f => f.factor_type === "totp").map(f => f.id)} />
  </main>;
}
