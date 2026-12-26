"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { verify } from "./actions";

export function Verify({ ids, enrolled }: { ids: string[]; enrolled: boolean }) {
  const [state, action, pending] = useActionState(
    // Enrollment QR data is display-only and must never be submitted as previous state.
    (_previous: Awaited<ReturnType<typeof verify>>, form: FormData) => verify(form),
    {},
  );
  const id = ids[0] ?? state.id;
  if (enrolled && !ids.length) return <p>Contact your administrator for authenticator recovery.</p>;
  return <form action={action} className="space-y-4">
    {state.qr && <><p>Scan privately in your authenticator app. Never share this code.</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={state.qr} alt="Authenticator enrollment" width={240} height={240} /></>}
    {id ? <>
      {ids.length > 1 ? <select name="factor" aria-label="Authenticator">{ids.map((value,i) =>
        <option key={value} value={value}>Authenticator {i+1}</option>)}</select> : <input type="hidden" name="factor" value={id} />}
      <label>Six-digit code<Input name="code" required pattern="[0-9]{6}" inputMode="numeric" autoComplete="one-time-code" /></label>
      <Button type="submit" disabled={pending}>Verify</Button>
    </> : <Button type="submit" name="setup" value="yes" disabled={pending}>Set up authenticator</Button>}
    {state.error && <p role="alert">{state.error}</p>}
  </form>;
}
