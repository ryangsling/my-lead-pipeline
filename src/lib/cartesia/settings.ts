import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { encrypt } from "@/lib/crypto";
import { db } from "@/lib/db/client";
import { cartesiaAgents, services } from "@/lib/db/schema";
import { agentId } from "./binding";

const input = z.object({
  agentId,
  secret: z.union([z.literal(""), z.string().regex(/^whsec_[A-Za-z0-9+/]{22,256}={0,2}$/)]),
  token: z.union([z.literal(""), z.string().regex(/^[A-Za-z0-9_-]{32,128}$/)]),
  enabled: z.boolean(),
  confirmedServices: z.array(z.uuid()),
});

export async function readSettings(workspaceId: string) {
  const [record] = await db.select({ agentId: cartesiaAgents.agentId, enabled: cartesiaAgents.enabled,
    confirmedServices: cartesiaAgents.confirmedServices, testedAt: cartesiaAgents.testedAt,
  }).from(cartesiaAgents).where(eq(cartesiaAgents.workspaceId, workspaceId));
  return record;
}

export async function saveSettings(workspaceId: string, form: FormData) {
  const parsed = input.safeParse({
    agentId: form.get("agentId"), token: form.get("token") ?? "", secret: form.get("secret") ?? "",
    enabled: form.has("enabled"), confirmedServices: form.getAll("service"),
  });
  if (!parsed.success) return "invalid";
  const { agentId, secret, token, enabled, confirmedServices } = parsed.data;
  return db.transaction(async tx => {
    const [prior] = await tx.select().from(cartesiaAgents).where(eq(cartesiaAgents.workspaceId, workspaceId)).for("update");
    if (!prior) {
      if (!secret || !token) return "invalid";
      const created = await tx.insert(cartesiaAgents).values({ workspaceId, agentId,
        signingSecretEncrypted: encrypt(secret), toolTokenEncrypted: encrypt(token),
      }).onConflictDoNothing().returning({ id: cartesiaAgents.workspaceId });
      return created.length ? "created" : "duplicate";
    }
    if (prior.agentId !== agentId) return "invalid";
    const allowed = await tx.select({ id: services.id }).from(services)
      .where(and(eq(services.workspaceId, workspaceId), eq(services.active, true)));
    if (confirmedServices.some(id => !allowed.some(s => s.id === id))) return "invalid";
    if (enabled && !prior.testedAt && !secret) return "untested";
    await tx.update(cartesiaAgents).set({
      signingSecretEncrypted: secret ? encrypt(secret) : undefined,
      toolTokenEncrypted: token ? encrypt(token) : undefined,
      testedAt: secret ? null : undefined, updatedAt: new Date(),
      enabled: enabled && !secret, confirmedServices,
    }).where(eq(cartesiaAgents.workspaceId, workspaceId));
    return secret ? "created" : "saved";
  });
}
