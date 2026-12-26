import { approvedModel } from "@/lib/model-policy";
import { z } from "zod";

export const layers = ["stt", "llm", "tts"] as const;
export type Layer = typeof layers[number];
export const prices = {
  session: "Session minute", stt: "Speech minute", input: "1M input tokens",
  output: "1M output tokens", tts: "1,000 voice characters", phone: "Phone minute",
};
const rate = z.number().min(0).max(10000).nullable();
const identifier = z.string().trim().regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,149}$/);
const entry = z.strictObject({ model: identifier, enabled: z.boolean().default(true) });
const legacy = z.union([identifier.transform(model => ({ model, enabled: true })), entry]);
const chain = <T extends z.ZodType>(item: T) => z.array(item).min(1).max(5);
export const voiceConfig = z.strictObject({
  stt: chain(legacy), llm: chain(legacy), tts: chain(entry.extend({ voice: identifier })),
  greeting: z.string().trim().min(1).max(250),
  enabled: z.boolean().default(true),
  dailyCapCents: z.number().int().min(0).max(10000000).nullable().default(null),
  callReserveCents: z.number().int().min(1).max(100000).default(100),
  chatReserveCents: z.number().int().min(1).max(100000).default(5),
  noticePolicyApproved: z.boolean().default(false),
  pricingFactors: z.string().trim().max(160).default("the scope of work"),
  recordingNotice: z.string().trim().max(180).default(""),
  recordingEnabled: z.boolean().default(false),
  phone: z.string().trim().regex(/^(?:\+[1-9]\d{7,14})?$/).default(""),
  rule: z.string().trim().regex(/^(?:[a-zA-Z0-9][a-zA-Z0-9_-]{0,63})?$/).default(""),
  rates: z.strictObject({session: rate, stt: rate, input: rate, output: rate, tts: rate, phone: rate})
    .default({session:null, stt:null, input:null, output:null, tts:null, phone:null}),
}).superRefine((value, ctx) => {
  if (value.stt.some(row => !/^(deepgram|assemblyai|cartesia|speechmatics|xai)\//.test(row.model)))
    ctx.addIssue({code:"custom",path:["stt"],message:"Choose a supported speech recognition provider."});
  if (value.tts.some(row => !/^(cartesia|deepgram|inworld|rime|fishaudio|assemblyai)\//.test(row.model)))
    ctx.addIssue({code:"custom",path:["tts"],message:"Choose a supported voice provider."});
  if (value.llm.some(row => !approvedModel(row.model)))
    ctx.addIssue({code:"custom",path:["llm"],message:"Use an approved explicit language model."});
  for (const layer of layers) {
    const rows = value[layer];
    const keys = rows.map(row => row.model + ":" + ("voice" in row ? row.voice : ""));
    if (!rows.some(r => r.enabled) || new Set(keys).size !== rows.length)
      ctx.addIssue({ code: "custom", path: [layer], message: "Use distinct entries and enable at least one." });
  }
  if (!!value.phone !== !!value.rule)
    ctx.addIssue({code:"custom",path:["phone"],message:"Enter both a number and a dispatch rule name or leave both empty."});
});
export type VoiceConfig = z.output<typeof voiceConfig>;
export const setup = z.strictObject({
  config: voiceConfig, threshold: z.number().min(0.01).max(99999999).nullable(),
}).superRefine(({config}, ctx) => {
  if (config.recordingEnabled && !config.noticePolicyApproved)
    ctx.addIssue({code:"custom",path:["config","recordingEnabled"],message:"Approve the notice policy or disable recording."});
  for (const layer of layers) {
    if (config[layer].some(r => !/^[a-z0-9-]+\/[a-zA-Z0-9._-]+$/.test(r.model)))
      ctx.addIssue({code:"custom",path:["config",layer],message:"Enter provider/model identifiers."});
  }
});
export const blankConfig = voiceConfig.parse({
  enabled:false, greeting:"Thanks for calling", stt:["deepgram/nova-3"], llm:["openai/gpt-4.1-mini"],
  tts:[{model:"cartesia/sonic-3",voice:"a0e99841-438c-4a64-b679-ae501e7d6091"}],
});

const count = z.number().int().min(0).max(100_000_000);
export const telemetry = z.strictObject({
  models: z.array(z.strictObject({
    layer:z.enum(layers), model: z.string().max(200), provider:z.string().max(200),
    seconds:z.number().min(0).max(86400), input:count, output:count, characters:count,
  })).max(50),
  health: z.array(z.strictObject({layer:z.enum(layers), model:identifier, voice:identifier.optional(),
    state:z.enum(["healthy","failed"])})).max(15),
});
export type Telemetry = z.infer<typeof telemetry>;

export function estimate(rates: VoiceConfig["rates"], duration: number, usage: Telemetry) {
  const units = {session:duration/60, stt:0, input:0, output:0, tts:0, phone:0};
  if (!usage.models.length) return null;
  for (const m of usage.models) {
    if (m.layer === "stt") units.stt += m.seconds / 60;
    if (m.layer === "llm") {
      units.input += m.input / 1e6;
      units.output += m.output / 1e6;
    }
    if (m.layer === "tts") units.tts += m.characters / 1000;
  }
  let cost = 0;
  for (const key of Object.keys(units) as (keyof typeof units)[]) {
    const price = rates[key];
    if (units[key] && price === null) return null;
    cost += units[key] * (price ?? 0);
  }
  return cost < 1e6 ? cost.toFixed(4) : null;
}
