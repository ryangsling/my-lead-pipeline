"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { layers, prices, setup, type VoiceConfig } from "@/lib/livekit/options";

const labels = {stt:"Speech to text",llm:"Language model",tts:"Voice synthesis"};
type Props = { workspaceId:string; initial:VoiceConfig; threshold:number|null; health:Record<string,string> };

export function LiveKitSettings({workspaceId,initial,threshold,health}:Props) {
  const [form,setForm] = useState(initial);
  const [limit,setLimit] = useState(threshold);
  const [message,setMessage] = useState("");
  const [saving,setSaving] = useState(false);
  const router = useRouter();

  function edit(change:(copy:VoiceConfig)=>void) {
    const next = structuredClone(form);
    change(next);
    setForm(next);
    setMessage("");
  }

  async function save(e:React.FormEvent) {
    e.preventDefault();
    const result = setup.safeParse({config:form,threshold:limit});
    if (!result.success) {
      const issue = result.error.issues[0];
      setMessage(issue.path.join(" · ") + " — " + issue.message);
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/livekit/settings?workspaceId="+workspaceId,{
        method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(result.data),
      });
      if (!response.ok) throw new Error();
      setMessage("Saved. Changes apply to new calls.");
      router.refresh();
    } catch { setMessage("Could not save settings. Check your session and try again."); }
    finally { setSaving(false); }
  }

  return <form onSubmit={save} className="space-y-5">
    <fieldset disabled={saving} className="min-w-0 space-y-5">
      <section className="space-y-4 rounded-xl border p-4">
        <h2 className="font-semibold">Browser agent</h2>
        <div className="flex flex-wrap gap-5">
          <label><input type="checkbox" checked={form.enabled} onChange={()=>edit(c=>c.enabled=!c.enabled)}/> Enable LiveKit</label>
          <label><input type="checkbox" checked={form.recordingEnabled} onChange={()=>edit(c=>{ c.recordingEnabled=!c.recordingEnabled; c.noticePolicyApproved=false; })}/> Record calls with notice</label>
        </div>
        <label className="block">Greeting before business name<Input required maxLength={250} value={form.greeting} onChange={e=>edit(c=>c.greeting=e.target.value)}/></label>
        <label className="block">Factors affecting final price<Input maxLength={160} value={form.pricingFactors} onChange={e=>edit(c=>c.pricingFactors=e.target.value)}/></label>
        <label className="block">Additional recording notice<Input maxLength={180} value={form.recordingNotice} onChange={e=>edit(c=>{ c.recordingNotice=e.target.value; c.noticePolicyApproved=false; })}/></label>
        {form.recordingEnabled && <label className="block"><input type="checkbox" checked={form.noticePolicyApproved}
          onChange={()=>edit(c=>c.noticePolicyApproved=!c.noticePolicyApproved)}/> I have reviewed notice-based recording, storage and retention for this workspace</label>}
        <p>Notice only. Keep recording off where affirmative consent is required. Set data retention in workspace settings.</p>
        <p className="text-sm text-muted-foreground">The AI disclosure is always included. Enable recording only with an approved consent and retention policy.</p>
      </section>
      <section className="space-y-4 rounded-xl border p-4">
        <h2 className="font-semibold">Daily admission budget</h2>
        <p>Amounts in US cents. Blank cap disables the budget. Zero blocks new calls and chat. Reservations reset at local midnight and do not guarantee a provider billing limit.</p>
        <label className="block">Daily cap<Input type="number" min={0} value={form.dailyCapCents??""} onChange={e=>edit(c=>c.dailyCapCents=e.target.value===""?null:e.target.valueAsNumber)}/></label>
        <label className="block">Reserve per five-minute call<Input type="number" min={1} required value={form.callReserveCents} onChange={e=>edit(c=>c.callReserveCents=e.target.valueAsNumber)}/></label>
        <label className="block">Reserve per chat turn<Input type="number" min={1} required value={form.chatReserveCents} onChange={e=>edit(c=>c.chatReserveCents=e.target.valueAsNumber)}/></label>
      </section>
      <section className="space-y-4 rounded-xl border p-4">
        <h2 className="font-semibold">Provider order</h2>
        <p className="text-sm text-muted-foreground">LiveKit Inference tries enabled models from top to bottom. Health shows the last observation from the latest 20 calls.</p>
        {layers.map(layer=><div key={layer} className="space-y-2 border-t pt-4">
          <h3 className="font-medium">{labels[layer]}</h3>
          {form[layer].map((row,i)=>{
            const voice = "voice" in row ? String(row.voice) : "";
            const name = labels[layer]+" "+(i+1);
            const move = (step:number)=>edit(c=>{
              const list=c[layer];
              [list[i],list[i+step]]=[list[i+step],list[i]];
            });
            return <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/40 p-2">
              <span>{i+1}.</span>
              <Input aria-label={name+" model"} className="min-w-40 flex-1" required placeholder="provider/model" value={row.model}
                onChange={e=>edit(c=>c[layer][i].model=e.target.value)}/>
              {layer==="tts" && <Input aria-label={name+" voice ID"} className="min-w-40 flex-1" required placeholder="Voice ID" value={voice}
                onChange={e=>edit(c=>c.tts[i].voice=e.target.value)}/>}
              <label className="text-sm"><input aria-label={name+" enabled"} type="checkbox" checked={row.enabled} onChange={()=>edit(c=>c[layer][i].enabled=!row.enabled)}/> Enabled</label>
              <span className="text-xs">{health[[layer,row.model,voice].join(":")] ?? "Unverified"}</span>
              <div className="flex gap-1">
                <Button type="button" size="sm" variant="outline" disabled={!i} aria-label={"Move up "+name} onClick={()=>move(-1)}>Up</Button>
                <Button type="button" size="sm" variant="outline" disabled={i===form[layer].length-1} aria-label={"Move down "+name} onClick={()=>move(1)}>Down</Button>
                <Button type="button" size="sm" variant="ghost" disabled={form[layer].length===1} aria-label={"Remove "+name} onClick={()=>edit(c=>c[layer].splice(i,1))}>Remove</Button>
              </div>
            </div>;
          })}
          <Button variant="outline" type="button" disabled={form[layer].length>=5} onClick={()=>edit(c=>{
            const row = {model:"",enabled:true};
            if (layer==="tts") c.tts.push({...row,voice:""});
            else c[layer].push(row);
          })}>Add {labels[layer].toLowerCase()}</Button>
        </div>)}
      </section>
      <section className="space-y-3 rounded-xl border p-4">
        <h2 className="font-semibold">Phone and dispatch draft</h2>
        <p className="text-sm">Saving only stores a draft. No number is purchased or assigned and no dispatch is created.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>Phone number (E.164)<Input type="tel" placeholder="+12025550123" pattern="[+][1-9][0-9]{7,14}" value={form.phone} onChange={e=>edit(c=>c.phone=e.target.value)}/></label>
          <label>Dispatch rule name<Input placeholder="inbound-demo" value={form.rule} onChange={e=>edit(c=>c.rule=e.target.value)}/></label>
        </div>
        <p className="break-all text-sm text-muted-foreground">Target agent hub-voice · Workspace {workspaceId} · Individual rooms · No transfer</p>
      </section>
      <section className="space-y-3 rounded-xl border p-4">
        <h2 className="font-semibold">Estimated costs in USD</h2>
        <p className="text-sm text-muted-foreground">Enter blended rates for this workspace. Leave unknown rates blank. Zero means free. Browser calls use no phone minutes.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {(Object.keys(prices) as (keyof typeof prices)[]).map(key=><label key={key}>{prices[key]}<Input type="number" min="0" step="any" value={form.rates[key] ?? ""}
            onChange={e=>edit(c=>c.rates[key]=e.target.value===""?null:e.target.valueAsNumber)}/></label>)}
        </div>
        <label className="block">Daily alert threshold<Input type="number" min="0.01" step="0.01" value={limit??""} placeholder="Off" onChange={e=>{setLimit(e.target.value===""?null:e.target.valueAsNumber);setMessage("");}}/></label>
      </section>
    </fieldset>
    <div className="flex flex-wrap items-center gap-3"><Button type="submit" disabled={saving}>{saving?"Saving…":"Save LiveKit settings"}</Button><p role="status">{message}</p></div>
  </form>;
}
