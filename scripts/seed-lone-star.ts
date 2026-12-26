import { eq, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { encrypt } from "@/lib/crypto";
import { client, db } from "@/lib/db/client";
import { assistants, embeds, calendars, livekitAgents, services, workspaces } from "@/lib/db/schema";
import { voiceConfig } from "@/lib/livekit/options";

async function seed() {
  const target = new URL(process.env.DATABASE_URL!);
  if (!["localhost", "127.0.0.1"].includes(target.hostname) || target.pathname !== "/hub_demo")
    throw new Error("Use the local hub_demo database only");
  await db.transaction(async tx => {
    const [w] = await tx.insert(workspaces).values({
      name: "Lone Star Septic", slug: "lone-star-septic", niche: "Septic services",
      dailyCostAlertUsd: "4.00",
      timezone: "America/Chicago", country: "US", serviceCities: ["Grapevine", "Southlake", "Colleyville"],
      serviceZips: ["76051", "76092", "76034"], businessInfo: { serviceArea: "Grapevine, Texas and nearby DFW suburbs" },
      webhookSecretEncrypted: encrypt(randomBytes(32).toString("hex")),
    }).onConflictDoNothing().returning();
    const workspace = w ?? (await tx.select().from(workspaces)
      .where(eq(workspaces.slug, "lone-star-septic")))[0];
    const workspaceId = workspace.id;
    await tx.insert(embeds).values({
      workspaceId, publicKey: randomBytes(24).toString("hex"), voiceEnabled: false,
    }).onConflictDoNothing();
    const [existing] = await tx.select({ id: assistants.id }).from(assistants)
      .where(eq(assistants.workspaceId, workspaceId)).limit(1);
    if (!existing) await tx.insert(assistants).values({
      workspaceId, personaName: "Sam", firstMessage: "Welcome to the Lone Star Septic demo.",
      systemPrompt: "You are the receptionist for {{business_name}}, a fictional demo. Ask for fictional details only. Services: {{services}}. Check service area and availability and get explicit confirmation before booking. Never promise emergency dispatch.",
      knowledge: "All prices are example starting prices. The owner confirms final pricing based on tank size, access and condition. A repair estimate covers the visit only.",
    });
    if (!w) {
      await tx.update(livekitAgents).set({
        config: sql`jsonb_build_object('pricingFactors','tank size, access and condition','dailyCapCents',500,'noticePolicyApproved',true) || ${livekitAgents.config}`,
      }).where(eq(livekitAgents.workspaceId, workspaceId));
      return;
    }
    await tx.insert(livekitAgents).values({ workspaceId, config: voiceConfig.parse({
      pricingFactors: "tank size, access and condition", greeting: "Thanks for calling", recordingEnabled: true, noticePolicyApproved: true, dailyCapCents: 500,
      stt: ["deepgram/nova-3", "assemblyai/u3-rt-pro"],
      llm: ["openai/gpt-4.1-mini", "xai/grok-4-1-fast-non-reasoning", "openai/gpt-4.1"],
      tts: [
        { model: "cartesia/sonic-3", voice: "a0e99841-438c-4a64-b679-ae501e7d6091" },
        { model: "deepgram/aura-2", voice: "apollo-en" },
      ],
    }) });
    await tx.insert(calendars).values({ workspaceId, minNoticeHours: 4, slotStepMin: 30, maxDaysAhead: 30,
      workingHours: { ...Object.fromEntries(["mon","tue","wed","thu","fri","sat"]
        .map(day => [day, { open: "07:00", close: "18:00" }])), sun: null } });
    await tx.insert(services).values([
      { workspaceId, name: "Septic pumping", durationMin: 90, bufferMin: 30, priceText: "Starting at $450" },
      { workspaceId, name: "Inspection", durationMin: 60, bufferMin: 30, priceText: "Starting at $250" },
      { workspaceId, name: "Repair estimate visit", visitKind: "estimate", durationMin: 60, bufferMin: 30, priceText: "Starting at $150" },
    ]);
  });
}
seed().finally(() => client.end());
