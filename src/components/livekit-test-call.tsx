"use client";

import { useEffect, useRef, useState } from "react";
import type { Room } from "livekit-client";
import { Button } from "@/components/ui/button";

type TestCall = { room?: Room; timer?: number; hasAudio?: boolean };

export function LiveKitTestCall({ workspaceId }: { workspaceId: string }) {
  const active = useRef<TestCall | null>(null);
  const audio = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState("Ready");
  const [muted, setMuted] = useState(false);

  useEffect(() => () => {
    const current = active.current;
    active.current = null;
    window.clearTimeout(current?.timer);
    void current?.room?.disconnect();
  }, []);

  function end(message = "Ended") {
    const current = active.current;
    active.current = null;
    window.clearTimeout(current?.timer);
    void current?.room?.disconnect();
    audio.current?.replaceChildren();
    setStatus(message);
    setMuted(false);
  }

  async function start() {
    if (active.current) return;
    const call: TestCall = {};
    active.current = call;
    setStatus("Connecting");
    try {
      const { Room, RoomEvent, Track } = await import("livekit-client");
      const response = await fetch("/api/livekit/token?workspaceId=" + workspaceId, { method: "POST" });
      if (!response.ok) throw new Error();
      const { url, token } = await response.json();
      if (active.current !== call) return;
      const room = call.room = new Room();
      function waitForAudio() {
        window.clearTimeout(call.timer);
        setStatus("Waiting for agent audio");
        call.timer = window.setTimeout(() => {
          if (active.current === call && !call.hasAudio) {
            end("No agent audio after 25 seconds. Call ended. Check the worker’s LiveKit media connection.");
          }
        }, 25_000);
      }
      room.on(RoomEvent.TrackSubscribed, track => {
        if (active.current === call && track.kind === Track.Kind.Audio) {
          call.hasAudio = true;
          window.clearTimeout(call.timer);
          audio.current?.append(track.attach());
          setStatus("Live");
        }
      }).on(RoomEvent.TrackUnsubscribed, track => {
        track.detach().forEach(el => el.remove());
        if (active.current === call && track.kind === Track.Kind.Audio) {
          call.hasAudio = false;
          waitForAudio();
        }
      })
        .on(RoomEvent.Disconnected, () => { if (active.current === call) end(); });
      await room.connect(url, token);
      if (active.current !== call) return void room.disconnect();
      if (!call.hasAudio) waitForAudio();
      await room.startAudio();
      if (active.current !== call) return;
      await room.localParticipant.setMicrophoneEnabled(true);
      if (active.current !== call) await room.disconnect();
    } catch {
      if (active.current === call) end("Call failed. Check LiveKit settings and microphone permissions.");
    }
  }

  async function toggle() {
    const call = active.current;
    try {
      await call?.room?.localParticipant.setMicrophoneEnabled(muted);
      if (call === active.current) setMuted(!muted);
    } catch { end("Microphone unavailable"); }
  }

  const connected = status === "Live" || status === "Waiting for agent audio";
  return <section className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border p-4">
    {connected || status === "Connecting"
      ? <Button onClick={() => end()}>End call</Button>
      : <Button onClick={start}>Test LiveKit in browser</Button>}
    {connected && <Button variant="outline" onClick={toggle}>{muted ? "Unmute" : "Mute"}</Button>}
    <span role="status">{status}</span>
    <div ref={audio} />
  </section>;
}
