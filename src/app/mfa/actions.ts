"use server";

import { redirect } from "next/navigation";
import { adminIdentity } from "@/lib/auth";

export async function verify(form: FormData): Promise<{ error?: string; qr?: string; id?: string }> {
  const { supabase, user } = await adminIdentity();
  const mfa = supabase.auth.mfa;
  const factors = user.factors ?? [];
  const id = String(form.get("factor") ?? "");
  const code = String(form.get("code") ?? "");
  const enrolled = factors.filter(f => f.status === "verified");
  if (form.get("setup") && !enrolled.length) {
    const { data, error } = await mfa.enroll({ factorType: "totp", issuer: "Incodet Agent Hub" });
    if (error) return { error: "Enrollment unavailable. Check Supabase MFA settings." };
    return { qr: data.totp.qr_code, id: data.id };
  }
  const allowed = enrolled.length ? enrolled : factors;
  if (/^\d{6}$/.test(code) && allowed.some(f => f.factor_type === "totp" && f.id === id)) {
    const { error } = await mfa.challengeAndVerify({ factorId: id, code });
    if (!error) redirect("/");
  }
  return { error: "Verification failed. Try a fresh code.", id };
}
