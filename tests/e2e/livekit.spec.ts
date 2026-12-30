import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { conversations, livekitCalls, toolReceipts, workspaces } from "@/lib/db/schema";
import { encrypt } from "@/lib/crypto";

test("admin can order providers, pause a fallback and save a phone draft locally", async ({page}) => {
  const slug = "voice-" + randomUUID().slice(0, 10);
  const [workspace] = await db.insert(workspaces).values({
    slug, name: "Voice test", webhookSecretEncrypted: encrypt(randomUUID()),
  }).returning({id:workspaces.id});
  try {
    await page.goto("/login");
    await page.getByLabel("Email").fill(process.env.E2E_ADMIN_EMAIL!);
    await page.getByLabel("Password").fill(process.env.E2E_ADMIN_PASSWORD!);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(url => url.pathname === "/" || url.pathname === "/workspaces/new");
    await page.goto(`/w/${slug}/agent/livekit`);
    await page.getByLabel("Enable LiveKit").check();
    await page.getByRole("button",{name:"Add language model"}).click();
    await page.getByLabel("Language model 2 model").fill("openai/gpt-4.1");
    await page.getByLabel("Move up Language model 2").click();
    await page.getByLabel("Language model 2 enabled").uncheck();
    await page.getByLabel("Phone number (E.164)").fill("+12025550123");
    const save = page.getByRole("button",{name:"Save LiveKit settings"});
    await save.click();
    await expect(page.getByText(/Enter both a number/)).toBeVisible();
    await page.getByLabel("Dispatch rule name").fill("demo-inbound");
    await page.getByLabel("Daily alert threshold").fill("4.50");
    await save.click();
    await expect(page.getByText("Saved. Changes apply to new calls.")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Draft only · demo-inbound")).toBeVisible();
    await expect(page.getByLabel("Language model 1 model")).toHaveValue("openai/gpt-4.1");
    await expect(page.getByLabel("Language model 2 enabled")).not.toBeChecked();
    await expect(page.getByLabel("Daily alert threshold")).toHaveValue("4.5");
    const callId = "livekit:" + randomUUID();
    const workspaceId = workspace.id;
    const [call] = await db.insert(conversations).values({workspaceId, externalId:callId, channel:"web_voice"}).returning();
    await db.insert(livekitCalls).values({workspaceId, conversationId:call.id, settings:{}});
    await db.insert(toolReceipts).values({workspaceId, callId, toolCallId:randomUUID(), name:"check_availability"});
    await page.goto(`/w/${slug}/conversations/${call.id}`);
    await page.getByText("Hub tool calls (1)").click();
    await expect(page.getByText(/UTC · check_availability/)).toBeVisible();
  } finally {
    await db.delete(workspaces).where(eq(workspaces.id,workspace.id));
  }
});
