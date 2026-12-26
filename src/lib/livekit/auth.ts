import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const dispatch = z.strictObject({ workspaceId: z.uuid(), callId: z.uuid() });

export async function authenticate(request: Request, maxLength = 8192) {
  const key = process.env.HUB_VOICE_SECRET;
  const stamp = request.headers.get("x-hub-time") ?? "";
  const signature = request.headers.get("x-hub-signature") ?? "";
  if (!key || key.length < 32 || !/^\d{10}$/.test(stamp) ||
      Math.abs(Date.now() / 1000 - Number(stamp)) > 60 || !/^[a-f0-9]{64}$/.test(signature)) return null;
  const body = await request.text();
  if (body.length > maxLength) return null;
  const expected = createHmac("sha256", key)
    .update([stamp, request.method, new URL(request.url).pathname, body].join("\n")).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) return null;
  try { return JSON.parse(body) as unknown; } catch { return null; }
}
