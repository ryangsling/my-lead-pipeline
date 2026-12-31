import { z } from "zod";
import { coverageError } from "@/lib/booking/coverage";
import { isBackup, notice, readback, reviewQuestion, requestDetails, type ReviewArea } from "./review";

export const turn = z.object({
  role: z.string(), text: z.string().nullish(), start_timestamp: z.number().nullish(),
  was_interrupted: z.boolean().nullish(),
  tool_calls: z.array(z.object({
    name: z.string(), arguments: z.unknown().optional(), result: z.unknown().optional(), is_error: z.boolean().nullish(),
  })).nullish(),
});
type Turn = z.infer<typeof turn>;
const result = z.object({
  ready: z.literal(true), urgent: z.boolean(), readback: z.string().min(1), outside: z.boolean(),
  date: z.iso.date().nullable(), calendar: z.enum(["skipped","unavailable","open","full"]),
});
const digits = "zero one two three four five six seven eight nine".split(" ");
function numericWords(value: string) {
  return value.toLowerCase().replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine)\b/g, word => String(digits.indexOf(word)));
}

function normalized(value: string) {
  return numericWords(value)
    .replace(/\broad\b/g,"rd").replace(/\bstreet\b/g,"st").replace(/\blane\b/g,"ln")
    .replace(/\bdrive\b/g,"dr").replace(/[^\p{L}\d]+/gu, "");
}

function spoken(text: string, value: string) {
  return normalized(text).includes(normalized(value));
}

const veto = /\b(no|not|never|stop|wait|cancel|wrong|incorrect|hold on|actually|except|but|change|instead|correction|don['’]?t|do not|different|scratch that|add|update|fix|repeat|read .*?back|readback|one more time|include|make it|new number|replace|revise|meant)\b/i;
const agree = /^\s*yes\b/i;
const timing = /\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|morning|afternoon|evening|today|tomorrow)\b/gi;

function revisesRequest(text: string) {
  const words = text.replace(/\b(?:good|great|nice) (?:morning|afternoon|evening)\b/gi, "");
  return veto.test(words) || /\d/.test(words) || !!words.match(timing);
}

function spokenPhone(text: string, phone: string) {
  // Match complete numbers, including groups separated by a spoken "pause".
  const words = numericWords(text).replace(/\bpause\b/g, " ");
  const pattern = phone.split("").join(String.raw`[\s\p{P}]*`);
  return new RegExp(`\\b1?${pattern}\\b`, "u").test(words);
}

function callerSupplied(history: Turn[], d: z.infer<typeof requestDetails>) {
  const before = history.filter(t => t.role === "user").map(t => t.text).join(" ");
  const supplied = [d.name, d.address, d.city, d.zip].every(v => spoken(before, v));
  if (!spokenPhone(before, d.phone)) return false;
  if (!supplied || isBackup(before) !== isBackup(d.problem)) return false;
  if (/pump/i.test(d.problem) && !/pump/i.test(before)) return false;
  if (d.preferred_time && !spoken(before, d.preferred_time)) return false;
  // A caller can replace a preference before or after a readback.
  let times: string[] = [];
  let afterReadback = false;
  for (const turn of history) {
    if (turn.role === "assistant" && turn.text?.includes(reviewQuestion)) afterReadback = true;
    if (turn.role !== "user" || !turn.text) continue;
    const parts = turn.text.split(/\b(?:change|switch|make it|actually|correction|instead|i meant|update)\b/i);
    const words = parts.at(-1)!.match(timing) ?? turn.text.match(timing);
    if (!words) continue;
    if (afterReadback || parts.length > 1) times = [];
    times.push(...words);
    afterReadback = false;
  }
  return times.every(word => spoken(d.preferred_time ?? "", word));
}

/** Use only the final review and the caller's reply in Cartesia's signed, ordered transcript. */
export function confirmedRequest(turns: Turn[], area: ReviewArea) {
  const index = turns.findLastIndex(t => t.role === "assistant" && t.tool_calls?.some(c => c.name === "review_request"));
  const tool = turns[index]?.tool_calls?.findLast(c => c.name === "review_request");
  if (!tool || tool.is_error || typeof tool.result !== "string") return;
  const details = requestDetails.safeParse(tool.arguments);
  if (!details.success) return;
  const d = details.data;
  let raw: unknown;
  try { raw = JSON.parse(tool.result); } catch { return; }
  const parsed = result.safeParse(raw);
  if (!parsed.success) return;
  const review = parsed.data;
  if (review.urgent !== isBackup(d.problem) || review.readback !== readback(d, notice(review))) return;
  if (!callerSupplied(turns.slice(0, index), d) || !!coverageError(area,d) !== review.outside) return;

  const after = turns.slice(index + 1).filter(t => t.text?.trim() && ["user","assistant"].includes(t.role));
  const reply = after.findIndex(t => t.role === "user");
  if (reply < 1 || after.slice(0,reply).some(t => t.was_interrupted)) return;
  const read = after.slice(0,reply).map(t => t.text).join(" ");
  if (!normalized(read).endsWith(normalized(review.readback))) return;
  const answers = after.slice(reply).filter(t => t.role === "user").map(t => t.text!);
  if (!agree.test(answers[0]) || answers.some(revisesRequest)) return;
  return { ...d, urgent: review.urgent, outside: review.outside, date: review.date, calendar: review.calendar };
}
