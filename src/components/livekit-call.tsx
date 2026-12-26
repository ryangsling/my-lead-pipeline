import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { livekitCalls, toolReceipts } from "@/lib/db/schema";
import { telemetry } from "@/lib/livekit/options";
import { DeleteCall, LiveKitRecording } from "./livekit-recording";

export async function LiveKitCall({workspaceId,id,callId,cost,duration}:{callId:string;workspaceId:string;id:string;cost:string|null;duration:number|null}) {
  const [call] = await db.select({usage:livekitCalls.telemetry, hasAudio:isNotNull(livekitCalls.audioEncrypted),
    deletedAt:livekitCalls.deletedAt}).from(livekitCalls)
    .where(and(eq(livekitCalls.workspaceId,workspaceId),eq(livekitCalls.conversationId,id)));
  if (!call) return null;
  const tools = await db.select({id:toolReceipts.toolCallId, name:toolReceipts.name, at:toolReceipts.createdAt})
    .from(toolReceipts).where(and(eq(toolReceipts.workspaceId,workspaceId),eq(toolReceipts.callId,callId)))
    .orderBy(toolReceipts.createdAt);
  const usage = telemetry.safeParse(call.usage).data;
  return <section className="space-y-3 rounded-xl border p-4">
    <h2 className="font-semibold">LiveKit usage and recording</h2>
    <p>{((duration??0)/60).toFixed(2)} session minutes · 0 phone minutes · {cost ? "$"+cost+" estimated" : "Cost unavailable"}
      {cost && duration ? " · $"+(Number(cost)*60/duration).toFixed(4)+" per minute" : ""}</p>
    {usage?.models.map((m,i)=><p className="break-words text-sm" key={i}>{m.layer.toUpperCase()} · {m.provider} · {m.model} · {
      m.layer==="stt" ? (m.seconds/60).toFixed(2)+" audio minutes" : m.layer==="tts" ? m.characters+" characters" :
      m.input+" input / "+m.output+" output tokens"}</p>)}
    {tools.length > 0 && <details>
      <summary>Hub tool calls ({tools.length})</summary>
      <ol>{tools.map(tool => <li key={tool.id}>{tool.at.toISOString().slice(11,19)} UTC · {tool.name}</li>)}</ol>
    </details>}
    {call.hasAudio ? <LiveKitRecording id={id} workspaceId={workspaceId}/> : <p>{call.deletedAt?"Hub recording deleted.":"No Hub recording available."}</p>}
    <DeleteCall workspaceId={workspaceId} id={id}/>
  </section>;
}
