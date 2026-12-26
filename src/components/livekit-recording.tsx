"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function LiveKitRecording({ workspaceId,id }:{workspaceId:string; id:string}) {
  const path = "/api/livekit/recording?"+new URLSearchParams({workspaceId,id});
  const [audio,setAudio] = useState("");
  const [confirm,setConfirm] = useState(false);
  const [deleted,setDeleted] = useState(false);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);

  async function request(remove=false) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(path+(remove?"":"&mint=1"), { method:remove?"DELETE":"GET",cache:"no-store" });
      if (!response.ok) throw new Error();
      if (remove) { setDeleted(true); setAudio(""); }
      else setAudio((await response.json()).url);
    } catch { setError("Could not access the recording. Refresh and try again."); }
    finally { setBusy(false); }
  }
  if (deleted) return <p role="status">Hub recording deleted.</p>;
  return <div className="space-y-2">
    {audio && <audio controls autoPlay key={audio} src={audio} aria-label="LiveKit recording"
      onError={()=>setError("Playback unavailable. Request a fresh link.")}/>}
    <div className="flex flex-wrap gap-2">
      <Button disabled={busy} onClick={()=>request()}>{audio?"Refresh playback link":"Play recording"}</Button>
      <Button variant="outline" disabled={busy} onClick={()=>setConfirm(!confirm)}>{confirm?"Cancel":"Delete recording"}</Button>
    </div>
    {confirm && <div className="space-y-2"><p>Permanently delete the Hub copy? Any separate LiveKit Cloud copy must be managed in LiveKit.</p>
      <Button variant="destructive" disabled={busy} onClick={()=>request(true)}>Delete Hub copy</Button></div>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

export function DeleteCall({workspaceId,id}:{workspaceId:string;id:string}) {
  const [error,setError] = useState(false);
  async function erase() {
    if (!window.confirm("Permanently erase this call, transcript, Hub audio, linked jobs and alerts, and anonymize linked bookings? The contact and external recording copies remain.")) return;
    const params = new URLSearchParams({workspaceId,id});
    const response = await fetch("/api/livekit/call?"+params,{method:"DELETE"}).catch(()=>null);
    if (response?.ok) window.location.replace("../conversations");
    else setError(true);
  }
  return <div><Button variant="destructive" onClick={erase}>Erase call data</Button>
    {error && <p role="alert">Could not erase call. Refresh and try again.</p>}</div>;
}
