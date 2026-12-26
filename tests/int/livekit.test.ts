import { calendars } from "@/lib/db/schema";
import { limitPublicBooking } from "@/lib/booking/public-rate-limit";
import { reserveSpend } from "@/lib/livekit/budget";
import { deleteContact, deleteLiveKitCall } from "@/lib/privacy/erase";
import { contacts } from "@/lib/db/schema";
import { POST as heartbeat } from "@/app/api/livekit/heartbeat/route";
import { POST as webhook } from "@/app/api/livekit/webhook/route";
import { POST as upload, GET as audio, DELETE as remove } from "@/app/api/livekit/recording/route";
import { PUT as update } from "@/app/api/livekit/settings/route";
import { livekitCalls } from "@/lib/db/schema";
import { dashboard } from "@/lib/livekit/dashboard";
import { blankConfig } from "@/lib/livekit/options";
import { AccessToken } from "livekit-server-sdk";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { appointments, jobs, messages, notificationChannels, notificationLog, urgentEvents, workspaces } from "@/lib/db/schema";
import { POST as end } from "@/app/api/livekit/end/route";
import { sendMessage } from "@/lib/notifications/transport";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { TokenVerifier } from "livekit-server-sdk";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { AuthError, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { sweepLocalRetention } from "@/lib/privacy/erase";
import { conversations, deletionLog, livekitAgents, offeredSlots, toolReceipts } from "@/lib/db/schema";
import { POST as token } from "@/app/api/livekit/token/route";
import { POST as config } from "@/app/api/livekit/config/route";
import { POST as tools } from "@/app/api/livekit/tools/route";
import { seedWorld, startGoogle, googleServer } from "./helpers/world";

vi.mock("@/lib/auth", { spy: true });
const random = () => randomBytes(32).toString("hex");
const secret = random(), apiKey = random(), apiSecret = random();
let workspaceId: string;
const issue = () => token(new Request("https://hub.test/api/livekit/token?workspaceId=" + workspaceId, { method: "POST" }));
beforeAll(async () => {
  vi.stubEnv("HUB_VOICE_SECRET", secret);
  vi.stubEnv("LIVEKIT_API_KEY", apiKey);
  vi.stubEnv("LIVEKIT_API_SECRET", apiSecret);
  vi.stubEnv("LIVEKIT_URL", "wss://rtc.test");
  await migrate(db, { migrationsFolder: "./drizzle" });
  await startGoogle();
});
afterAll(() => { googleServer.close(); vi.unstubAllEnvs(); });
beforeEach(async () => {
  vi.mocked(requireAdmin).mockResolvedValue({ email: "admin@example.test" });
  ({ workspaceId } = await seedWorld());
  await db.insert(livekitAgents).values({ workspaceId, config: {
    greeting: "Welcome to", stt: ["deepgram/nova-3"], llm: ["openai/gpt-4.1-mini"], tts: [{ model: "cartesia/sonic-3", voice: "demo" }],
  } });
});

async function dispatch() {
  const response = await issue();
  expect(response.status).toBe(200);
  const { token: jwt } = await response.json();
  const claims = await new TokenVerifier(apiKey, apiSecret).verify(jwt);
  const agent = claims.roomConfig!.agents[0];
  expect(agent.agentName).toBe("hub-voice");
  const meta = JSON.parse(agent.metadata);
  expect(meta.workspaceId).toBe(workspaceId);
  expect(claims.video?.room).toBe("hub-" + meta.callId);
  return meta;
}

function signed(input: unknown, route = "tools", age = 0) {
  const body = JSON.stringify(input);
  const stamp = String(Math.floor(Date.now()/1000) - age);
  const path = "/api/livekit/" + route;
  const signature = createHmac("sha256", secret).update([stamp, "POST", path, body].join("\n")).digest("hex");
  return new Request("https://hub.test" + path, { method: "POST", body,
    headers: { "x-hub-time": stamp, "x-hub-signature": signature } });
}
const lookup = { name: "check_availability", toolCallId: "tool-1", args: { service: "Cut", date: "tomorrow" } };

it("requires admin, limits issuance and loads only the dispatched workspace", async () => {
  vi.mocked(requireAdmin).mockRejectedValueOnce(new AuthError(401));
  expect((await issue()).status).toBe(401);
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now());
  try {
    const meta = await dispatch();
    expect(await (await config(signed(meta, "config"))).json()).toMatchObject({
      business: { name: "Bloom" }, recordingEnabled: false,
    });
    for (let i = 0; i < 4; i++) expect((await issue()).status).toBe(200);
    expect((await issue()).status).toBe(429);
  } finally { clock.mockRestore(); }
});

it("rejects tampering, stale signatures, scope overrides and unapproved tools", async () => {
  const input = { ...await dispatch(), ...lookup };
  const bad = signed(input);
  bad.headers.set("x-hub-signature", random());
  expect((await tools(bad)).status).toBe(401);
  expect((await tools(signed(input, "tools", 90))).status).toBe(401);
  expect((await tools(signed({ ...input, workspaceId: randomUUID() }))).status).toBe(403);
  expect((await tools(signed({ ...input, args: { ...lookup.args, workspaceId } }))).status).toBe(400);
  expect((await tools(signed({ ...input, name: "book_appointment" }))).status).toBe(400);
  expect(await db.select().from(toolReceipts)).toHaveLength(0);
});

it("concurrent retries return the same three offers and reject changed arguments", async () => {
  const input = { ...await dispatch(), ...lookup };
  const replies = await Promise.all([1,2,3].map(async () => (await tools(signed(input))).json()));
  expect(replies[0].data.options).toHaveLength(3);
  expect(replies[1]).toEqual(replies[0]);
  expect(replies[2]).toEqual(replies[0]);
  expect(await db.select().from(toolReceipts)).toHaveLength(1);
  expect(await db.select().from(offeredSlots)).toHaveLength(3);
  expect((await tools(signed({ ...input, args: { service: "Other" } }))).status).toBe(409);
});

it("expires local test calls without queuing a Vapi deletion", async () => {
  await tools(signed({ ...await dispatch(), ...lookup }));
  expect(await sweepLocalRetention(new Date(Date.now() + 100 * 86400000))).toMatchObject({ failed: 0, erased: 1 });
  expect(await db.select().from(conversations)).toHaveLength(0);
  expect(await db.select().from(toolReceipts)).toHaveLength(0);
  expect((await db.select().from(deletionLog)).some(row => row.kind === "vapi")).toBe(false);
});

vi.mock("@/lib/notifications/transport", () => ({
  prepareDelivery: async (_workspace: string, channel: { target: string }) =>
    ({ kind: "telegram", target: channel.target, fingerprint: channel.target }),
  sendMessage: vi.fn(async () => "accepted"),
}));

const caller = { name: "Ada", phone: "+447700900123", address: "12 Main St", zip: "76051", problem: "Inspection" };
const transcript = [{ role: "assistant", content: "AI assistant" }, { role: "user", content: "Yes" }];
async function setupCall() {
  vi.mocked(sendMessage).mockClear();
  await db.insert(notificationChannels).values({ workspaceId, type: "telegram", target: "test",
    events: ["booking_new", "lead_captured", "call_no_booking", "urgent_callback"] });
  const meta = await dispatch();
  return {
    tool: (name: string, args: object, toolCallId = randomUUID() as string) =>
      tools(signed({ ...meta, name, args, toolCallId })),
    finish: () => end(signed({ ...meta, durationS: 42, transcript }, "end")),
    meta,
  };
}

it("books only confirmed offers and saves one transcript, summary and booking alert across retries", async () => {
  const { tool, finish } = await setupCall();
  const slots = await (await tool(lookup.name, lookup.args)).json();
  const args = { ...caller, service: "Cut", slot_id: slots.data.options[0].slot_id };
  for (const confirmed of [false, undefined]) {
    expect((await tool("book_appointment", { ...args, confirmed })).status).toBe(400);
  }
  expect(await db.select().from(appointments)).toHaveLength(0);
  const book = (id: string) => tool("book_appointment", { ...args, confirmed: true }, id).then(r => r.json());
  const [first, retry] = await Promise.all([book("same"), book("same")]);
  expect(first.data.reference).toBeTruthy();
  expect(retry).toEqual(first);
  expect((await book("another")).data).toBeUndefined();
  expect(await db.select().from(appointments)).toHaveLength(1);
  for (const r of await Promise.all([finish(), finish()])) expect(r.status).toBe(200);
  expect((await db.select().from(conversations))[0]).toMatchObject({
    outcome: "booked", durationS: 42, summary: expect.stringContaining("Appointment booked"),
  });
  expect(await db.select({ role: messages.role, content: messages.content }).from(messages).orderBy(messages.createdAt)).toEqual(transcript);
  expect(await db.select().from(notificationLog)).toMatchObject([{ event: "booking_new", status: "sent" }]);
  expect(sendMessage).toHaveBeenCalledTimes(1);
  expect((await tool("capture_lead", caller)).status).toBe(409);
});

it("rejects an out-of-area booking even with a valid slot, but accepts a callback lead", async () => {
  const { tool, finish } = await setupCall();
  await db.update(workspaces).set({ serviceZips: ["76051"] }).where(eq(workspaces.id, workspaceId));
  const slots = await (await tool(lookup.name, { ...lookup.args, zip: caller.zip })).json();
  const outside = { ...caller, zip: "90210" };
  const reply = await tool("book_appointment", { ...outside, service: "Cut", confirmed: true, slot_id: slots.data.options[0].slot_id });
  expect((await reply.json()).result).toContain("outside");
  expect(await db.select().from(appointments)).toHaveLength(0);
  await tool("capture_lead", outside, "lead");
  await tool("capture_lead", outside, "lead");
  await finish();
  expect(await db.select().from(jobs)).toMatchObject([{ zip: "90210" }]);
  expect(await db.select().from(conversations)).toMatchObject([{ outcome: "lead" }]);
  expect(await db.select().from(notificationLog)).toMatchObject([{ event: "lead_captured" }]);
});

it.each(["emergency", "human_request"])("immediately delivers one urgent alert for %s", async urgency => {
  const { tool, finish } = await setupCall();
  for (let i = 0; i < 2; i++) {
    const response = await tool("notify_urgent", { ...caller, urgency });
    expect((await response.json()).result).toContain("alerted");
  }
  expect(sendMessage).toHaveBeenCalledTimes(1);
  expect(await db.select().from(urgentEvents)).toHaveLength(1);
  await finish();
  expect(await db.select().from(conversations)).toMatchObject([{ outcome: "urgent" }]);
  expect(await db.select().from(notificationLog)).toMatchObject([{ event: "urgent_callback" }]);
});

it("rejects end reports from another workspace and fabricated outcomes", async () => {
  const { meta, finish } = await setupCall();
  const body = { ...meta, transcript, durationS: 1 };
  expect((await end(signed({ ...body, workspaceId: randomUUID() }, "end"))).status).toBe(403);
  expect((await end(signed({ ...body, outcome: "booked" }, "end"))).status).toBe(400);
  await finish();
  expect(await db.select().from(conversations)).toMatchObject([{ outcome: "no_booking" }]);
});

it("still saves the end report after tool access expires", async () => {
  const { meta, tool } = await setupCall();
  await db.update(conversations).set({ startedAt: new Date(Date.now() - 16 * 60_000) })
    .where(eq(conversations.workspaceId, workspaceId));
  expect((await tool(lookup.name, lookup.args)).status).toBe(403);
  expect((await end(signed({ ...meta, transcript, durationS: 960, topic: "price" }, "end"))).status).toBe(200);
  expect(await db.select().from(conversations)).toMatchObject([{ summary: expect.stringContaining("Pricing inquiry") }]);
});

const demo = { ...blankConfig, enabled:true, recordingEnabled:true, noticePolicyApproved:true, rule:"demo-inbound", phone:"+12025550123" };
function save(changes:object={}) {
  return update(new Request("https://hub.test/api/livekit/settings?workspaceId="+workspaceId,{
    method:"PUT",body:JSON.stringify({config:{...demo,...changes},threshold:0.25}),
  }));
}

it("validates local drafts, rejects disabled chains and filters providers on the next dispatch", async () => {
  vi.mocked(requireAdmin).mockRejectedValueOnce(new AuthError(403));
  expect((await save()).status).toBe(403);
  for (const bad of [{noticePolicyApproved:false},{phone:"555"}, {rule:""}, {rule:"bad/name"}, {llm:[{model:"openai/model",enabled:false}]},
    {stt:["a/b","a/b"]}, {llm:["bad format"]}, {tts:[]}]) {
    expect((await save(bad)).status).toBe(400);
  }
  expect((await save({llm:["openai/gpt-4.1-mini",{model:"openai/gpt-4o",enabled:false},"openai/gpt-4.1"]})).status).toBe(200);
  const meta = await dispatch();
  await save({enabled:false});
  expect((await issue()).status).toBe(404);
  const snapshot = await (await config(signed(meta,"config"))).json();
  expect(snapshot.llm).toEqual(["openai/gpt-4.1-mini","openai/gpt-4.1"]);
  expect(snapshot).not.toHaveProperty("phone");
});

it("tracks worker liveness, price snapshots, failure health and daily spend once", async () => {
  await save({rates:{session:0.1,stt:0.2,input:2,output:4,tts:0.5,phone:null}});
  const meta = await dispatch();
  expect((await heartbeat(signed(meta,"heartbeat"))).status).toBe(200);
  expect((await dashboard(workspaceId,"America/Chicago")).lastSeen).toBeInstanceOf(Date);
  await save();
  const row = {model:"provider/model",provider:"provider",seconds:0,input:0,output:0,characters:0};
  const telemetry = {
    models:[{...row,layer:"stt",seconds:30},{...row,layer:"llm",input:10000,output:5000},{...row,layer:"tts",characters:100}],
    health:[{layer:"stt",model:"deepgram/nova-3",state:"failed"}],
  };
  for(let n=0;n<2;n++) expect((await end(signed({...meta,transcript,durationS:60,telemetry},"end"))).status).toBe(200);
  const stats = await dashboard(workspaceId,"America/Chicago");
  expect(stats.costs).toMatchObject({calls:1,missing:0,over:true,total:"0.2900"});
  expect(stats.health["stt:deepgram/nova-3:"]).toContain("failed");
  expect((await heartbeat(signed(meta,"heartbeat"))).status).toBe(403);
});

it("binds playback to an admin, workspace and expiry, and prevents resurrection after deletion",async()=>{
  await save();
  const {meta,finish} = await setupCall();
  const [call] = await db.select().from(conversations);
  const path = "https://hub.test/api/livekit/recording?workspaceId="+workspaceId+"&id="+call.id;
  const bytes = Buffer.from("OggSsynthetic");
  const send = (noticePlayed:boolean) => upload(signed({...meta,noticePlayed,audio:bytes.toString("base64")},"recording"));
  await finish();
  expect((await send(false)).status).toBe(400);
  expect((await send(true)).status).toBe(200);
  expect((await db.select().from(livekitCalls))[0].audioEncrypted).not.toContain(bytes.toString("base64"));
  const mint = () => audio(new Request(path+"&mint=1"));
  const link = "https://hub.test"+(await (await mint()).json()).url;
  vi.mocked(requireAdmin).mockRejectedValueOnce(new AuthError(401));
  expect((await audio(new Request(link))).status).toBe(401);
  expect((await audio(new Request(link.replace(workspaceId,randomUUID())))).status).toBe(403);
  const partial = await audio(new Request(link,{headers:{range:"bytes=0-3"}}));
  expect(partial.status).toBe(206);
  expect(await partial.text()).toBe("OggS");
  const clock=vi.spyOn(Date,"now").mockReturnValue(Date.now()+125000);
  try { expect((await audio(new Request(link))).status).toBe(403); } finally { clock.mockRestore(); }
  expect((await remove(new Request(path,{method:"DELETE"}))).status).toBe(204);
  await send(true);
  expect((await mint()).status).toBe(404);
  expect((await audio(new Request(link))).status).toBe(404);
  expect((await db.select().from(livekitCalls))[0].audioEncrypted).toBeNull();
});

it("rejects uploads when recording was off and shows only authenticated failures", async()=>{
  const {meta,finish} = await setupCall();
  const body=JSON.stringify({event:"participant_connection_aborted",id:randomUUID(),room:{name:"hub-"+meta.callId}});
  const jwt = new AccessToken(apiKey,apiSecret);
  jwt.sha256 = createHash("sha256").update(body).digest("base64");
  const post=(authorization:string) => webhook(new Request("https://hub.test/api/livekit/webhook?workspaceId="+workspaceId,
    {method:"POST",body,headers:{authorization}}));
  expect((await post("")).status).toBe(401);
  for(let n=0;n<2;n++) expect((await post(await jwt.toJwt())).status).toBe(204);
  expect((await dashboard(workspaceId,"America/Chicago")).failures).toMatchObject([{error:"Connection aborted"}]);
  await finish();
  expect((await upload(signed({...meta,noticePlayed:true,audio:Buffer.from("OggS").toString("base64")},"recording"))).status).toBe(403);
});

it("reserves a shared daily budget atomically and fails closed at zero", async () => {
  await save({dailyCapCents:105});
  const tokens = await Promise.all([issue(),issue()]);
  expect(tokens.map(r=>r.status).sort()).toEqual([200,429]);
  expect(await reserveSpend(workspaceId,"chat")).toBe(true);
  expect(await reserveSpend(workspaceId,"chat")).toBe(false);
  await save({dailyCapCents:0});
  expect((await issue()).status).toBe(429);
});

it("limits repeated slot searches separately from booking submissions",async()=>{
  const headers = new Headers();
  for(let i=0;i<60;i++) expect(await limitPublicBooking(workspaceId,headers,true)).toBeNull();
  expect(await limitPublicBooking(workspaceId,headers,true)).toBeGreaterThan(0);
  expect(await limitPublicBooking(workspaceId,headers)).toBeNull();
});

it.each(["contact","call","retention"])("erases local audio and transcripts for %s",async(mode)=>{
  await save({recordingNotice:"For quality review."});
  const {meta,tool,finish}=await setupCall();
  expect((await (await config(signed(meta,"config"))).json()).recordingNotice).toBe("For quality review.");
  await tool("capture_lead",caller);
  await finish();
  const [call]=await db.select().from(conversations);
  expect(call.contactId).toBeTruthy();
  const post=()=>upload(signed({...meta,noticePlayed:true,audio:Buffer.from("OggSsample").toString("base64")},"recording"));
  expect((await post()).status).toBe(200);
  expect((await db.select().from(livekitCalls))[0].audioEncrypted).toBeTruthy();
  expect((await db.select().from(messages)).length).toBeGreaterThan(0);
  expect(await deleteLiveKitCall(randomUUID(),call.id)).toBeNull();
  if(mode==="call"){
    await dispatch();
    expect(await deleteLiveKitCall(workspaceId,call.id)).toBeTruthy();
    expect(await db.select().from(contacts).where(eq(contacts.id,call.contactId!))).toHaveLength(1);
    expect(await db.select().from(livekitCalls)).toHaveLength(1);
  } else if(mode==="contact") expect(await deleteContact(workspaceId,call.contactId!)).toBeTruthy();
  else await sweepLocalRetention(new Date(Date.now()+100*86400000));
  expect(await db.select().from(livekitCalls).where(eq(livekitCalls.conversationId,call.id))).toHaveLength(0);
  expect(await db.select().from(messages)).toHaveLength(0);
  expect(await db.select().from(toolReceipts)).toHaveLength(0);
  expect((await post()).status).toBe(403);
});

it("captures a callback when the schedule has no openings",async()=>{
  await db.update(calendars).set({workingHours:{}}).where(eq(calendars.workspaceId,workspaceId));
  const {tool,finish}=await setupCall();
  const response=await tool(lookup.name,lookup.args);
  expect(response.status).toBe(200);
  expect((await response.json()).data?.options).toBeUndefined();
  await tool("capture_lead",caller);
  await finish();
  expect(await db.select().from(appointments)).toHaveLength(0);
  expect(await db.select().from(conversations)).toMatchObject([{outcome:"lead"}]);
});
