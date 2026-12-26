import { approvedModel } from "@/lib/model-policy";
import { describe, expect, it } from "vitest";
import { blankConfig, voiceConfig, estimate, type Telemetry } from "@/lib/livekit/options";

describe("LiveKit cost estimates", () => {
  const model = { layer: "stt" as const, model: "example/model", provider: "example",
    seconds: 30, input: 0, output: 0, characters: 0 };
  const usage: Telemetry = { models: [model], health: [] };
  it("distinguishes unpriced calls from free usage", () => {
    const rates = { ...blankConfig.rates, session: 0, stt: 0 };
    expect(estimate(rates, 60, { ...usage, models: [] })).toBeNull();
    expect(estimate({ ...rates, stt: null }, 60, usage)).toBeNull();
    expect(estimate(rates, 60, usage)).toBe("0.0000");
  });
  it("includes usage from multiple providers without charging phone time", () => {
    expect(estimate({ ...blankConfig.rates, stt: 0.4, session: 0.02, phone: 2 }, 90, {
      models: [model, { ...model, provider: "backup", seconds: 15 }], health: [],
    })).toBe("0.3300");
  });
});


it("rejects unreviewed routing aliases across all three voice layers", () => {
  for (const layer of ["stt","llm","tts"]) {
    const entries = [{model:"unknown/auto", enabled:true, ...(layer==="tts"?{voice:"demo"}:{})}];
    expect(voiceConfig.safeParse({...blankConfig,[layer]:entries}).success).toBe(false);
  }
  expect(approvedModel("unapproved/gpt-4.1")).toBe(false);
  expect(approvedModel("xai/grok-4-1-fast-non-reasoning")).toBe(true);
});
